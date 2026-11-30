import { START_MENU_REPLY, WhatsappStartOption, WhatsappStartReplyState } from "../../../../shared/whatsapp-start-contract.js";
import { findOpenAttendanceId, lockConversation } from "../../repositories/whatsapp-attendances.js";
import { consumeStartMenus, enqueueStartReply, findCurrentStartMenu, hasPendingProcedureReply } from "../../repositories/whatsapp-start-replies.js";
import { attachInboundToAttendance, openTriageAttendance, PASSIVE_MESSAGE_TYPES } from "../whatsapp-attendance/attendance-inbound.js";
import { readStartSettings } from "./start-settings.js";

const START_OPTIONS = new Set(Object.values(WhatsappStartOption));

// Called after the inbound message is persisted. The conversation lock serializes menu decisions and handoffs.
export async function routeWhatsappInboundMessage(client, inbound, { start, active, phoneNumberId, message, flowReply, now }) {
  const { municipalityId, phone, type } = inbound;
  if (!phone) return null;
  await lockConversation(client, municipalityId, phone);
  const attendanceId = await findOpenAttendanceId(client, municipalityId, phone);
  if (attendanceId) {
    await attachInboundToAttendance(client, { ...inbound, attendanceId });
    return null;
  }
  if (flowReply || PASSIVE_MESSAGE_TYPES.has(type)) return null;

  const listReply = type === "interactive" && message.interactive?.type === "list_reply";
  const settings = active && readStartSettings(start);
  if (!settings) {
    if (!listReply) await openTriageAttendance(client, inbound);
    return null;
  }
  if (!/^\d{8,15}$/.test(phone)) return null;
  const scope = { ...inbound, phoneNumberId, now };
  // A form being prepared answers in a moment; an unfinished form sent earlier does not stop the menu, so the person can still ask
  // for a new form or for an attendant.
  if (await hasPendingProcedureReply(client, scope)) return null;
  const menu = await findCurrentStartMenu(client, scope);

  if (listReply) {
    const option = message.interactive.list_reply?.id;
    const contextId = message.context?.id;
    if (!START_OPTIONS.has(option) || typeof contextId !== "string" || !contextId) return null;
    // Meta can deliver the selection before the send acknowledgement has been written to the menu row.
    if (menu?.state === WhatsappStartReplyState.SENDING && !menu.wamid) throw new Error("START menu acknowledgement pending");
    if (!menu?.wamid || menu.wamid !== contextId) return null;
    await consumeStartMenus(client, scope);
    if (option === WhatsappStartOption.ATTENDANT) await openTriageAttendance(client, inbound);
    else await enqueueStartReply(client, { ...scope, kind: option });
    return option;
  }

  if (menu) return null;
  await enqueueStartReply(client, { ...scope, kind: START_MENU_REPLY });
  return START_MENU_REPLY;
}
