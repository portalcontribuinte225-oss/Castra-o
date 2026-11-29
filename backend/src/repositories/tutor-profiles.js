import { pool } from "../db/index.js";
import { ContactKind } from "../../../shared/auth-contract.js";
import { RequestKind } from "../../../shared/request-contract.js";
import { TUTOR_ADDRESS_FIELDS, tutorAddressOf } from "../../../shared/tutor-address.js";

export async function getTutorProfile(userId, municipalityId, database = pool) {
  const { rows } = await database.query(`SELECT p.*, u.name FROM tutor_profiles p JOIN users u ON u.id = p.user_id
    WHERE p.user_id = $1 AND p.municipality_id = $2 AND u.municipality_id = $2 AND u.role = 'tutor'`, [userId, municipalityId]);
  return rows[0] || null;
}

export async function tutorProfileAddress(database, profile) {
  // NULL marks a profile without a saved address. Empty strings are an explicit edit.
  if (TUTOR_ADDRESS_FIELDS.some((field) => profile[field] != null)) return tutorAddressOf(profile);
  const { rows } = await database.query(`SELECT address,neighborhood,city,state,cep,workflow_data FROM requests
    WHERE tutor_id=$1 AND municipality_id=$2 AND request_type IS DISTINCT FROM $3
    ORDER BY created_at DESC LIMIT 1`, [profile.user_id, profile.municipality_id, RequestKind.COMPLAINT]);
  return tutorAddressOf(rows[0]);
}

export async function publicTutorProfile(profile, database = pool) {
  return {
    id: profile.user_id, name: profile.name, cpf: profile.cpf, email: profile.email || "", phone: profile.phone || "",
    emailVerifiedAt: profile.email_verified_at || null, phoneVerifiedAt: profile.phone_verified_at || null,
    emailVerified: Boolean(profile.email_verified_at), phoneVerified: Boolean(profile.phone_verified_at),
    municipalityId: profile.municipality_id, version: profile.version,
    ...await tutorProfileAddress(database, profile),
  };
}

export async function updateTutorDetails(database, { userId, municipalityId, version, input, fields }) {
  const { rows } = await database.query(`UPDATE tutor_profiles SET address = $3, neighborhood = $4, city = $5, state = $6,
      cep = $7, email = $9, phone = $10,
      email_verified_at = CASE WHEN email IS DISTINCT FROM $9::text THEN NULL ELSE email_verified_at END,
      phone_verified_at = CASE WHEN phone IS DISTINCT FROM $10::text THEN NULL ELSE phone_verified_at END,
      version = version + 1, updated_at = NOW()
    WHERE user_id = $1 AND municipality_id = $2 AND version = $8 RETURNING *`,
  [userId, municipalityId, input.address, input.neighborhood, input.city, input.state, input.cep, version, input.email || null, input.phone || null]);
  if (!rows[0]) return null;
  if (fields.includes("name")) {
    await database.query("UPDATE users SET name = $2, updated_at = NOW() WHERE id = $1 AND municipality_id = $3",
      [userId, input.name, municipalityId]);
  }
  for (const column of Object.values(ContactKind)) {
    if (fields.includes(column)) await updateFollowUpContact(database, { userId, municipalityId, column, value: input[column] });
  }
  return { ...rows[0], name: input.name };
}

async function updateFollowUpContact(database, { userId, municipalityId, column, value }) {
  await database.query(`UPDATE requests SET workflow_data = jsonb_set(workflow_data, '{followUp,${column}}', to_jsonb($3::text), true), updated_at = NOW()
    WHERE tutor_id = $1 AND municipality_id = $2 AND status IN ('NOVA', 'AGENDADA')
      AND workflow_data->'followUp'->>'enabled' = 'true'
      AND request_type IS DISTINCT FROM $4`, [userId, municipalityId, value, RequestKind.COMPLAINT]);
}

export async function saveVerifiedContact(database, { userId, municipalityId, kind, value }) {
  const email = kind === ContactKind.EMAIL;
  const column = email ? "email" : "phone";
  const verified = email ? "email_verified_at" : "phone_verified_at";
  await database.query(`UPDATE tutor_profiles SET ${column} = $3, ${verified} = NOW(), version = version + 1, updated_at = NOW()
    WHERE user_id = $1 AND municipality_id = $2`, [userId, municipalityId, value]);
  await updateFollowUpContact(database, { userId, municipalityId, column, value });
  await database.query("UPDATE auth_challenges SET consumed_at = NOW() WHERE user_id = $1 AND consumed_at IS NULL", [userId]);
}
