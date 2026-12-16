export async function insertAttendanceEvent(client, {
  attendanceId, municipalityId, action, actorId = null, fromSectorId = null, toSectorId = null, fromAssigneeId = null, toAssigneeId = null, reason = null,
}) {
  const { rows } = await client.query(
    `INSERT INTO whatsapp_attendance_events (
       attendance_id, municipality_id, action, actor_id, from_sector_id, to_sector_id, from_assignee_id, to_assignee_id, reason
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
    [attendanceId, municipalityId, action, actorId, fromSectorId, toSectorId, fromAssigneeId, toAssigneeId, reason],
  );
  return rows[0].id;
}

export async function listAttendanceEvents(database, { attendanceId, municipalityId }) {
  const { rows } = await database.query(
    `SELECT e.id, e.action, e.from_sector_id, e.to_sector_id, e.reason, e.created_at,
            actor.name AS actor_name, from_user.name AS from_assignee_name, to_user.name AS to_assignee_name
       FROM whatsapp_attendance_events e
       LEFT JOIN users actor ON actor.id = e.actor_id
       LEFT JOIN users from_user ON from_user.id = e.from_assignee_id
       LEFT JOIN users to_user ON to_user.id = e.to_assignee_id
      WHERE e.attendance_id = $1 AND e.municipality_id = $2
      ORDER BY e.created_at, e.id`,
    [attendanceId, municipalityId],
  );
  return rows;
}
