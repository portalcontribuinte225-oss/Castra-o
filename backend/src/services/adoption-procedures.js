import { AdoptionStatus } from "../../../shared/adoption-contract.js";
import { AuthAudience } from "../../../shared/auth-contract.js";
import { RequestKind } from "../../../shared/request-contract.js";
import { AnimalTutorship } from "../../../shared/request-tutorship-contract.js";
import { ScheduleKind, scheduleDate, scheduleSlotTime } from "../../../shared/schedule-contract.js";
import { MAX_REQUEST_TYPES_PER_ANIMAL } from "../../../shared/request-types-contract.js";
import { withTransaction } from "../db/index.js";
import { isUuid } from "../repositories/request-tracking.js";
import { findOwnedAnimal } from "../repositories/registered-animals.js";
import { findAdoptionForUpdate } from "../repositories/adoptions.js";
import { createRequest } from "./request-creation.js";
import { lockMunicipalSchedule } from "./schedule/schedule-lock.js";
import { httpError } from "./http-error.js";

export async function scheduleAdoptionProcedure({ municipalityId, adoptionId, user, body }, database) {
  const { operationId, occurrenceKey } = body;
  const requestTypeIds = Object.hasOwn(body, "requestTypeIds") ? body.requestTypeIds : [body.procedureId];
  const date = scheduleDate(body.date);
  const time = scheduleSlotTime(body.time);
  if (!Array.isArray(requestTypeIds) || !requestTypeIds.length || requestTypeIds.length > MAX_REQUEST_TYPES_PER_ANIMAL
    || requestTypeIds.some((id) => typeof id !== "string" || !id.trim())) {
    throw httpError(400, "Selecione os procedimentos do animal.");
  }
  if (!isUuid(operationId) || !date || !time || time !== body.time || typeof occurrenceKey !== "string" || !occurrenceKey) {
    throw httpError(400, "Selecione a data, o local e o horário.");
  }
  return withTransaction(async (client) => {
    await lockMunicipalSchedule(client, municipalityId);
    const adoption = await findAdoptionForUpdate(client, { municipalityId, adoptionId });
    if (!adoption) throw httpError(404, "Animal não encontrado.");
    if (adoption.status !== AdoptionStatus.ADOPTED || !adoption.animal_id) throw httpError(409, "Conclua a adoção antes de agendar.");
    const { rows: [existing] } = await client.query(`SELECT id, protocol, municipality_id FROM requests
      WHERE municipality_id=$1 AND adoption_id=$2 AND adoption_booking_id=$3`, [municipalityId, adoptionId, operationId]);
    if (existing) return { request: existing, created: false };

    await findOwnedAnimal(client, { id: adoption.animal_id, municipalityId, internal: true, lock: true });
    const { rows: [tutor] } = await client.query(`SELECT t.*, u.id AS account_id FROM animal_tutors t
      LEFT JOIN users u ON u.id=t.user_id AND u.active AND u.municipality_id=t.municipality_id AND u.role=$3
      WHERE t.municipality_id=$1 AND t.animal_id=$2 AND t.active
      ORDER BY t.started_at DESC NULLS LAST,t.created_at DESC,t.id DESC LIMIT 1 FOR UPDATE OF t`,
    [municipalityId, adoption.animal_id, AuthAudience.TUTOR]);
    if (!tutor) throw httpError(409, "Confira o tutor atual no Registro de animais.");
    const request = await createRequest(client, { user, municipalityId, internalTutorId: tutor.account_id, requiredScheduleKind: ScheduleKind.REGULAR, body: {
      request_type: RequestKind.PROCEDURE,
      tutor_name: tutor.tutor_name, tutor_email: tutor.tutor_email, cpf: tutor.cpf, phone: tutor.phone,
      address: tutor.address, neighborhood: tutor.neighborhood, city: tutor.city, state: tutor.state, cep: tutor.cep,
      animals: [{ id: adoption.animal_id, requestTypeIds }], schedule_date: date,
      workflow_data: { tutorship: AnimalTutorship.WITH_TUTOR, scheduleOccurrenceKey: occurrenceKey, scheduleSlotTime: time },
    } });
    await client.query("UPDATE requests SET adoption_id=$3, adoption_booking_id=$4 WHERE id=$1 AND municipality_id=$2",
      [request.id, municipalityId, adoptionId, operationId]);
    return { request: { id: request.id, protocol: request.protocol, municipality_id: municipalityId }, created: true };
  }, database);
}
