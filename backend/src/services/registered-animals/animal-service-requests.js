import { AnimalRecordType } from "../../../../shared/animal-history-contract.js";
import { DocumentSequence } from "../../../../shared/document-number-contract.js";
import { RequestKind, RequestTag } from "../../../../shared/request-contract.js";
import { withTransaction } from "../../db/index.js";
import { firstNonEmptyValue } from "../../first-non-empty-value.js";
import { fetchActiveTutor, fetchAnimalById, isUserAuthorizedForAnimal } from "../../repositories/animal-service-records.js";
import { insertAnimalServiceRecord, insertAnimalServiceRequest } from "../../repositories/animal-service-requests.js";
import { nextDocumentNumber } from "../../repositories/document-numbers.js";
import { insertRequestCreatedNotification } from "../../repositories/staff-notifications.js";
import { normalizeCpf, isValidCpf } from "../../utils.js";
import { httpError } from "../http-error.js";
import { lockMunicipalSchedule } from "../schedule/schedule-lock.js";
import { withoutAnimalSize } from "./animal-data.js";

export function createAnimalDeathRequest(scope) {
  return createAnimalServiceRequest(scope, readDeathDetails);
}

export function createTutorTransferRequest(scope) {
  return createAnimalServiceRequest(scope, readTransferDetails);
}

async function createAnimalServiceRequest(scope, readDetails) {
  const { municipalityId, animalId, user, internal } = scope;
  const body = scope.body ?? {};
  return withTransaction(async (client) => {
    await lockMunicipalSchedule(client, municipalityId);
    const animal = await fetchAnimalById(client, animalId, municipalityId);
    if (!animal) throw httpError(404, "Animal nao encontrado.");
    if (!await isUserAuthorizedForAnimal(client, scope)) throw httpError(403, "Solicitacao nao autorizada para este animal.");

    const activeTutor = await fetchActiveTutor(client, scope);
    const details = readDetails(body);
    const tutor = {
      id: internal ? activeTutor?.user_id || null : user.id,
      name: firstNonEmptyValue(body.tutor_name, body.tutorName, activeTutor?.tutor_name),
      email: firstNonEmptyValue(body.tutor_email, body.tutorEmail, activeTutor?.tutor_email),
      cpf: firstNonEmptyValue(activeTutor?.cpf, user.cpf),
      phone: firstNonEmptyValue(body.phone, activeTutor?.phone),
      address: firstNonEmptyValue(body.address, activeTutor?.address),
      neighborhood: firstNonEmptyValue(body.neighborhood, activeTutor?.neighborhood),
      city: firstNonEmptyValue(body.city, activeTutor?.city),
      state: firstNonEmptyValue(body.state, activeTutor?.state),
      cep: firstNonEmptyValue(body.cep, activeTutor?.cep),
    };
    const notes = body.notes || null;
    const protocol = await nextDocumentNumber(client, { municipalityId, sequence: DocumentSequence.PROTOCOL });
    const request = await insertAnimalServiceRequest(client, {
      scope, animal, tutor, protocol, details, notes,
      tags: [RequestTag.MICROCHIP, details.tag],
      workflow: { animal_request_type: details.origin, ...details.recordData },
    });

    await insertAnimalServiceRecord(client, {
      scope, requestId: request.id, recordType: details.recordType, title: details.title,
      notes, data: { protocol, ...details.recordData },
    });
    await insertRequestCreatedNotification(client, request);
    return withoutAnimalSize(request);
  });
}

function readDeathDetails(body) {
  const deathDate = firstNonEmptyValue(body.death_date, body.deathDate);
  const deathCause = firstNonEmptyValue(body.death_cause, body.deathCause);
  if (!deathDate || !String(deathCause || "").trim()) throw httpError(400, "Data e causa do obito sao obrigatorias.");
  return {
    requestType: RequestKind.DEATH,
    tag: RequestTag.DEATH,
    origin: "death",
    recordType: AnimalRecordType.DEATH_REQUEST,
    title: "Solicitacao de obito aberta",
    deathDate,
    deathCause,
    recordData: { death_date: deathDate, death_cause: deathCause },
  };
}

function readTransferDetails(body) {
  const cpf = normalizeCpf(firstNonEmptyValue(body.target_tutor_cpf, body.targetTutorCpf, body.newTutorCpf));
  const name = firstNonEmptyValue(body.target_tutor_name, body.targetTutorName, body.newTutorName);
  if (!name || !isValidCpf(cpf)) throw httpError(400, "Nome e CPF do novo tutor sao obrigatorios.");
  const target = {
    name,
    email: firstNonEmptyValue(body.target_tutor_email, body.targetTutorEmail, body.newTutorEmail),
    cpf,
    phone: firstNonEmptyValue(body.target_tutor_phone, body.targetTutorPhone, body.newTutorPhone),
    address: firstNonEmptyValue(body.target_tutor_address, body.targetTutorAddress, body.newTutorAddress),
    neighborhood: firstNonEmptyValue(body.target_tutor_neighborhood, body.targetTutorNeighborhood, body.newTutorNeighborhood),
    city: firstNonEmptyValue(body.target_tutor_city, body.targetTutorCity, body.newTutorCity),
    state: firstNonEmptyValue(body.target_tutor_state, body.targetTutorState, body.newTutorState),
    cep: firstNonEmptyValue(body.target_tutor_cep, body.targetTutorCep, body.newTutorCep),
  };
  return {
    requestType: RequestKind.TRANSFER,
    tag: RequestTag.TRANSFER,
    origin: "transfer",
    recordType: AnimalRecordType.TRANSFER_REQUEST,
    title: "Solicitacao de troca de tutor aberta",
    target,
    recordData: { target_tutor: target },
  };
}
