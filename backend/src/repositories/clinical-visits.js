import { AnimalRecordType } from "../../../shared/animal-history-contract.js";

export async function insertClinicalVisit(client, { id, animalId, municipalityId, userId, visit, requestId = null }) {
  const result = await client.query(`INSERT INTO animal_records
    (id,animal_id,municipality_id,record_type,title,data,created_by,request_id)
    VALUES ($1,$2,$3,$4,'Atendimento clínico',$5::jsonb,$6,$7)
    ON CONFLICT (id) DO NOTHING RETURNING id`,
  [id, animalId, municipalityId, AnimalRecordType.CLINICAL_VISIT, JSON.stringify(visit), userId, requestId]);
  return result.rows.length > 0;
}

export async function listClinicalWeighings(database, requests) {
  if (!requests.length) return new Map();
  const requestIds = requests.map(({ id }) => id);
  const municipalities = [...new Set(requests.map(({ municipality_id }) => municipality_id).filter(Boolean))];
  const { rows } = await database.query(
    `SELECT visit.request_id, visit.animal_id, visit.data->>'weightKg' AS weight, visit.data->>'weighedAt' AS weighed_at
       FROM animal_records visit
       JOIN requests request ON request.id = visit.request_id AND request.municipality_id = visit.municipality_id
       WHERE visit.request_id = ANY($1::uuid[]) AND visit.municipality_id = ANY($2::uuid[])
         AND visit.record_type = $3 AND visit.data ? 'weighedAt'`,
    [requestIds, municipalities, AnimalRecordType.CLINICAL_VISIT],
  );
  const byRequest = new Map();
  for (const { request_id, animal_id, weight, weighed_at } of rows) {
    if (!byRequest.has(request_id)) byRequest.set(request_id, []);
    byRequest.get(request_id).push({ animalId: animal_id, weight, weighedAt: weighed_at });
  }
  return byRequest;
}

export async function listAttendancePrescriptionVisits(database, municipalityId, date) {
  const { rows } = await database.query(
    `SELECT request_id AS "requestId", animal_id AS "animalId",
            data->>'weightKg' AS weight, data->'requestTypeIds' AS "requestTypeIds", data->'medications' AS medications
       FROM animal_records
      WHERE municipality_id = $1 AND record_type = $2 AND request_id IS NOT NULL
        AND jsonb_typeof(data->'requestTypeIds') = 'array' AND jsonb_typeof(data->'medications') = 'array'
        AND created_at >= ($3::date::timestamp AT TIME ZONE 'America/Sao_Paulo')
        AND created_at < (($3::date + 1)::timestamp AT TIME ZONE 'America/Sao_Paulo')
      ORDER BY created_at, id`,
    [municipalityId, AnimalRecordType.CLINICAL_VISIT, date],
  );
  return rows.map(({ medications, ...visit }) => ({
    ...visit, medications: medications.map(({ name, quantity, unit }) => ({ name, quantity, unit })),
  }));
}
