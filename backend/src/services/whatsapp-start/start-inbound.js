import { currentChat } from "../../repositories/whatsapp-chat.js";
import { saveFlowSession, deleteUnfinishedFlowSession } from "../../repositories/whatsapp-flow-sessions.js";
import { changePreference, preferenceCommand } from "../whatsapp-chat/preferences.js";
import { chatEnabled, chatPhone, isFundai } from "../whatsapp-chat/scope.js";
import { isHomeChoice } from "../whatsapp-chat/prompts.js";
import { AttendanceMenuFixedOption } from "../../../../shared/attendance-settings-contract.js";
import { setNoticeConsent } from "../../repositories/attendance-automation.js";
import { START_MENU_REPLY, WhatsappStartNotice, WhatsappStartReplyState } from "../../../../shared/whatsapp-start-contract.js";
import { findOpenAttendanceId, lockConversation } from "../../repositories/whatsapp-attendances.js";
import {
  consumeStartMenus, enqueueStartReply, findCurrentStartMenu, hasPendingProcedureReply, hasRecentStartReply,
} from "../../repositories/whatsapp-start-replies.js";
import { PASSIVE_MESSAGE_TYPES } from "../../../../shared/whatsapp-attendance-contract.js";
import { attachInboundToAttendance, openAttendance } from "../whatsapp-attendance/attendance-inbound.js";
import { startOptions, menuOptionDestination } from "../attendance-settings/attendance-menu.js";
import { isWhatsappRecipient } from "../whatsapp-cloud-messages.js";
import { readStartSettings } from "./start-settings.js";

const MENU_IN_FLIGHT = new Set([WhatsappStartReplyState.PENDING, WhatsappStartReplyState.SENDING]);
const UNAVAILABLE_NOTICE_INTERVAL_MS = 24 * 3_600_000;

// An inactive municipality answers only that the service is unavailable, at most once a day per contact.
async function noticeUnavailableService(client, scope) {
  const kind = WhatsappStartNotice.SERVICE_UNAVAILABLE;
  const since = new Date(scope.now.getTime() - UNAVAILABLE_NOTICE_INTERVAL_MS);
  if (!isWhatsappRecipient(scope.phone) || await hasRecentStartReply(client, { ...scope, kind, since })) return null;
  await enqueueStartReply(client, { ...scope, kind });
  return kind;
}

// The existing self-service queue handles registration and the gallery. Only human destinations open an attendance.
async function answerChoice(client, inbound, scope, choice, chat) {
  const option = (await startOptions(inbound.municipalityId, client, chat)).find(({ id }) => id === choice);
  if (!option) {
    await enqueueStartReply(client, { ...scope, kind: START_MENU_REPLY });
    return START_MENU_REPLY;
  }
  if ((chat && option.adoptionGallery) || option.procedureId || option.id === AttendanceMenuFixedOption.PROCEDURES) {
    await enqueueStartReply(client, { ...scope, kind: AttendanceMenuFixedOption.PROCEDURES });
    return AttendanceMenuFixedOption.PROCEDURES;
  }
  const sectorId = await menuOptionDestination(client, inbound.municipalityId, option);
  const { confirm } = await openAttendance(client, inbound, { sectorId, tags: [option.name], now: scope.now });
  if (!confirm) return null;
  await enqueueStartReply(client, { ...scope, kind: WhatsappStartNotice.ATTENDANT_CONFIRMATION });
  return WhatsappStartNotice.ATTENDANT_CONFIRMATION;
}

// A signed Flow reply is only a receipt. Never use a date, location or time supplied by the webhook.
async function resumeCalendar(client, scope, message) {
  let params;
  try { params = JSON.parse(message.interactive?.nfm_reply?.response_json); } catch { return null; }
  if (!params?.calendar_receipt || !params.calendar_hash) return null;
  const row = await currentChat(client, { ...scope, localPhone: chatPhone(scope.phone) }, true);
  const chat = row?.progress?.chat;
  const calendar = chat?.calendar;
  if (chat?.step !== "calendar" || !calendar?.selected || calendar.queued || row.token_hash !== params.calendar_hash ||
      calendar.receipt !== params.calendar_receipt) return null;
  calendar.queued = String(scope.messageId);
  await saveFlowSession(client, { tokenHash: row.token_hash, progress: row.progress, municipalityId: scope.municipalityId });
  const kind = AttendanceMenuFixedOption.PROCEDURES;
  await enqueueStartReply(client, { ...scope, kind });
  return kind;
}

// Called after the inbound message is persisted. The conversation lock serializes menu decisions and handoffs.
export async function routeWhatsappInboundMessage(client, inbound, { start, active, slug, wabaId, phoneNumberId, message, flowReply, now }) {
  const { municipalityId, phone, type } = inbound;
  if (!phone) return null;
  const settings = readStartSettings(start);
  const registrationEnabled = chatEnabled({ slug, wabaId, phone, start: settings });
  await lockConversation(client, municipalityId, phone, { allowReferences: registrationEnabled });
  const attendanceId = await findOpenAttendanceId(client, municipalityId, phone);
  if (attendanceId) await attachInboundToAttendance(client, { ...inbound, attendanceId });
  if (flowReply && registrationEnabled && active && !attendanceId && isWhatsappRecipient(phone)) {
    return resumeCalendar(client, { ...inbound, phoneNumberId, now }, message);
  }
  if (flowReply || PASSIVE_MESSAGE_TYPES.includes(type)) return null;
  const command = type === "text" && typeof message.text?.body === "string" ? message.text.body.trim().toUpperCase() : "";
  const scope = { ...inbound, phoneNumberId, now };
  const preference = isFundai(slug, wabaId) ? preferenceCommand(command) : null;
  if (preference !== null) {
    const confirm = await changePreference(client, inbound, preference, now);
    if (!confirm || !active || !isWhatsappRecipient(phone)) return null;
    // Acknowledgements use the existing confirmation queue, linked to their source command.
    const kind = WhatsappStartNotice.ATTENDANT_CONFIRMATION;
    await enqueueStartReply(client, { ...scope, kind });
    return kind;
  }
  if (["SAIR", "PARAR", "STOP", "CANCELAR AVISOS", "RECEBER AVISOS"].includes(command)) {
    await setNoticeConsent(client, inbound, command === "RECEBER AVISOS");
    return null;
  }
  if (!active) return noticeUnavailableService(client, scope);
  if (attendanceId) return null;

  const listReply = type === "interactive" && message.interactive?.type === "list_reply";
  if (!settings) {
    if (!listReply) await openAttendance(client, inbound, { now, direct: true });
    return null;
  }
  if (!isWhatsappRecipient(phone)) return null;
  // A form being prepared answers in a moment; an unfinished form sent earlier does not stop the menu, so the person can still ask
  // for a new form or for an attendant.
  // A phone can return the new button before the sending worker stores Meta's acknowledgement.
  const buttonId = message.interactive?.button_reply?.id || message.interactive?.list_reply?.id;
  const chatChoice = registrationEnabled && type === "interactive" && typeof buttonId === "string" && buttonId.startsWith("pa_");
  const home = chatChoice && isHomeChoice(buttonId);
  if (await hasPendingProcedureReply(client, scope, { includeSending: !chatChoice })) return null;
  if (registrationEnabled) {
    const chat = await currentChat(client, { ...scope, localPhone: chatPhone(phone) }, home);
    if (chat) {
      // An earlier draft or receipt must not discard a new registration.
      if (["MENU", "CANCELAR", "INÍCIO", "INICIO"].includes(command) || (home && chat.progress?.chat?.homeId === buttonId)) {
        await deleteUnfinishedFlowSession(client, { municipalityId, tokenHash: chat.token_hash });
      } else {
        await enqueueStartReply(client, { ...scope, kind: AttendanceMenuFixedOption.PROCEDURES });
        return AttendanceMenuFixedOption.PROCEDURES;
      }
    }
  }
  const menu = await findCurrentStartMenu(client, scope);

  const buttonReply = registrationEnabled && type === "interactive" && message.interactive?.type === "button_reply";
  if (!home && (listReply || buttonReply)) {
    const choice = listReply ? message.interactive.list_reply?.id : message.interactive.button_reply?.id;
    const contextId = message.context?.id;
    if (typeof choice !== "string" || !choice || typeof contextId !== "string" || !contextId) return null;
    // Meta can deliver the selection before the send acknowledgement has been written to the menu row.
    if (menu?.state === WhatsappStartReplyState.SENDING && !menu.wamid) throw new Error("START menu acknowledgement pending");
    if (!menu?.wamid || menu.wamid !== contextId) return null;
    await consumeStartMenus(client, scope);
    return answerChoice(client, inbound, scope, choice, registrationEnabled);
  }

  // Writing instead of choosing gets the menu again; a menu still on its way is enough. Only the newest menu takes a choice.
  if (menu && MENU_IN_FLIGHT.has(menu.state)) return null;
  if (menu) await consumeStartMenus(client, scope);
  await enqueueStartReply(client, { ...scope, kind: START_MENU_REPLY });
  return START_MENU_REPLY;
}
