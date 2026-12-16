import { MessageDeliveryStatus, SERVICE_WINDOW_HOURS } from "../../../shared/whatsapp-attendance-contract.js";
import { AttendanceMenuFixedOption } from "../../../shared/attendance-settings-contract.js";
import { START_MENU_REPLY, WhatsappStartReplyState as State } from "../../../shared/whatsapp-start-contract.js";

// A reply in these states went out, or may still go out.
const LIVE_STATES = [State.PENDING, State.SENDING, State.SENT, State.UNCERTAIN];
const IN_FLIGHT = [State.PENDING, State.SENDING];
const REPLY_COLUMNS = "id, municipality_id, phone, phone_number_id, source_message_id, kind, consumed_at, created_at";

export async function enqueueStartReply(client, { municipalityId, phone, phoneNumberId, messageId, kind }) {
  await client.query(
    `INSERT INTO whatsapp_start_replies (municipality_id, phone, phone_number_id, source_message_id, kind, state)
     VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (municipality_id, source_message_id) DO NOTHING`,
    [municipalityId, phone, phoneNumberId, messageId, kind, State.PENDING],
  );
}

export async function findCurrentStartMenu(client, { municipalityId, phone, phoneNumberId, now }) {
  const { rows } = await client.query(
    `SELECT r.id, r.state, m.wamid FROM whatsapp_start_replies r
       LEFT JOIN whatsapp_messages m ON m.id = r.outbound_message_id AND m.municipality_id = r.municipality_id
      WHERE r.municipality_id = $1 AND r.phone = $2 AND r.phone_number_id = $3
        AND r.kind = $4 AND r.state = ANY($5::text[]) AND r.consumed_at IS NULL
        AND r.created_at > $6::timestamptz - make_interval(hours => $7::integer)
        AND m.status IS DISTINCT FROM $8
      ORDER BY r.id DESC LIMIT 1`,
    [municipalityId, phone, phoneNumberId, START_MENU_REPLY, LIVE_STATES, now, SERVICE_WINDOW_HOURS, MessageDeliveryStatus.FAILED],
  );
  return rows[0] ?? null;
}

export async function consumeStartMenus(client, { municipalityId, phone }) {
  await client.query(
    `UPDATE whatsapp_start_replies SET consumed_at = clock_timestamp()
      WHERE municipality_id = $1 AND phone = $2 AND kind = $3 AND consumed_at IS NULL`,
    [municipalityId, phone, START_MENU_REPLY],
  );
}

export async function hasRecentStartReply(client, { municipalityId, phone, kind, since }) {
  const { rowCount } = await client.query(
    `SELECT 1 FROM whatsapp_start_replies WHERE municipality_id = $1 AND phone = $2 AND kind = $3
       AND state = ANY($4::text[]) AND created_at > $5 LIMIT 1`,
    [municipalityId, phone, kind, LIVE_STATES, since],
  );
  return rowCount > 0;
}

export async function hasPendingProcedureReply(client, { municipalityId, phone, phoneNumberId }, { includeSending = true } = {}) {
  const { rowCount } = await client.query(
    `SELECT 1 FROM whatsapp_start_replies WHERE municipality_id = $1 AND phone = $2 AND phone_number_id = $3
       AND kind = $4 AND state = ANY($5::text[]) LIMIT 1`,
    [municipalityId, phone, phoneNumberId, AttendanceMenuFixedOption.PROCEDURES, includeSending ? IN_FLIGHT : [State.PENDING]],
  );
  return rowCount > 0;
}

export async function findNextStartReply(database) {
  const { rows } = await database.query(
    "SELECT id, municipality_id, phone FROM whatsapp_start_replies WHERE state = $1 ORDER BY id LIMIT 1", [State.PENDING],
  );
  return rows[0] ?? null;
}

export async function lockPendingStartReply(client, { id, municipality_id: municipalityId }) {
  const { rows } = await client.query(
    `SELECT ${REPLY_COLUMNS} FROM whatsapp_start_replies WHERE id = $1 AND municipality_id = $2 AND state = $3 FOR UPDATE`,
    [id, municipalityId, State.PENDING],
  );
  return rows[0] ?? null;
}

// The caller decides what an inactive municipality may still send.
export async function getStartSender(client, municipalityId) {
  const { rows } = await client.query(
    `SELECT c.value, m.name, m.active, m.slug FROM config c JOIN municipalities m ON m.id = c.municipality_id
      WHERE c.key = 'whatsapp' AND c.municipality_id = $1`, [municipalityId],
  );
  return rows[0] ?? null;
}

export async function startReplyDispatch(client, reply, outboundMessageId) {
  await client.query(
    `UPDATE whatsapp_start_replies SET state = $3, outbound_message_id = $4, updated_at = clock_timestamp()
      WHERE id = $1 AND municipality_id = $2`,
    [reply.id, reply.municipality_id, State.SENDING, outboundMessageId],
  );
}

export async function recordStartReplyResult(client, reply, { state, reason = null }) {
  await client.query(
    `UPDATE whatsapp_start_replies SET state = $3, reason = $4, updated_at = clock_timestamp()
      WHERE id = $1 AND municipality_id = $2`, [reply.id, reply.municipality_id, state, reason],
  );
}

// Once the send was reserved, a crash may have happened after Meta accepted it. Recover as uncertain without resending.
export async function markInterruptedStartReplies(database, cutoff) {
  const { rowCount } = await database.query(
    `UPDATE whatsapp_start_replies SET state = $1, reason = 'interrupted_send', updated_at = clock_timestamp()
      WHERE state = $2 AND updated_at < $3`, [State.UNCERTAIN, State.SENDING, cutoff],
  );
  return rowCount;
}
