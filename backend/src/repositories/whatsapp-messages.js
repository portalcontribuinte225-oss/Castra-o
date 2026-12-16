import { MessageDeliveryStatus, MessageOrigin, PASSIVE_MESSAGE_TYPES } from "../../../shared/whatsapp-attendance-contract.js";

// The order of Meta's statuses: a delayed or conflicting status never takes a message back.
export const WHATSAPP_STATUS_ORDER = Object.freeze([
  MessageDeliveryStatus.SENT, MessageDeliveryStatus.FAILED, MessageDeliveryStatus.DELIVERED, MessageDeliveryStatus.READ,
]);

const MESSAGE_FIELDS = Object.freeze([
  "id", "wamid", "phone", "direction", "origin", "message_type", "text_body", "media_id", "mime_type", "filename",
  "status", "error_code", "occurred_at", "attendance_id", "sender_user_id", "request_id",
]);
const messageColumns = (alias = "") => MESSAGE_FIELDS.map((field) => (alias ? `${alias}.${field}` : field)).join(", ");
// A message as the chat shows it: with the protocol of its attendance and the name of who sent it.
const MESSAGE_VIEW = `SELECT ${messageColumns("m")}, a.protocol AS attendance_protocol, u.name AS sender_name
       FROM whatsapp_messages m
       LEFT JOIN whatsapp_attendances a ON a.id = m.attendance_id
       LEFT JOIN users u ON u.id = m.sender_user_id`;

export async function ensureConversation(client, municipalityId, phone) {
  if (!phone) return;
  await client.query(
    `INSERT INTO whatsapp_conversations (municipality_id, phone) VALUES ($1, $2)
     ON CONFLICT (municipality_id, phone) DO NOTHING`,
    [municipalityId, phone],
  );
}

export async function findFlowRequest(client, { municipalityId, phone, tokenHash }) {
  const { rows: [table] } = await client.query("SELECT to_regclass('whatsapp_flow_sessions') AS relation");
  if (!table.relation) return null;
  // The Flow stores Brazilian mobile numbers without the country code.
  const localPhone = /^55\d{11}$/.test(phone) ? phone.slice(2) : phone;
  const { rows } = await client.query(
    `SELECT r.id FROM whatsapp_flow_sessions s
      JOIN requests r ON r.id = s.request_id AND r.municipality_id = s.municipality_id
      WHERE s.token_hash = $1 AND s.municipality_id = $2 AND s.phone = $3`,
    [tokenHash, municipalityId, localPhone],
  );
  return rows[0]?.id ?? null;
}

// Answers the id of the new message, or null when Meta delivered it before (a retry of the same webhook).
export async function saveInboundWhatsappMessage(client, {
  wamid, municipalityId, phone, type, profileName, occurredAt, content, text, mediaId, mimeType, filename, requestId,
}) {
  await ensureConversation(client, municipalityId, phone);
  const { rows } = await client.query(
    `INSERT INTO whatsapp_messages (
       wamid, municipality_id, phone, direction, origin, message_type, profile_name,
       occurred_at, content, text_body, media_id, mime_type, filename, request_id
     ) VALUES ($1, $2, $3, 'inbound', $13, $4, $5, COALESCE($6, NOW()), $7::jsonb, $8, $9, $10, $11, $12)
     ON CONFLICT (wamid) DO NOTHING
     RETURNING id`,
    [wamid, municipalityId, phone, type, profileName, occurredAt, JSON.stringify(content), text, mediaId, mimeType, filename, requestId, MessageOrigin.CITIZEN],
  );
  if (rows.length && phone && !PASSIVE_MESSAGE_TYPES.includes(type)) {
    await client.query(
      `UPDATE whatsapp_conversations
          SET last_inbound_at = GREATEST(last_inbound_at, $3::timestamptz),
              profile_name = COALESCE($4, profile_name)
        WHERE municipality_id = $1 AND phone = $2
          AND (last_inbound_at IS NULL OR last_inbound_at <= $3)`,
      [municipalityId, phone, occurredAt, profileName],
    );
  }
  return rows[0]?.id ?? null;
}

async function advanceStatus(client, { wamid, municipalityId, status, occurredAt, phone }) {
  await client.query(
    `UPDATE whatsapp_messages
        SET status = $3, status_at = $4, phone = COALESCE(phone, $5)
      WHERE wamid = $1 AND municipality_id = $2 AND direction = 'outbound'
        AND COALESCE(array_position($6::text[], status), 0) < array_position($6::text[], $3)`,
    [wamid, municipalityId, status, occurredAt, phone, WHATSAPP_STATUS_ORDER],
  );
}

// A status of a message the system did not keep (a code, for example) creates it with no text, as a message of the system.
export async function saveWhatsappStatus(client, { wamid, municipalityId, phone, status, occurredAt, content }) {
  const { rowCount } = await client.query(
    `INSERT INTO whatsapp_message_statuses (wamid, status, municipality_id, occurred_at, content)
     VALUES ($1, $2, $3, $4, $5::jsonb) ON CONFLICT (wamid, status) DO NOTHING`,
    [wamid, status, municipalityId, occurredAt, JSON.stringify(content)],
  );
  if (!rowCount) return;

  await ensureConversation(client, municipalityId, phone);
  await client.query(
    `INSERT INTO whatsapp_messages (wamid, municipality_id, phone, direction, origin, occurred_at)
     VALUES ($1, $2, $3, 'outbound', $4, COALESCE($5, NOW())) ON CONFLICT (wamid) DO NOTHING`,
    [wamid, municipalityId, phone, MessageOrigin.SYSTEM, occurredAt],
  );
  await advanceStatus(client, { wamid, municipalityId, status, occurredAt, phone });
}

export async function linkMessageToAttendance(client, { messageId, municipalityId, attendanceId }) {
  await client.query("UPDATE whatsapp_messages SET attendance_id = $3 WHERE id = $1 AND municipality_id = $2", [messageId, municipalityId, attendanceId]);
}

// A message the desk is about to send: it exists, pending, before Meta answers.
export async function insertPendingMessage(database, {
  municipalityId, phone, attendanceId, senderUserId, origin, type, text, mediaId = null, mimeType = null, filename = null,
}) {
  const { rows } = await database.query(
    `INSERT INTO whatsapp_messages (
       municipality_id, phone, direction, origin, message_type, text_body, media_id, mime_type, filename,
       attendance_id, sender_user_id, status, occurred_at
     ) VALUES ($1, $2, 'outbound', $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW())
     RETURNING id`,
    [municipalityId, phone, origin, type, text, mediaId, mimeType, filename, attendanceId, senderUserId, MessageDeliveryStatus.PENDING],
  );
  return rows[0].id;
}

// Meta accepted the message. A status that arrived first created a row of its own with the same Meta id: it is merged into this
// one, and every status already received is applied in order.
export async function markMessageSent(client, { id, municipalityId, wamid }) {
  if (wamid) {
    await client.query(
      "DELETE FROM whatsapp_messages WHERE wamid = $1 AND municipality_id = $2 AND id <> $3 AND origin = $4",
      [wamid, municipalityId, id, MessageOrigin.SYSTEM],
    );
  }
  await client.query(
    "UPDATE whatsapp_messages SET wamid = NULLIF($3, ''), status = $4, status_at = NOW(), error_code = NULL WHERE id = $1 AND municipality_id = $2",
    [id, municipalityId, wamid, MessageDeliveryStatus.SENT],
  );
  if (!wamid) return;
  const { rows } = await client.query(
    "SELECT status, occurred_at FROM whatsapp_message_statuses WHERE wamid = $1 AND municipality_id = $2",
    [wamid, municipalityId],
  );
  for (const row of rows) await advanceStatus(client, { wamid, municipalityId, status: row.status, occurredAt: row.occurred_at, phone: null });
}

export async function markMessageFailed(database, { id, municipalityId, code }) {
  await database.query(
    "UPDATE whatsapp_messages SET status = $3, status_at = NOW(), error_code = $4 WHERE id = $1 AND municipality_id = $2",
    [id, municipalityId, MessageDeliveryStatus.FAILED, code],
  );
}

// A failed text, or a failed file that reached Meta, tried again goes back to pending. Only one try at a time: a message already
// pending is not taken.
export async function claimFailedMessage(database, { id, municipalityId, attendanceId }) {
  const { rows } = await database.query(
    `UPDATE whatsapp_messages SET status = $4, error_code = NULL, status_at = NOW()
      WHERE id = $1 AND municipality_id = $2 AND attendance_id = $3 AND status = $5 AND wamid IS NULL AND origin = $6
        AND (message_type = 'text' OR media_id IS NOT NULL)
      RETURNING ${messageColumns()}`,
    [id, municipalityId, attendanceId, MessageDeliveryStatus.PENDING, MessageDeliveryStatus.FAILED, MessageOrigin.AGENT],
  );
  return rows[0] ?? null;
}

// A notice sent outside the desk: kept with its text, merged with a status that may have arrived first. The conversation exists.
export async function recordSentNotice(client, { municipalityId, phone, wamid, text, attendanceId }) {
  await client.query(
    `INSERT INTO whatsapp_messages (wamid, municipality_id, phone, direction, origin, message_type, text_body, attendance_id, status, occurred_at)
     VALUES ($1, $2, $3, 'outbound', $4, 'template', $5, $6, $7, NOW())
     ON CONFLICT (wamid) DO UPDATE
        SET origin = EXCLUDED.origin, message_type = EXCLUDED.message_type, text_body = EXCLUDED.text_body,
            attendance_id = COALESCE(whatsapp_messages.attendance_id, EXCLUDED.attendance_id),
            status = COALESCE(whatsapp_messages.status, EXCLUDED.status)`,
    [wamid, municipalityId, phone, MessageOrigin.NOTIFICATION, text, attendanceId, MessageDeliveryStatus.SENT],
  );
}

export async function findMessage(database, { id, municipalityId }) {
  const { rows } = await database.query(`${MESSAGE_VIEW} WHERE m.id = $1 AND m.municipality_id = $2`, [id, municipalityId]);
  return rows[0] ?? null;
}

export async function setMessageMedia(database, { id, municipalityId, mediaId }) {
  await database.query("UPDATE whatsapp_messages SET media_id = $3 WHERE id = $1 AND municipality_id = $2", [id, municipalityId, mediaId]);
}

// The last message received in an attendance, to tell Meta it was read.
export async function findLastInboundWamid(database, { attendanceId, municipalityId }) {
  const { rows } = await database.query(
    `SELECT wamid FROM whatsapp_messages
      WHERE attendance_id = $1 AND municipality_id = $2 AND direction = 'inbound' AND wamid IS NOT NULL
      ORDER BY occurred_at DESC, id DESC LIMIT 1`,
    [attendanceId, municipalityId],
  );
  return rows[0]?.wamid ?? null;
}

// The history of a contact across all its attendances, newest first, one page at a time. `before` is the position (time and id)
// of the oldest message already shown.
export async function listContactMessages(database, { municipalityId, phone, before = null, limit }) {
  const values = [municipalityId, phone, limit];
  if (before) values.push(before.occurredAt, before.id);
  const position = before ? "AND (m.occurred_at, m.id) < ($4::timestamptz, $5::uuid)" : "";
  const { rows } = await database.query(
    `${MESSAGE_VIEW}
      WHERE m.municipality_id = $1 AND m.phone = $2 ${position}
      ORDER BY m.occurred_at DESC, m.id DESC
      LIMIT $3`,
    values,
  );
  return rows;
}
