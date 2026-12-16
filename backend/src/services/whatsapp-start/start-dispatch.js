import { confidentialMessage } from "../whatsapp-chat/sensitive-content.js";
import { lockPreference } from "../../repositories/whatsapp-protection.js";
import { guardNotice, noticePhones, preferenceCommand, preferenceReply, noticePreference, protectionFor } from "../whatsapp-chat/preferences.js";
import { paused } from "../whatsapp-webhook/protection-alerts.js";
import { chatEnabled, isFundai } from "../whatsapp-chat/scope.js";
import { calendarList, chatReply } from "../whatsapp-chat/dispatch.js";
import { pool, withTransaction } from "../../db/index.js";
import { DeliveryCode } from "../../../../shared/notification-contract.js";
import { AttendanceStatus, MessageOrigin } from "../../../../shared/whatsapp-attendance-contract.js";
import { AttendanceMenuFixedOption as Fixed } from "../../../../shared/attendance-settings-contract.js";
import { START_MENU_REPLY, WhatsappStartNotice as Notice, WhatsappStartReplyState as State } from "../../../../shared/whatsapp-start-contract.js";
import { findAttendance, findOpenAttendanceId, lockConversation } from "../../repositories/whatsapp-attendances.js";
import { deleteUnfinishedFlowSession } from "../../repositories/whatsapp-flow-sessions.js";
import { findMessage, insertPendingMessage, markMessageFailed, markMessageSent } from "../../repositories/whatsapp-messages.js";
import { findNextStartReply, getStartSender, hasPendingProcedureReply, lockPendingStartReply, markInterruptedStartReplies, recordStartReplyResult, startReplyDispatch } from "../../repositories/whatsapp-start-replies.js";
import { readPublicUrl } from "../public-url.js";
import { serviceWindow } from "../whatsapp-attendance/attendance-views.js";
import { FUNDAI_FLOW_ID } from "../whatsapp-flow/flow-contract.js";
import { flowMessageContent } from "../whatsapp-flow/flow-message.js";
import { createFlowSession, flowSessionPhone, hashFlowToken } from "../whatsapp-flow/flow-session.js";
import { isWhatsappReady } from "../whatsapp-credentials.js";
import { getRuntimeConfig, postWhatsappServiceMessage } from "../whatsapp.js";
import { openAttendance } from "../whatsapp-attendance/attendance-inbound.js";
import { AttendanceNotice as N, NOTICE_LIMIT, renderNotice } from "../../../../shared/attendance-automation-contract.js";
import { loadSettings } from "../attendance-settings/attendance-settings.js";
import { readConfigValue } from "../../repositories/config-values.js";
import { TEAMS_CONFIG_KEY } from "../config-permission.js";
import { loadAttendanceMenu, startOptions } from "../attendance-settings/attendance-menu.js";
import {
  FLOW_UNAVAILABLE_TEXT, startMenuContent, startPortalText,
} from "./start-message.js";
import { textMessageContent } from "../whatsapp-cloud-messages.js";
import { readStartSettings } from "./start-settings.js";

const SEND_RECOVERY_MS = 60_000;
const NOTICE_KEYS = Object.freeze({
  [Notice.ATTENDANT_CONFIRMATION]: N.QUEUE,
  [Notice.SERVICE_UNAVAILABLE]: N.UNAVAILABLE,
});

async function buildReply(client, job, start, sender, { now, env, runtime, contact, attendanceId }) {
  const chat = chatEnabled({ slug: sender.slug, wabaId: runtime.wabaId, phone: job.phone, start });
  if (job.kind === START_MENU_REPLY || NOTICE_KEYS[job.kind]) {
    const { messages } = await loadSettings(job.municipality_id, client);
    const message = messages[NOTICE_KEYS[job.kind] ?? N.WELCOME];
    const values = { nome: contact.profile_name || "cidadão", municipio: sender.name };
    if (job.kind === Notice.ATTENDANT_CONFIRMATION) {
      const source = await findMessage(client, { municipalityId: job.municipality_id, id: job.source_message_id });
      if (source?.attendance_id !== attendanceId) return null;
      const row = await findAttendance(client, { municipalityId: job.municipality_id, id: attendanceId });
      if (row?.status !== AttendanceStatus.WAITING) return null;
      const teams = await readConfigValue(TEAMS_CONFIG_KEY, job.municipality_id, client);
      values.protocolo = row.protocol;
      values.setor = teams?.sectors?.find((item) => item.id === row.sector_id)?.name || "Triagem";
    }
    if (job.kind === START_MENU_REPLY) {
      const menu = await startOptions(job.municipality_id, client, chat);
      const content = startMenuContent(sender.name, menu, { chat, welcome: message, name: values.nome });
      return { content, text: content.interactive.body.text };
    }
    const text = renderNotice(message.text, values);
    if (!message.enabled || contact.notice_consent === false || text.length > NOTICE_LIMIT) return null;
    return { content: textMessageContent(text), text };
  }
  if (job.kind === Fixed.PROCEDURES && chat) {
    const reply = await chatReply(client, job, now, { env });
    if (reply) return reply;
  }
  if (job.kind === Fixed.PROCEDURES && start.flowId) {
    const { token } = await createFlowSession({ flowId: start.flowId, municipalityId: job.municipality_id, phone: job.phone, database: client, now });
    const content = flowMessageContent({ flowId: start.flowId, token });
    if (start.flowId === FUNDAI_FLOW_ID) {
      const portal = readPublicUrl(env).url;
      if (portal) content.interactive.body.text += `\n\nAnimal já cadastrado? Para entrar como tutor e escolher seu animal, acesse o portal de ${sender.name}: ${portal}`;
    }
    return { content, text: content.interactive.body.text, tokenHash: hashFlowToken(token) };
  }
  const text = startPortalText({ name: sender.name, publicUrl: readPublicUrl(env).url });
  return { content: textMessageContent(text), text };
}

async function skipped(client, job, reason) {
  const outcome = { state: State.SKIPPED, reason };
  await recordStartReplyResult(client, job, outcome);
  return { job, outcome };
}

// Contact first, then reply row. Inbound choices take the same lock before consuming a menu or opening a ticket.
async function prepareReply(client, candidate, options) {
  const { municipality_id: municipalityId, phone } = candidate;
  const sender = await getStartSender(client, municipalityId);
  const pilot = isFundai(sender?.slug, sender?.value?.wabaId);
  if (pilot) await lockPreference(client, municipalityId, noticePhones(phone));
  const contact = await lockConversation(client, municipalityId, phone);
  const job = await lockPendingStartReply(client, candidate);
  if (!job) return null;
  const now = options.now();
  if (job.consumed_at || !serviceWindow(job.created_at, now).open || !serviceWindow(contact?.last_inbound_at, now).open) {
    return skipped(client, job, "window_closed");
  }
  const start = readStartSettings(sender?.value?.start);
  const runtime = getRuntimeConfig(sender?.value, options.env, sender?.slug);
  const flags = pilot && await protectionFor(client, municipalityId, runtime);
  let preference = null;
  if (pilot && job.kind === Notice.ATTENDANT_CONFIRMATION) {
    const source = await findMessage(client, { municipalityId, id: job.source_message_id });
    if (source?.phone === phone && source.message_type === "text") preference = preferenceCommand(source.text_body);
  }
  if (pilot && paused(flags, null, true)) return skipped(client, job, DeliveryCode.WHATSAPP_PAUSED);
  if (pilot && NOTICE_KEYS[job.kind]) {
    contact.notice_consent = await noticePreference(client, municipalityId, phone);
    if (preference !== null && preference !== contact.notice_consent) return skipped(client, job, "preference_changed");
    if (preference === null && paused(flags)) return skipped(client, job, DeliveryCode.WHATSAPP_PAUSED);
  }
  // The unavailable notice is the only reply of an inactive municipality, and it is never sent by an active one.
  const allowed = job.kind === Notice.SERVICE_UNAVAILABLE ? sender?.active === false : Boolean(sender?.active && (start || preference !== null));
  if (!isWhatsappReady(runtime) || runtime.phoneNumberId !== job.phone_number_id || !allowed) {
    return skipped(client, job, DeliveryCode.NOT_CONFIGURED);
  }
  // An open attendance belongs to the team: only the notices go out during it, and they are kept in it.
  const attendanceId = await findOpenAttendanceId(client, municipalityId, phone);
  if (attendanceId && !NOTICE_KEYS[job.kind]) return skipped(client, job, "contact_busy");
  if (!attendanceId && preference === null && job.kind === Notice.ATTENDANT_CONFIRMATION) return skipped(client, job, "attendance_closed");
  if (job.kind === Fixed.PROCEDURES && start.flowId && !flowSessionPhone(phone)) {
    return skipped(client, job, DeliveryCode.INVALID_RECIPIENT);
  }

  const confirmation = preference === null ? "" : preferenceReply(preference);
  const reply = confirmation ? { content: textMessageContent(confirmation), text: confirmation }
    : await buildReply(client, job, start, sender, { now, env: options.env, runtime, contact, attendanceId });
  if (!reply || reply.skip) return skipped(client, job, "notice_disabled");
  const { content, text, tokenHash, onFailure } = reply;
  if (pilot && confidentialMessage(content)) return skipped(client, job, DeliveryCode.WHATSAPP_PRIVATE_DATA);
  if (pilot && preference === null && NOTICE_KEYS[job.kind]) {
    const blocked = await guardNotice({
      municipalityId, runtime, phone, event: job.kind, identity: [attendanceId, text],
    }, client, { inTransaction: true });
    if (blocked) return skipped(client, job, blocked.code);
  }
  const outboundId = await insertPendingMessage(client, {
    municipalityId, phone, attendanceId, origin: MessageOrigin.SYSTEM, type: content.type, text,
  });
  await startReplyDispatch(client, job, outboundId);
  return { job, outboundId, tokenHash, runtime, content, onFailure };
}

function dispatchOutcome(result) {
  if (result.ok && result.wamid) return { state: State.SENT };
  if (result.httpStatus >= 400 && result.httpStatus < 500 && result.httpStatus !== 408) {
    return { state: State.FAILED, reason: result.httpStatus === 429 ? DeliveryCode.RATE_LIMITED : DeliveryCode.PROVIDER_REJECTED };
  }
  return { state: State.UNCERTAIN, reason: result.transportCode || "unconfirmed_acceptance" };
}

function logDispatch(logger, job, outcome, result) {
  const details = { replyId: job.id, kind: job.kind, state: outcome.state, reason: outcome.reason };
  if (Number.isSafeInteger(result?.errorCode)) details.metaCode = result.errorCode;
  if (Number.isSafeInteger(result?.httpStatus)) details.httpStatus = result.httpStatus;
  if (outcome.state === State.SENT || outcome.state === State.SKIPPED) logger.info?.("[WhatsApp START] Reply processed", details);
  else logger.warn("[WhatsApp START] Reply processed", details);
}

async function finishDispatch(database, { job, outboundId, tokenHash }, result, outcome) {
  const store = () => withTransaction(async (client) => {
    const message = { id: outboundId, municipalityId: job.municipality_id };
    if (outcome.state === State.SENT) await markMessageSent(client, { ...message, wamid: result.wamid });
    if (outcome.state === State.FAILED) {
      await markMessageFailed(client, { ...message, code: result.calendar?.code || outcome.reason });
      if (tokenHash) await deleteUnfinishedFlowSession(client, { tokenHash, municipalityId: job.municipality_id });
    }
    await recordStartReplyResult(client, job, outcome);
  }, database);
  try {
    await store();
  } catch (error) {
    if (outcome.state !== State.SENT || error.code !== "23505" || error.constraint !== "whatsapp_messages_wamid_idx") throw error;
    // A receipt can commit a placeholder between the merge's DELETE and UPDATE. Reconcile the same acknowledgement without resending.
    await store();
  }
}

// One alternative reply to the same inbound choice, only for a definitive Flow format rejection.
// Never resend on ambiguous results, rate limits, policy restrictions or a changed conversation.
async function offerCalendarList(database, { job, content }, { fetchImpl, logger, env, now }) {
  const { municipality_id: municipalityId, phone, phone_number_id: phoneNumberId } = job;
  const fallback = await withTransaction(async client => {
    const sender = await getStartSender(client, municipalityId);
    const runtime = getRuntimeConfig(sender?.value, env, sender?.slug);
    if (!sender?.active || !isWhatsappReady(runtime) || runtime.phoneNumberId !== phoneNumberId ||
        !chatEnabled({ slug: sender.slug, wabaId: runtime.wabaId, start: readStartSettings(sender.value.start), phone })) return null;
    await lockPreference(client, municipalityId, noticePhones(phone));
    const contact = await lockConversation(client, municipalityId, phone, { allowReferences: true });
    const at = now();
    if (!serviceWindow(job.created_at, at).open || !serviceWindow(contact?.last_inbound_at, at).open ||
        paused(await protectionFor(client, municipalityId, runtime), null, true) ||
        await findOpenAttendanceId(client, municipalityId, phone) ||
        await hasPendingProcedureReply(client, { municipalityId, phone, phoneNumberId })) return null;
    const reply = await calendarList(client, job, at, content.interactive.action.parameters.flow_token);
    if (!reply) return null;
    const id = await insertPendingMessage(client, {
      municipalityId, phone, origin: MessageOrigin.SYSTEM, type: reply.content.type, text: reply.text,
    });
    return { id, runtime, content: reply.content };
  }, database);
  if (!fallback) return;
  const response = await postWhatsappServiceMessage(fallback.runtime, phone, fallback.content, { fetchImpl });
  const outcome = dispatchOutcome(response);
  const message = { municipalityId, id: fallback.id };
  if (outcome.state === State.SENT) {
    await withTransaction(client => markMessageSent(client, { ...message, wamid: response.wamid }), database);
  } else if (outcome.state === State.FAILED) {
    await markMessageFailed(database, { ...message, code: outcome.reason });
  }
  logger.info?.("[WhatsApp START] Calendar list", { replyId: job.id, state: outcome.state });
}

// The Meta refused a standalone form: the citizen is told, and the conversation waits in the triage
// queue for a person, with the choice that asked for the form and its name as the tag. A contact already in an attendance stays in it.
async function handOverToTriage(database, job, runtime, { fetchImpl, logger, now }) {
  const { municipality_id: municipalityId, phone } = job;
  const outboundId = await withTransaction(async (client) => {
    const contact = await lockConversation(client, municipalityId, phone);
    if (!serviceWindow(contact?.last_inbound_at, now()).open) return null;
    const procedures = (await loadAttendanceMenu(municipalityId, client)).find(({ id }) => id === Fixed.PROCEDURES);
    const inbound = { municipalityId, phone, messageId: job.source_message_id, type: "interactive", occurredAt: null };
    const existing = await findOpenAttendanceId(client, municipalityId, phone);
    const attendanceId = existing || (await openAttendance(client, inbound, { tags: [procedures.name], now: now() })).attendanceId;
    if (!attendanceId || contact.notice_consent === false) return null;
    return insertPendingMessage(client, { municipalityId, phone, attendanceId, origin: MessageOrigin.SYSTEM, type: "text", text: FLOW_UNAVAILABLE_TEXT });
  }, database);
  if (!outboundId) return;
  const result = await postWhatsappServiceMessage(runtime, phone, textMessageContent(FLOW_UNAVAILABLE_TEXT), { fetchImpl });
  await withTransaction(async (client) => {
    const message = { id: outboundId, municipalityId };
    if (result.ok && result.wamid) await markMessageSent(client, { ...message, wamid: result.wamid });
    else await markMessageFailed(client, { ...message, code: result.transportCode || DeliveryCode.PROVIDER_REJECTED });
  }, database);
  logger.warn("[WhatsApp START] Flow refused by Meta; contact sent to triage", { replyId: job.id, noticeSent: Boolean(result.ok && result.wamid) });
}

export async function processNextStartReply(database = pool, { fetchImpl, logger = console, env = process.env, now = () => new Date() } = {}) {
  const candidate = await findNextStartReply(database);
  if (!candidate) return false;
  const prepared = await withTransaction((client) => prepareReply(client, candidate, { env, now }), database);
  if (!prepared) return true;
  const { job, outcome, runtime, content } = prepared;
  if (outcome) {
    logDispatch(logger, job, outcome);
    return true;
  }

  logger.info?.("[WhatsApp START] Sending reply", { replyId: job.id, kind: job.kind });
  const result = await postWhatsappServiceMessage(runtime, job.phone, content, { fetchImpl });
  const finished = dispatchOutcome(result);
  await finishDispatch(database, prepared, result, finished);
  logDispatch(logger, job, finished, result);
  if (finished.state === State.FAILED) prepared.onFailure?.();
  if (finished.state === State.FAILED && result.calendar?.offerList && !prepared.tokenHash && job.kind === Fixed.PROCEDURES) {
    await offerCalendarList(database, prepared, { fetchImpl, logger, env, now }).catch(() => {
      logger.warn("[WhatsApp START] Calendar list unavailable", { replyId: job.id });
    });
  }
  if (finished.state === State.FAILED && prepared.tokenHash) await handOverToTriage(database, job, runtime, { fetchImpl, logger, now });
  return true;
}

export async function recoverInterruptedStartReplies(database = pool, logger = console) {
  const recovered = await markInterruptedStartReplies(database, new Date(Date.now() - SEND_RECOVERY_MS));
  if (recovered) logger.warn("[WhatsApp START] Interrupted sends have uncertain results", { replies: recovered });
}
