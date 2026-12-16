import { ensureConversation } from "./whatsapp-messages.js";
import { ATTENDANCE_SETTINGS_CONFIG_KEY } from "../../../shared/attendance-settings-contract.js";

export async function protectionAccount(database, slug, wabaId) {
  const { rows } = await database.query(
    `SELECT m.id, c.value->>'phoneNumberId' AS phone_id, settings.value->'whatsappProtection' AS protection
       FROM municipalities m JOIN config c ON c.municipality_id = m.id AND c.key = 'whatsapp'
       LEFT JOIN config settings ON settings.municipality_id = m.id AND settings.key = $3
      WHERE m.slug = $1 AND c.value->>'wabaId' = $2`,
    [slug, String(wabaId), ATTENDANCE_SETTINGS_CONFIG_KEY],
  );
  return rows[0];
}

// One lock for both Brazilian mobile formats, across workers and application instances.
export async function lockPreference(client, municipalityId, phones) {
  await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", ["wa-notices:" + municipalityId + ":" + phones[0]]);
}

export async function lastPreference(client, municipalityId, phones) {
  const { rows } = await client.query(
    `SELECT notice_consent, consent_at FROM whatsapp_conversations
      WHERE municipality_id = $1 AND phone = ANY($2::text[]) AND notice_consent IS NOT NULL
      ORDER BY consent_at DESC NULLS LAST, notice_consent ASC LIMIT 1`, [municipalityId, phones],
  );
  return rows[0];
}

export async function savePreference(client, municipalityId, phones, at, allowed) {
  await client.query(
    `UPDATE whatsapp_conversations SET notice_consent = $3, consent_at = $4
       WHERE municipality_id = $1 AND phone = ANY($2::text[])`, [municipalityId, phones, allowed, at],
  );
}

// The queue already scopes and indexes notices by tenant, contact, kind and time.
// A reservation is born claimed. The attendance worker can never send it.
const GUARD_KIND = "fundai_reservation";
export async function recentReservations(client, municipalityId, phones, digest) {
  const { rows } = await client.query(
    `SELECT bool_or(split_part(occurrence, ':', 1) = $4) AS duplicate,
            count(*) FILTER (WHERE created_at > clock_timestamp() - INTERVAL '1 minute')::integer AS recent
       FROM whatsapp_attendance_notices
      WHERE municipality_id = $1 AND phone = ANY($2::text[]) AND kind = $3
        AND created_at > clock_timestamp() - INTERVAL '10 minutes'`, [municipalityId, phones, GUARD_KIND, digest],
  );
  return rows[0];
}

export async function reserveNotice(client, municipalityId, phone, occurrence) {
  await ensureConversation(client, municipalityId, phone);
  await client.query(
    `INSERT INTO whatsapp_attendance_notices (municipality_id, phone, kind, occurrence, claimed_at)
     VALUES ($1, $2, $3, $4, clock_timestamp())`, [municipalityId, phone, GUARD_KIND, occurrence],
  );
}
