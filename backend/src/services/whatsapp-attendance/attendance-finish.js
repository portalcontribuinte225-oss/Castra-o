import { AttendanceEventAction, AttendanceStatus } from "../../../../shared/whatsapp-attendance-contract.js";
import { insertAttendanceEvent } from "../../repositories/whatsapp-attendance-events.js";
import { updateAttendance } from "../../repositories/whatsapp-attendances.js";

// Both callers have already locked the contact and its attendance.
export async function finishAttendance(client, row, { actorId = null, reason = null, now = new Date() }) {
  await updateAttendance(client, {
    id: row.id, municipalityId: row.municipality_id, status: AttendanceStatus.CLOSED, sectorId: row.sector_id,
    assigneeId: row.assignee_id, unreadCount: 0, closedAt: now,
  });
  await insertAttendanceEvent(client, {
    attendanceId: row.id, municipalityId: row.municipality_id, action: AttendanceEventAction.CLOSED, actorId, reason,
  });
}
