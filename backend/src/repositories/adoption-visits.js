import { ACTIVE_ADOPTION_VISITS, AdoptionVisitStatus } from "../../../shared/adoption-contract.js";
import { DeliveryStatus } from "../../../shared/notification-contract.js";
import { scheduleDate } from "../../../shared/schedule-contract.js";

const visitColumns = `v.id, v.adoption_id AS "adoptionId", v.municipality_id AS "municipalityId",
  v.interest_id AS "interestId", v.occurrence_key AS "occurrenceKey", v.rule_id AS "ruleId",
  v.visit_date::text AS date, v.visit_time AS time, v.visit_at AS "visitAt",
  v.location_name AS "locationName", v.location_address AS "locationAddress",
  v.status, v.confirmed_at AS "confirmedAt", v.invitation_status AS "invitationStatus",
  v.invitation_error AS "invitationError"`;

export async function findAdoptionVisit(client, { municipalityId, adoptionId, visitId }) {
  const { rows } = await client.query(`SELECT ${visitColumns} FROM adoption_visits v
    WHERE v.municipality_id=$1 AND v.adoption_id=$2 AND ($3::uuid IS NULL OR v.id=$3)
    ORDER BY v.created_at DESC, v.id DESC LIMIT 1`, [municipalityId, adoptionId, visitId ?? null]);
  return rows[0] ?? null;
}

export async function listAdoptionVisits(client, { municipalityId, from, to }) {
  const { rows } = await client.query(`SELECT ${visitColumns}, a.animal_name AS "animalName"
    FROM adoption_visits v JOIN adoptions a ON a.id=v.adoption_id AND a.municipality_id=v.municipality_id
    WHERE ($1::uuid IS NULL OR v.municipality_id=$1) AND v.visit_date BETWEEN $2 AND $3 AND v.status<>$4
    ORDER BY v.visit_at, v.id`, [municipalityId, from, to, AdoptionVisitStatus.CANCELLED]);
  return rows;
}

export async function insertAdoptionVisit(client, { id, municipalityId, adoptionId, interestId, day, time, locationAddress, userId }) {
  await client.query(`INSERT INTO adoption_visits (
      id, municipality_id, adoption_id, interest_id, occurrence_key, rule_id, visit_date, visit_time,
      visit_at, location_name, location_address, status, created_by, created_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7::date,$8::text,($7::date + $8::text::time) AT TIME ZONE 'America/Sao_Paulo',$9,$10,$11,$12,clock_timestamp())`,
  [id, municipalityId, adoptionId, interestId, day.occurrenceKey, day.scheduleRuleId || "", scheduleDate(day.date),
    time, day.locationName, locationAddress, AdoptionVisitStatus.PENDING, userId]);
  return findAdoptionVisit(client, { municipalityId, adoptionId, visitId: id });
}

export async function closeAdoptionVisit(client, { municipalityId, adoptionId, status }) {
  await client.query(`UPDATE adoption_visits SET status=$3, invitation_hash=NULL
    WHERE municipality_id=$1 AND adoption_id=$2 AND status=ANY($4::text[])`,
  [municipalityId, adoptionId, status, ACTIVE_ADOPTION_VISITS]);
}

export async function claimAdoptionInvitation(client, { municipalityId, adoptionId, visitId, hash }) {
  const { rows } = await client.query(`UPDATE adoption_visits v
    SET invitation_hash=$4, invitation_attempted_at=NOW(), invitation_status=NULL, invitation_error=NULL, invitation_message_id=NULL
    FROM adoptions a
    WHERE v.municipality_id=$1 AND v.adoption_id=$2 AND v.id=$3 AND v.status=$5 AND v.visit_at>NOW()
      AND a.id=v.adoption_id AND a.municipality_id=v.municipality_id AND a.selected_interest_id=v.interest_id
      AND (v.invitation_status IS NOT NULL OR v.invitation_attempted_at IS NULL
        OR v.invitation_attempted_at < NOW() - INTERVAL '1 minute')
    RETURNING ${visitColumns}, a.animal_name AS "animalName",
      (SELECT item->>'phone' FROM jsonb_array_elements(a.interests) item WHERE item->>'id'=v.interest_id::text LIMIT 1) AS phone`,
  [municipalityId, adoptionId, visitId, hash, AdoptionVisitStatus.PENDING]);
  return rows[0] ?? null;
}

export async function saveAdoptionInvitationResult(client, { municipalityId, visitId, hash, sent, error, messageId }) {
  await client.query(`UPDATE adoption_visits SET invitation_status=$4, invitation_error=$5, invitation_message_id=$6
    WHERE municipality_id=$1 AND id=$2 AND invitation_hash=$3`,
  [municipalityId, visitId, hash, sent ? DeliveryStatus.SENT : DeliveryStatus.FAILED, error || null, messageId || null]);
}

const publicVisitColumns = `v.status, v.visit_date::text AS date, v.visit_time AS time,
  v.location_name AS "locationName", v.location_address AS "locationAddress", a.animal_name AS "animalName"`;

export async function readAdoptionInvitation(client, hash, confirm) {
  const values = [hash, ACTIVE_ADOPTION_VISITS];
  const scope = `v.invitation_hash=$1 AND v.status=ANY($2::text[]) AND v.visit_at>NOW()
    AND a.id=v.adoption_id AND a.municipality_id=v.municipality_id AND a.selected_interest_id=v.interest_id`;
  const { rows } = confirm
    ? await client.query(`UPDATE adoption_visits v SET status=$3, confirmed_at=COALESCE(v.confirmed_at,NOW())
        FROM adoptions a WHERE ${scope} RETURNING ${publicVisitColumns}`, [...values, AdoptionVisitStatus.CONFIRMED])
    : await client.query(`SELECT ${publicVisitColumns} FROM adoption_visits v JOIN adoptions a ON a.id=v.adoption_id
        WHERE ${scope}`, values);
  return rows[0] ?? null;
}

export async function loadFutureRuleVisits(client, { municipalityId, ruleId }) {
  const { rows } = await client.query(`SELECT ${visitColumns} FROM adoption_visits v
    WHERE v.municipality_id=$1 AND ($2::text IS NULL OR v.rule_id=$2) AND v.visit_at>NOW() AND v.status=ANY($3::text[])`,
  [municipalityId, ruleId ?? null, ACTIVE_ADOPTION_VISITS]);
  return rows;
}
