async function ensureConversation(client, municipalityId, phone) {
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

export async function saveInboundWhatsappMessage(client, {
  wamid, municipalityId, phone, type, profileName, occurredAt, content, text, mediaId, mimeType, filename, requestId,
}) {
  await ensureConversation(client, municipalityId, phone);
  const { rowCount } = await client.query(
    `INSERT INTO whatsapp_messages (
       wamid, municipality_id, phone, direction, message_type, profile_name,
       occurred_at, content, text_body, media_id, mime_type, filename, request_id
     ) VALUES ($1, $2, $3, 'inbound', $4, $5, $6, $7::jsonb, $8, $9, $10, $11, $12)
     ON CONFLICT (wamid) DO NOTHING`,
    [wamid, municipalityId, phone, type, profileName, occurredAt, JSON.stringify(content), text, mediaId, mimeType, filename, requestId],
  );
  if (rowCount && phone) {
    await client.query(
      `UPDATE whatsapp_conversations
          SET last_inbound_at = GREATEST(last_inbound_at, $3::timestamptz),
              profile_name = COALESCE($4, profile_name)
        WHERE municipality_id = $1 AND phone = $2
          AND (last_inbound_at IS NULL OR last_inbound_at <= $3)`,
      [municipalityId, phone, occurredAt, profileName],
    );
  }
}

export async function saveWhatsappStatus(client, { wamid, municipalityId, phone, status, occurredAt, content }, statusOrder) {
  const { rowCount } = await client.query(
    `INSERT INTO whatsapp_message_statuses (wamid, status, municipality_id, occurred_at, content)
     VALUES ($1, $2, $3, $4, $5::jsonb) ON CONFLICT (wamid, status) DO NOTHING`,
    [wamid, status, municipalityId, occurredAt, JSON.stringify(content)],
  );
  if (!rowCount) return;

  await ensureConversation(client, municipalityId, phone);
  await client.query(
    `INSERT INTO whatsapp_messages (wamid, municipality_id, phone, direction)
     VALUES ($1, $2, $3, 'outbound') ON CONFLICT (wamid) DO NOTHING`,
    [wamid, municipalityId, phone],
  );
  await client.query(
    `UPDATE whatsapp_messages
        SET status = $3, status_at = $4, phone = COALESCE(phone, $5)
      WHERE wamid = $1 AND municipality_id = $2 AND direction = 'outbound'
        AND COALESCE(array_position($6::text[], status), 0) < array_position($6::text[], $3)`,
    [wamid, municipalityId, status, occurredAt, phone, statusOrder],
  );
}
