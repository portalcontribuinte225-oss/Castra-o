import { AttendanceNotice as N } from "../../../../shared/attendance-automation-contract.js";
import { enqueueNotice } from "../../repositories/attendance-automation.js";
import { absenceReason } from "../attendance-settings/attendance-clock.js";
import { loadSettings } from "../attendance-settings/attendance-settings.js";
import { DocumentSequence } from "../../../../shared/document-number-contract.js";
import { AttendanceEventAction, PASSIVE_MESSAGE_TYPES } from "../../../../shared/whatsapp-attendance-contract.js";
import { nextDocumentNumber } from "../../repositories/document-numbers.js";
import { insertAttendanceEvent } from "../../repositories/whatsapp-attendance-events.js";
import { createAttendance, registerAttendanceMessage } from "../../repositories/whatsapp-attendances.js";
import { linkMessageToAttendance } from "../../repositories/whatsapp-messages.js";

export async function attachInboundToAttendance(client, { municipalityId, messageId, type, occurredAt, attendanceId }) {
  await linkMessageToAttendance(client, { messageId, municipalityId, attendanceId });
  await registerAttendanceMessage(client, { municipalityId, attendanceId, occurredAt, unread: !PASSIVE_MESSAGE_TYPES.includes(type) });
}

// The inbound router holds the contact's lock before assigning a new protocol. The attendance opens in the sector of the START option
// that asked for it, or in the triage queue (null), with the name of that option as its tag.
export async function openAttendance(client, inbound, { sectorId = null, tags = [], now = new Date(), direct = false } = {}) {
  const { municipalityId, phone, occurredAt } = inbound;
  const { hours, messages } = await loadSettings(municipalityId, client);
  const absence = absenceReason(hours, now);
  const occurrence = `inbound:${inbound.messageId}`;
  const notify = (kind, attendanceId, throttle = false) => enqueueNotice(client, { municipalityId, phone, kind, occurrence, attendanceId, throttle });
  if (absence && !hours.allowQueueOutsideHours) {
    if (messages[absence].enabled) await notify(absence, null, true);
    return { attendanceId: null, confirm: false };
  }
  const protocol = await nextDocumentNumber(client, { municipalityId, sequence: DocumentSequence.PROTOCOL });
  const attendanceId = await createAttendance(client, { municipalityId, phone, protocol, openedAt: occurredAt, sectorId, tags });
  await insertAttendanceEvent(client, { attendanceId, municipalityId, action: AttendanceEventAction.OPENED, toSectorId: sectorId });
  await attachInboundToAttendance(client, { ...inbound, attendanceId });
  if (messages[N.PROTOCOL].enabled) await notify(N.PROTOCOL, attendanceId);
  if (absence && messages[absence].enabled) await notify(absence, attendanceId, true);
  const confirm = messages[N.QUEUE].enabled && !(absence && messages[absence].enabled);
  if (direct && confirm && messages[N.QUEUE].configured) await notify(N.QUEUE, attendanceId);
  return { attendanceId, confirm };
}
