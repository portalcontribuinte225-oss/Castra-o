import { pool } from "../../db/index.js";
import { DeliveryCode } from "../../../../shared/notification-contract.js";
import { MessageOrigin } from "../../../../shared/whatsapp-attendance-contract.js";
import { START_MENU_REPLY, WhatsappStartMode, WhatsappStartOption, WhatsappStartReplyState as State } from "../../../../shared/whatsapp-start-contract.js";
import { findOpenAttendanceId, lockConversation } from "../../repositories/whatsapp-attendances.js";
import { deleteUnfinishedFlowSession } from "../../repositories/whatsapp-flow-sessions.js";
import { insertPendingMessage, markMessageFailed, markMessageSent } from "../../repositories/whatsapp-messages.js";
import { findNextStartReply, getStartSender, lockPendingStartReply, markInterruptedStartReplies, recordStartReplyResult, startReplyDispatch } from "../../repositories/whatsapp-start-replies.js";
import { readPublicUrl } from "../public-url.js";
import { serviceWindow } from "../whatsapp-attendance/attendance-views.js";
import { flowMessageContent, FLOW_MESSAGE_TEXT } from "../whatsapp-flow/flow-message.js";
import { createFlowSession, flowSessionPhone, hasActiveContactFlow, hashFlowToken } from "../whatsapp-flow/flow-session.js";
import { isWhatsappReady } from "../whatsapp-credentials.js";
import { getRuntimeConfig, postWhatsappServiceMessage } from "../whatsapp.js";
import { startMenuContent, startPortalText, START_MENU_TEXT } from "./start-message.js";
import { startSettingsForContact } from "./start-settings.js";

const SEND_RECOVERY_MS = 60_000;

async function withStartTransaction(database, action) {
  const client = await database.connect();
  try {
    await client.query("BEGIN");
    const result = await action(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

async function buildReply(client, job, start, sender, { now, env }) {
  if (job.kind === START_MENU_REPLY) return { content: startMenuContent(), text: START_MENU_TEXT };
  if (job.kind === WhatsappStartOption.PROCEDURES) {
    const { token } = await createFlowSession({
      municipalityId: job.municipality_id, phone: job.phone, simulated: job.mode === WhatsappStartMode.DRAFT, database: client, now,
    });
    return { content: flowMessageContent({ flowId: start.flowId, mode: job.mode, token }), text: FLOW_MESSAGE_TEXT, tokenHash: hashFlowToken(token) };
  }
  const text = startPortalText(job.kind, { name: sender.name, slug: sender.slug, publicUrl: readPublicUrl(env).url });
  return { content: { type: "text", text: { body: text, preview_url: false } }, text };
}

async function skipped(client, job, reason) {
  const outcome = { state: State.SKIPPED, reason };
  await recordStartReplyResult(client, job, outcome);
  return { job, outcome };
}

// Contact first, then reply row. Inbound choices take the same lock before consuming a menu or opening a ticket.
async function prepareReply(client, candidate, options) {
  const { municipality_id: municipalityId, phone } = candidate;
  const contact = await lockConversation(client, municipalityId, phone);
  const job = await lockPendingStartReply(client, candidate);
  if (!job) return null;
  const now = options.now();
  if (job.consumed_at || !serviceWindow(job.created_at, now).open || !serviceWindow(contact?.last_inbound_at, now).open) {
    return skipped(client, job, "window_closed");
  }
  const sender = await getStartSender(client, municipalityId);
  const start = startSettingsForContact(sender?.value?.start, phone);
  const runtime = getRuntimeConfig(sender?.value, options.env);
  if (!isWhatsappReady(runtime) || runtime.phoneNumberId !== job.phone_number_id || start?.mode !== job.mode) {
    return skipped(client, job, DeliveryCode.NOT_CONFIGURED);
  }
  if (await findOpenAttendanceId(client, municipalityId, phone) || await hasActiveContactFlow(client, { municipalityId, phone, now })) {
    return skipped(client, job, "contact_busy");
  }
  if (job.kind === WhatsappStartOption.PROCEDURES && !flowSessionPhone(phone)) return skipped(client, job, DeliveryCode.INVALID_RECIPIENT);

  const { content, text, tokenHash } = await buildReply(client, job, start, sender, { now, env: options.env });
  const outboundId = await insertPendingMessage(client, { municipalityId, phone, origin: MessageOrigin.SYSTEM, type: content.type, text });
  await startReplyDispatch(client, job, outboundId);
  return { job, outboundId, tokenHash, runtime, content };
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
  const store = () => withStartTransaction(database, async (client) => {
    const message = { id: outboundId, municipalityId: job.municipality_id };
    if (outcome.state === State.SENT) await markMessageSent(client, { ...message, wamid: result.wamid });
    if (outcome.state === State.FAILED) {
      await markMessageFailed(client, { ...message, code: outcome.reason });
      if (tokenHash) await deleteUnfinishedFlowSession(client, { tokenHash, municipalityId: job.municipality_id });
    }
    await recordStartReplyResult(client, job, outcome);
  });
  try {
    await store();
  } catch (error) {
    if (outcome.state !== State.SENT || error.code !== "23505" || error.constraint !== "whatsapp_messages_wamid_idx") throw error;
    // A receipt can commit a placeholder between the merge's DELETE and UPDATE. Reconcile the same acknowledgement without resending.
    await store();
  }
}

export async function processNextStartReply(database = pool, { fetchImpl, logger = console, env = process.env, now = () => new Date() } = {}) {
  const candidate = await findNextStartReply(database);
  if (!candidate) return false;
  const prepared = await withStartTransaction(database, (client) => prepareReply(client, candidate, { env, now }));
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
  return true;
}

export async function recoverInterruptedStartReplies(database = pool, logger = console) {
  const recovered = await markInterruptedStartReplies(database, new Date(Date.now() - SEND_RECOVERY_MS));
  if (recovered) logger.warn("[WhatsApp START] Interrupted sends have uncertain results", { replies: recovered });
}
