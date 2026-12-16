import { AttendanceStatus } from "../../../shared/whatsapp-attendance-contract.js";

const ATTENDANCE_COLUMNS = `a.id, a.municipality_id, a.phone, a.protocol, a.status, a.sector_id, a.assignee_id, a.unread_count, a.tags,
  a.wait_cycle, a.last_message_at, a.opened_at, a.closed_at, c.profile_name, c.last_inbound_at, u.name AS assignee_name`;
const ATTENDANCE_FROM = `whatsapp_attendances a
  JOIN whatsapp_conversations c ON c.municipality_id = a.municipality_id AND c.phone = a.phone
  LEFT JOIN users u ON u.id = a.assignee_id`;

// Every change to the attendances of a contact goes through this lock, so two messages can never open two attendances.
export async function lockConversation(client, municipalityId, phone, { allowReferences = false } = {}) {
  // Concurrent taps already hold foreign-key references to this row. Serialize changes
  // without waiting for those references when the conversation key cannot change.
  const sql = allowReferences
    ? "SELECT last_inbound_at, profile_name, notice_consent FROM whatsapp_conversations WHERE municipality_id = $1 AND phone = $2 FOR NO KEY UPDATE"
    : "SELECT last_inbound_at, profile_name, notice_consent FROM whatsapp_conversations WHERE municipality_id = $1 AND phone = $2 FOR UPDATE";
  const { rows } = await client.query(sql, [municipalityId, phone]);
  return rows[0] ?? null;
}

export async function findOpenAttendanceId(database, municipalityId, phone) {
  const { rows } = await database.query(
    "SELECT id FROM whatsapp_attendances WHERE municipality_id = $1 AND phone = $2 AND status <> $3",
    [municipalityId, phone, AttendanceStatus.CLOSED],
  );
  return rows[0]?.id ?? null;
}

export async function createAttendance(client, { municipalityId, phone, protocol, openedAt, sectorId = null, tags = [] }) {
  const { rows } = await client.query(
    `INSERT INTO whatsapp_attendances (municipality_id, phone, protocol, status, opened_at, last_message_at, sector_id, tags)
     VALUES ($1, $2, $3, $4, COALESCE($5, NOW()), COALESCE($5, NOW()), $6, $7::text[])
     RETURNING id`,
    [municipalityId, phone, protocol, AttendanceStatus.WAITING, openedAt, sectorId, tags],
  );
  return rows[0].id;
}

// A message joined the attendance: it moves up the queue, and a received one counts as unread.
export async function registerAttendanceMessage(database, { municipalityId, attendanceId, occurredAt, unread }) {
  await database.query(
    `UPDATE whatsapp_attendances
        SET last_message_at = GREATEST(last_message_at, COALESCE($2, NOW())), unread_count = unread_count + $3,
            status = CASE WHEN $3 > 0 AND status = $5 THEN $6 ELSE status END,
            wait_cycle = CASE WHEN $3 > 0 THEN NULL ELSE wait_cycle END,
            next_wait_check = CASE WHEN $3 > 0 THEN NULL ELSE next_wait_check END
      WHERE id = $1 AND municipality_id = $4`,
    [attendanceId, occurredAt, unread ? 1 : 0, municipalityId, AttendanceStatus.AWAITING, AttendanceStatus.IN_PROGRESS],
  );
}

export async function findAttendance(database, { municipalityId, id, forUpdate = false }) {
  const { rows } = await database.query(
    forUpdate
      ? "SELECT * FROM whatsapp_attendances WHERE id = $1 AND municipality_id = $2 FOR UPDATE"
      : `SELECT ${ATTENDANCE_COLUMNS} FROM ${ATTENDANCE_FROM} WHERE a.id = $1 AND a.municipality_id = $2`,
    [id, municipalityId],
  );
  return rows[0] ?? null;
}

// The changes of an action, applied in the transaction that holds the attendance's lock.
export async function updateAttendance(client, { id, municipalityId, status, sectorId, assigneeId, unreadCount, closedAt }) {
  await client.query(
    `UPDATE whatsapp_attendances
        SET status = $3, sector_id = $4, assignee_id = $5, unread_count = $6, closed_at = $7, wait_cycle = NULL, next_wait_check = NULL, updated_at = NOW()
      WHERE id = $1 AND municipality_id = $2`,
    [id, municipalityId, status, sectorId, assigneeId, unreadCount, closedAt],
  );
}

export async function updateAttendanceTags(client, { id, municipalityId, tags }) {
  await client.query(
    "UPDATE whatsapp_attendances SET tags = $3::text[], updated_at = NOW() WHERE id = $1 AND municipality_id = $2",
    [id, municipalityId, tags],
  );
}

export async function clearAttendanceUnread(database, { id, municipalityId }) {
  await database.query("UPDATE whatsapp_attendances SET unread_count = 0 WHERE id = $1 AND municipality_id = $2", [id, municipalityId]);
}

// Who may see an attendance, as SQL over the alias `a`. Values are appended to `values`; the clause is joined to a WHERE.
function visibilityClause(scope, values) {
  const parts = [];
  if (scope.sectorIds) {
    values.push(scope.sectorIds);
    parts.push(`(a.sector_id IS NULL OR a.sector_id = ANY($${values.length}::text[]))`);
  }
  if (!scope.viewOthers) {
    values.push(scope.userId);
    parts.push(`(a.assignee_id IS NULL OR a.assignee_id = $${values.length}::uuid)`);
  }
  return parts.length ? `AND ${parts.join(" AND ")}` : "";
}

// The search by name, phone or protocol. The protocol of a request linked through WhatsApp counts only for who may see requests.
function searchClause(search, values) {
  if (!search.text) return "";
  values.push(`%${search.text.replace(/[\\%_]/g, (character) => `\\${character}`)}%`);
  const pattern = `$${values.length}`;
  const digits = search.text.replace(/\D/g, "");
  const parts = [`c.profile_name ILIKE ${pattern}`, `a.protocol ILIKE ${pattern}`];
  if (digits.length >= 4) {
    values.push(`%${digits}%`);
    parts.push(`a.phone LIKE $${values.length}`);
  }
  if (search.requests) {
    parts.push(`EXISTS (SELECT 1 FROM whatsapp_messages rm JOIN requests r ON r.id = rm.request_id AND r.municipality_id = rm.municipality_id
      WHERE rm.municipality_id = a.municipality_id AND rm.phone = a.phone AND r.protocol ILIKE ${pattern})`);
  }
  return `AND (${parts.join(" OR ")})`;
}

function filterClause(filters, values) {
  const parts = [];
  if (filters.statuses.length) {
    values.push(filters.statuses);
    parts.push(`a.status = ANY($${values.length}::text[])`);
  }
  const people = [];
  if (filters.mine) {
    values.push(filters.userId);
    people.push(`a.assignee_id = $${values.length}::uuid`);
  }
  if (filters.unassigned) people.push("a.assignee_id IS NULL");
  if (filters.assigneeIds.length) {
    values.push(filters.assigneeIds);
    people.push(`a.assignee_id = ANY($${values.length}::uuid[])`);
  }
  if (people.length) parts.push(`(${people.join(" OR ")})`);
  if (filters.unread) parts.push("a.unread_count > 0");
  if (filters.tags.length) {
    values.push(filters.tags);
    parts.push(`a.tags && $${values.length}::text[]`);
  }
  return parts.length ? `AND ${parts.join(" AND ")}` : "";
}

// One page of the queue, newest message first. The preview is the last message of the attendance itself.
export async function listAttendances(database, { municipalityId, scope, search, filters, cursor, limit }) {
  const values = [municipalityId];
  const where = [visibilityClause(scope, values), searchClause(search, values), filterClause(filters, values)];
  if (cursor) {
    values.push(cursor.lastMessageAt, cursor.id);
    where.push(`AND (a.last_message_at, a.id) < ($${values.length - 1}::timestamptz, $${values.length}::uuid)`);
  }
  values.push(limit);
  const { rows } = await database.query(
    `SELECT ${ATTENDANCE_COLUMNS}, last.text_body AS preview_text, last.message_type AS preview_type, last.direction AS preview_direction,
            last.origin AS preview_origin
       FROM ${ATTENDANCE_FROM}
       LEFT JOIN LATERAL (
         SELECT m.text_body, m.message_type, m.direction, m.origin FROM whatsapp_messages m
          WHERE m.attendance_id = a.id ORDER BY m.occurred_at DESC, m.id DESC LIMIT 1
       ) last ON TRUE
      WHERE a.municipality_id = $1 ${where.join(" ")}
      ORDER BY a.last_message_at DESC, a.id DESC
      LIMIT $${values.length}`,
    values,
  );
  return rows;
}

// How many visible attendances match the search, by situation, person, unread and tags: the filters count from these groups.
export async function countAttendanceGroups(database, { municipalityId, scope, search }) {
  const values = [municipalityId];
  const where = [visibilityClause(scope, values), searchClause(search, values)];
  const { rows } = await database.query(
    `SELECT a.status, a.assignee_id, a.unread_count > 0 AS unread, a.tags, COUNT(*)::int AS total
       FROM ${ATTENDANCE_FROM}
      WHERE a.municipality_id = $1 ${where.join(" ")}
      GROUP BY a.status, a.assignee_id, a.unread_count > 0, a.tags`,
    values,
  );
  return rows;
}

// Whether the person sees at least one attendance of the contact: the condition to read its history and files.
export async function hasVisibleAttendance(database, { municipalityId, phone, scope }) {
  const values = [municipalityId, phone];
  const { rows } = await database.query(
    `SELECT 1 FROM whatsapp_attendances a WHERE a.municipality_id = $1 AND a.phone = $2 ${visibilityClause(scope, values)} LIMIT 1`,
    values,
  );
  return rows.length > 0;
}

export async function isAttendanceVisible(database, { municipalityId, id, scope }) {
  const values = [municipalityId, id];
  const { rows } = await database.query(
    `SELECT 1 FROM whatsapp_attendances a WHERE a.municipality_id = $1 AND a.id = $2 ${visibilityClause(scope, values)}`,
    values,
  );
  return rows.length > 0;
}

// The requests linked through WhatsApp to the contact (the Flow keeps the link), never by a coincidence of phone numbers.
export async function listLinkedRequests(database, { municipalityId, phone }) {
  const { rows } = await database.query(
    `SELECT DISTINCT ON (r.id) r.id, r.protocol, r.status, r.request_type, r.animals, r.animal_name, r.species, r.created_at
       FROM whatsapp_messages m
       JOIN requests r ON r.id = m.request_id AND r.municipality_id = m.municipality_id
      WHERE m.municipality_id = $1 AND m.phone = $2 AND m.request_id IS NOT NULL
      ORDER BY r.id`,
    [municipalityId, phone],
  );
  return rows.sort((first, second) => new Date(second.created_at) - new Date(first.created_at));
}
