import { pool } from "../db/index.js";

// The sessions of the WhatsApp Flow: one per Flow sent, found by the hash of its token. The token itself is never stored. Two
// requests that open the same session at once leave one row.
export async function insertFlowSession(database = pool, { tokenHash, municipalityId, phone, createdBy, expiresAt, simulated = false }) {
  await database.query(
    `INSERT INTO whatsapp_flow_sessions (token_hash, municipality_id, phone, created_by, expires_at, simulated)
     VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (token_hash) DO NOTHING`,
    [tokenHash, municipalityId, phone, createdBy || null, expiresAt, simulated],
  );
}

export async function deleteFlowSession(client, tokenHash) {
  await client.query("DELETE FROM whatsapp_flow_sessions WHERE token_hash = $1", [tokenHash]);
}

export async function deleteExpiredFlowSessions(database, now, municipalityId) {
  await database.query("DELETE FROM whatsapp_flow_sessions WHERE expires_at < $1 AND municipality_id = $2", [now, municipalityId]);
}

export async function deleteUnfinishedFlowSession(client, { tokenHash, municipalityId }) {
  await client.query(
    `DELETE FROM whatsapp_flow_sessions WHERE token_hash = $1 AND municipality_id = $2
       AND request_id IS NULL AND NOT (progress @> '{"completed":true}')`,
    [tokenHash, municipalityId],
  );
}

export async function hasActiveFlowSession(client, { municipalityId, phone, now }) {
  const { rowCount } = await client.query(
    `SELECT 1 FROM whatsapp_flow_sessions WHERE municipality_id = $1 AND phone = $2
       AND expires_at > $3 AND request_id IS NULL AND NOT (progress @> '{"completed":true}') LIMIT 1`,
    [municipalityId, phone, now],
  );
  return rowCount > 0;
}

// The session of a token, locked for the rest of the transaction so two taps of the same person never interleave.
export async function lockFlowSession(client, tokenHash) {
  const { rows } = await client.query(
    `SELECT token_hash, municipality_id, phone, progress, screen, request_id, protocol, expires_at, simulated
       FROM whatsapp_flow_sessions WHERE token_hash = $1 FOR UPDATE`,
    [tokenHash],
  );
  return rows[0] || null;
}

export async function saveFlowSession(client, { tokenHash, municipalityId, progress, screen, requestId, protocol }) {
  await client.query(
    `UPDATE whatsapp_flow_sessions
        SET progress = $3::jsonb, screen = $4, request_id = $5, protocol = $6, updated_at = NOW()
      WHERE token_hash = $1 AND municipality_id = $2`,
    [tokenHash, municipalityId, JSON.stringify(progress), screen || null, requestId || null, protocol || null],
  );
}
