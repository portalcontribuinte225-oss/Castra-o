import { AttendanceStatus } from "../../../shared/whatsapp-attendance-contract.js";

export async function saveWait(client, row, cycle, nextCheck) {
  await client.query(
    `UPDATE whatsapp_attendances SET status = $3, wait_cycle = $4, next_wait_check = $5, updated_at = NOW()
       WHERE id = $1 AND municipality_id = $2`,
    [row.id, row.municipality_id, cycle ? AttendanceStatus.AWAITING : AttendanceStatus.IN_PROGRESS, cycle, nextCheck],
  );
}

// A calendar or timeout edit can move the next deadline earlier. Wake active waits without charging paused time.
export async function rescheduleWaits(client, municipalityId) {
  await client.query(
    `UPDATE whatsapp_attendances SET next_wait_check = NOW()
      WHERE municipality_id = $1 AND next_wait_check > NOW()`, [municipalityId],
  );
}

export async function dueWaits(database, now, limit) {
  const { rows } = await database.query(
    `SELECT id, municipality_id, phone FROM whatsapp_attendances WHERE next_wait_check <= $1
     ORDER BY next_wait_check, id LIMIT $2`, [now, limit],
  );
  return rows;
}

export async function enqueueNotice(client, { municipalityId, phone, attendanceId = null, kind, occurrence, throttle = false }) {
  await client.query(
    `INSERT INTO whatsapp_attendance_notices (municipality_id, phone, attendance_id, kind, occurrence)
     SELECT $1, $2, $3, $4, $5 WHERE NOT $6::boolean OR NOT EXISTS (
       SELECT 1 FROM whatsapp_attendance_notices WHERE municipality_id = $1 AND phone = $2 AND kind = $4
       AND created_at > NOW() - INTERVAL '1 hour')
     ON CONFLICT (municipality_id, phone, kind, occurrence) DO NOTHING`,
    [municipalityId, phone, attendanceId, kind, occurrence, throttle],
  );
}

// Lock the oldest pending job. Never retry a send whose acknowledgement might have been lost.
export async function claimNotice(client) {
  const { rows } = await client.query(
    `WITH candidate AS (
       SELECT id, municipality_id FROM whatsapp_attendance_notices WHERE claimed_at IS NULL ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED
     )
     UPDATE whatsapp_attendance_notices n SET claimed_at = clock_timestamp()
       FROM candidate c WHERE n.id = c.id AND n.municipality_id = c.municipality_id RETURNING n.*`,
  );
  return rows[0];
}

export async function setNoticeConsent(client, { municipalityId, phone, occurredAt }, allowed) {
  await client.query(
    `UPDATE whatsapp_conversations SET notice_consent = $3, consent_at = COALESCE($4, NOW())
     WHERE municipality_id = $1 AND phone = $2 AND (consent_at IS NULL OR consent_at <= COALESCE($4, NOW()))`,
    [municipalityId, phone, allowed, occurredAt],
  );
}
