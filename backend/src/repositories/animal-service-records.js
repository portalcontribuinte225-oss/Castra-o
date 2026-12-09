import { AnimalRecordType } from "../../../shared/animal-history-contract.js";

export async function fetchAnimalById(client, id, municipalityId) {
  const { rows } = await client.query(
    "SELECT a.* FROM animals a WHERE a.id = $1 AND EXISTS (SELECT 1 FROM animal_records ar WHERE ar.animal_id = a.id AND ar.municipality_id = $2)",
    [id, municipalityId],
  );
  return rows[0] || null;
}

export async function fetchAnimalByMicrochip(client, microchip, municipalityId) {
  const { rows } = await client.query(
    "SELECT a.* FROM animals a WHERE a.microchip = $1 AND EXISTS (SELECT 1 FROM animal_records ar WHERE ar.animal_id = a.id AND ar.municipality_id = $2)",
    [microchip, municipalityId],
  );
  return rows[0] || null;
}

export async function isUserAuthorizedForAnimal(client, { userId, animalId, municipalityId, internal }) {
  if (internal) {
    const { rows: recordRows } = await client.query(
      "SELECT 1 FROM animal_records WHERE animal_id = $1 AND municipality_id = $2 LIMIT 1",
      [animalId, municipalityId],
    );
    return recordRows.length > 0;
  }

  const { rows } = await client.query(
    `SELECT 1
     FROM animal_tutors at
     JOIN users u ON u.id = at.user_id
     WHERE at.animal_id = $1
       AND at.active = TRUE
       AND at.user_id = $2 AND u.municipality_id = $3
     LIMIT 1`,
    [animalId, userId, municipalityId],
  );
  return Boolean(rows[0]);
}

export async function fetchActiveTutor(client, { animalId, municipalityId, userId, internal }) {
  const owner = internal ? { sql: "", values: [] } : { sql: " AND at.user_id = $3", values: [userId] };
  const { rows } = await client.query(
    `SELECT at.* FROM animal_tutors at
     WHERE at.animal_id=$1 AND at.municipality_id=$2 AND at.active=TRUE${owner.sql}
     ORDER BY at.started_at DESC NULLS LAST,at.created_at DESC NULLS LAST,at.id DESC LIMIT 1`,
    [animalId, municipalityId, ...owner.values],
  );
  return rows[0] || null;
}

function requestOwnerScope({ internal, userId }, parameter) {
  if (internal) return { sql: "", values: [] };
  return { sql: ` AND r.tutor_id = $${parameter}`, values: [userId] };
}

export async function queryAnimalServiceHistory(client, animal, scope) {
  const recordOwner = requestOwnerScope(scope, 3);
  const { rows: records } = await client.query(
    `SELECT id, request_id, record_type, title, notes, data, occurred_at, created_at
     FROM animal_records ar
     WHERE animal_id = $1 AND municipality_id = $2 AND record_type <> $${3 + recordOwner.values.length}
       ${recordOwner.sql ? `AND EXISTS (SELECT 1 FROM requests r WHERE r.id = ar.request_id${recordOwner.sql})` : ""}
     ORDER BY occurred_at DESC, created_at DESC`,
    [animal.id, scope.municipalityId, ...recordOwner.values, AnimalRecordType.CLINICAL_VISIT],
  );

  const requestOwner = requestOwnerScope(scope, 4);
  const { rows: requests } = await client.query(
    `SELECT id, protocol, request_type, status, notes, death_date, death_cause,
            tutor_name, tutor_email, cpf, phone, address, neighborhood, city, state, cep,
            animal_name, animal_microchip, species, animals, municipality, municipality_id,
            target_tutor_name, target_tutor_cpf, schedule_date, schedule_location_name,
            schedule_address, schedule_address_url, schedule_municipality,
            responsible_unit, veterinarian, workflow_data, history, documents,
            signed_at, created_at, updated_at
     FROM requests r
     WHERE (r.animal_id = $1
        OR regexp_replace(upper(COALESCE(r.animal_microchip, '')), '[^A-Z0-9]', '', 'g') = $2
        OR EXISTS (
          SELECT 1
          FROM jsonb_array_elements(COALESCE(r.animals, '[]'::jsonb)) elem
          WHERE regexp_replace(upper(COALESCE(elem->>'microchip', '')), '[^A-Z0-9]', '', 'g') = $2
        )) AND r.municipality_id = $3${requestOwner.sql}
     ORDER BY created_at DESC`,
    [animal.id, animal.microchip, scope.municipalityId, ...requestOwner.values],
  );
  return { records, requests };
}
