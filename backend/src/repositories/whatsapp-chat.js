// Called under the same conversation lock as START. The raw WhatsApp sender and
// recipient also have to match, even if two contacts normalize to one local phone.
export async function currentChat(client, { municipalityId, phone, phoneNumberId, now, localPhone }, load = false) {
  const { rows } = await client.query(
    `SELECT token_hash, phone, CASE WHEN $5::boolean THEN progress END AS progress
       FROM whatsapp_flow_sessions
      WHERE municipality_id = $1 AND phone = $6 AND progress->'chat'->>'from' = $2 AND progress->'chat'->>'to' = $3
        AND request_id IS NULL AND expires_at > $4
      ORDER BY expires_at DESC LIMIT 1 FOR UPDATE`,
    [municipalityId, phone, phoneNumberId, now, load, localPhone],
  );
  return rows[0];
}

// A replacement calendar link invalidates the previous token without losing the conversation.
export async function rotateChatToken(client, session, nextHash) {
  const result = await client.query(
    `UPDATE whatsapp_flow_sessions SET token_hash = $3
      WHERE municipality_id = $1 AND token_hash = $2 AND request_id IS NULL`,
    [session.municipalityId, session.tokenHash, nextHash],
  );
  if (result.rowCount !== 1) throw new Error("Calendar session unavailable");
  session.tokenHash = nextHash;
}

export async function chatAnswer(client, job) {
  const { rows } = await client.query(
    `SELECT content FROM whatsapp_messages WHERE municipality_id = $1 AND phone = $2 AND id = $3 AND direction = 'inbound'`,
    [job.municipality_id, job.phone, job.source_message_id],
  );
  return rows[0]?.content;
}
