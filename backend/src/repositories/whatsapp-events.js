export async function enqueueWhatsappEvent(database, payload) {
  const { rows: [event] } = await database.query("INSERT INTO whatsapp_events (payload) VALUES ($1) RETURNING id", [payload]);
  return event.id;
}

export async function lockNextWhatsappEvent(client) {
  const { rows } = await client.query(
    `SELECT id, payload FROM whatsapp_events
      WHERE processed_at IS NULL AND next_attempt_at <= NOW()
      ORDER BY next_attempt_at, id LIMIT 1 FOR UPDATE SKIP LOCKED`,
  );
  return rows[0] ?? null;
}

export async function completeWhatsappEvent(client, eventId, { unassociatedChanges = [], error = null }) {
  await client.query(
    `UPDATE whatsapp_events SET processed_at = NOW(), unassociated_changes = $2::jsonb, error = $3 WHERE id = $1`,
    [eventId, JSON.stringify(unassociatedChanges), error],
  );
}

export async function retryWhatsappEvent(client, eventId, error) {
  await client.query(
    "UPDATE whatsapp_events SET next_attempt_at = NOW() + INTERVAL '30 seconds', error = $2 WHERE id = $1",
    [eventId, error],
  );
}

export async function findWhatsappMunicipality(client, phoneNumberId) {
  const { rows } = await client.query(
    `SELECT c.municipality_id, c.value->'start' AS start, m.active, m.slug, c.value->>'wabaId' AS waba_id
       FROM config c JOIN municipalities m ON m.id = c.municipality_id
      WHERE c.key = 'whatsapp' AND c.value->>'phoneNumberId' = $1
      LIMIT 2`,
    [phoneNumberId],
  );
  return rows.length === 1 ? rows[0] : null;
}

export async function isWhatsappNumberTaken(database, { municipalityId, phoneNumberId }) {
  const { rowCount } = await database.query(
    `SELECT 1 FROM config WHERE key = 'whatsapp' AND value->>'phoneNumberId' = $1
       AND municipality_id IS NOT NULL AND municipality_id IS DISTINCT FROM $2::uuid LIMIT 1`,
    [phoneNumberId, municipalityId],
  );
  return rowCount > 0;
}
