import { RequestStatus } from "../../../shared/request-contract.js";

export async function insertAnimalServiceRequest(client, { scope, animal, tutor, protocol, details, notes, tags, workflow }) {
  const { target = {}, deathDate = null, deathCause = null, requestType } = details;
  const { id, microchip, name, species } = animal;
  const { rows: [request] } = await client.query(
    `INSERT INTO requests (
       tutor_id, protocol, tutor_name, tutor_email, cpf, phone, address, neighborhood,
       city, state, cep, animal_id, animal_microchip, animal_name, species, animals,
       request_type, status, notes, death_date, death_cause, target_tutor_name,
       target_tutor_email, target_tutor_cpf, target_tutor_phone, target_tutor_address,
       target_tutor_neighborhood, target_tutor_city, target_tutor_state, target_tutor_cep,
       tags, workflow_data, municipality_id
     )
     VALUES (
       $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16::jsonb,
       $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, $28, $29, $30,
       $31::jsonb, $32::jsonb, $33
     )
     RETURNING *`,
    [
      tutor.id, protocol, tutor.name, tutor.email, tutor.cpf, tutor.phone, tutor.address, tutor.neighborhood,
      tutor.city, tutor.state, tutor.cep, id, microchip, name, species, JSON.stringify([{ id, microchip, name, species }]),
      requestType, RequestStatus.NEW, notes, deathDate, deathCause, target.name,
      target.email, target.cpf, target.phone, target.address, target.neighborhood, target.city, target.state, target.cep,
      JSON.stringify(tags), JSON.stringify(workflow), scope.municipalityId,
    ],
  );
  return request;
}

export async function insertAnimalServiceRecord(client, { scope, requestId, recordType, title, notes, data }) {
  await client.query(
    `INSERT INTO animal_records (animal_id, request_id, municipality_id, record_type, title, notes, data, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)`,
    [scope.animalId, requestId, scope.municipalityId, recordType, title, notes, JSON.stringify(data), scope.userId || null],
  );
}
