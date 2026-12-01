import { DocumentSequence } from "../../../../shared/document-number-contract.js";
import { AttendanceEventAction } from "../../../../shared/whatsapp-attendance-contract.js";
import { nextDocumentNumber } from "../../repositories/document-numbers.js";
import { insertAttendanceEvent } from "../../repositories/whatsapp-attendance-events.js";
import { createAttendance, registerAttendanceMessage } from "../../repositories/whatsapp-attendances.js";
import { linkMessageToAttendance } from "../../repositories/whatsapp-messages.js";

// Messages that are not someone asking for attention: a reaction to a message, or a notice of the WhatsApp system.
export const PASSIVE_MESSAGE_TYPES = new Set(["reaction", "system"]);

export async function attachInboundToAttendance(client, { municipalityId, messageId, type, occurredAt, attendanceId }) {
  await linkMessageToAttendance(client, { messageId, municipalityId, attendanceId });
  await registerAttendanceMessage(client, { attendanceId, occurredAt, unread: !PASSIVE_MESSAGE_TYPES.has(type) });
}

// The inbound router holds the contact's lock before assigning a new protocol. The attendance opens in the sector of the START option
// that asked for it, or in the triage queue (null), with the name of that option as its tag.
export async function openAttendance(client, inbound, { sectorId = null, tags = [] } = {}) {
  const { municipalityId, phone, occurredAt } = inbound;
  const protocol = await nextDocumentNumber(client, { municipalityId, sequence: DocumentSequence.PROTOCOL });
  const attendanceId = await createAttendance(client, { municipalityId, phone, protocol, openedAt: occurredAt, sectorId, tags });
  await insertAttendanceEvent(client, { attendanceId, municipalityId, action: AttendanceEventAction.OPENED, toSectorId: sectorId });
  await attachInboundToAttendance(client, { ...inbound, attendanceId });
  return attendanceId;
}
