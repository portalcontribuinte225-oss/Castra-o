import { AnimalRecordType } from "../../../shared/animal-history-contract.js";

export async function insertClinicalVisit(client, { id, animalId, municipalityId, userId, visit, requestId = null }) {
  const result = await client.query(`INSERT INTO animal_records
    (id,animal_id,municipality_id,record_type,title,data,created_by,request_id)
    VALUES ($1,$2,$3,$4,'Atendimento clínico',$5::jsonb,$6,$7)
    ON CONFLICT (id) DO NOTHING RETURNING id`,
  [id, animalId, municipalityId, AnimalRecordType.CLINICAL_VISIT, JSON.stringify(visit), userId, requestId]);
  return result.rows.length > 0;
}
