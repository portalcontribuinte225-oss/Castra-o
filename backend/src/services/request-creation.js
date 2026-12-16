import crypto from "crypto";
import { WHATSAPP_INTAKE_KEY } from "../../../shared/request-reception-contract.js";
import { validateIntake } from "./whatsapp-chat/intake.js";
import { loadRequestSettings } from "../repositories/request-settings.js";
import { nextDocumentNumber } from "../repositories/document-numbers.js";
import { insertRequestCreatedNotification } from "../repositories/staff-notifications.js";
import { prepareRequestSubmission } from "./request-submission.js";
import { parseRequestWorkflow } from "./request-input.js";
import { resolveRequestTutor } from "./auth/request-tutor.js";
import { withoutAnimalSize } from "./registered-animals/animal-data.js";
import { validateRequestAnimalLink } from "./request-animal-link.js";
import { prepareRegisteredRequest, registerRequestAnimals } from "./registered-animals/registered-request.js";
import { prepareRequestDocuments, assertMaterializedRequestSize } from "./documents/request-documents.js";
import { lockMunicipalSchedule } from "./schedule/schedule-lock.js";
import { reserveRequestSchedule } from "./schedule/schedule-booking.js";
import { stripSuppliedProcedures } from "./procedure-actions/procedure-request-state.js";
import { REQUESTED_SCHEDULE_KEY, scheduleFromRequest } from "../../../shared/request-procedure-contract.js";
import { DocumentSequence } from "../../../shared/document-number-contract.js";
import { isProcedureRequest, RequestOrigin, RequestStatus } from "../../../shared/request-contract.js";

function pick(...values) {
  return values.find((value) => value !== undefined);
}

// Registers a request inside the caller's transaction: the public form, the staff and the WhatsApp Flow all go through here. The staff's
// requests are internal whatever is asked; the others keep the origin they came from (the public form by default). The caller commits,
// answers and only then sends the "registered" notice.
export async function createRequest(client, { body: input, user, municipalityId, origin = RequestOrigin.PUBLIC, internalTutorId = null, requiredScheduleKind, intake }) {
  let body = input || {};
  await lockMunicipalSchedule(client, municipalityId);
  const settings = await loadRequestSettings(municipalityId, client);
  const reception = intake ? await validateIntake(client, { intake, settings, origin, user, municipalityId, body }) : null;
  body = await prepareRegisteredRequest(client, { body, user, municipalityId });
  const { cpf, workflow: submittedWorkflow, requestType, animals: procedureAnimals, internal } = prepareRequestSubmission({
    body, user, municipalityId,
    atReception: Boolean(reception), workflow: parseRequestWorkflow(body.workflow_data || body.workflowData), settings,
  });
  if (reception) submittedWorkflow[WHATSAPP_INTAKE_KEY] = {
    ...reception, requestNotices: { enabled: submittedWorkflow.followUp?.enabled === true, purpose: "request_updates", source: "whatsapp" },
  };
  // The request type is derived from the procedures of the animals.
  body = { ...body, request_type: requestType, animals: procedureAnimals };
  await validateRequestAnimalLink(client, { body, user, municipalityId });
  body = await reserveRequestSchedule(client, {
    body: { ...body, status: RequestStatus.NEW, workflow_data: submittedWorkflow }, municipalityId, user, internal, requiredScheduleKind,
  });
  const workflow = body.workflow_data;
  // No account is made here: the tutor creates the password on the first access, with a code sent to the request's contact.
  const tutorId = internal && internalTutorId ? internalTutorId : await resolveRequestTutor(client, { cpf, municipalityId, user });
  const protocol = await nextDocumentNumber(client, { municipalityId, sequence: DocumentSequence.PROTOCOL });
  const requestId = crypto.randomUUID();
  const animals = stripSuppliedProcedures(body.animals);
  const firstAnimal = animals[0] || {};
  const scheduleDate = pick(body.schedule_date, body.preferredSchedule, body.appointment);
  if (isProcedureRequest(requestType)) {
    workflow.procedureScheduleDates = scheduleDate ? [scheduleDate] : [];
    workflow[REQUESTED_SCHEDULE_KEY] = scheduleDate ? scheduleFromRequest(body) : null;
  }

  const { rows } = await client.query(
    `INSERT INTO requests (
      tutor_id,
      protocol,
      tutor_name,
      tutor_email,
      cpf,
      phone,
      address,
      neighborhood,
      city,
      state,
      cep,
      animal_name,
      species,
      animal_id,
      animal_microchip,
      animals,
      request_type,
      municipality,
      municipality_id,
      notes,
      status,
      schedule_date,
      schedule_location_name,
      schedule_address,
      schedule_address_url,
      schedule_municipality,
      responsible_unit,
      veterinarian,
      signed_at,
      documents,
      tags,
      workflow_data,
      latitude,
      longitude,
      origin,
      id
    )
    VALUES (
      $1, $2, $3, $4, $5, $6, $7,
      $8, $9, $10, $11, $12, $13, $14, $15, $16::jsonb,
      $17, $18, $19, $20, 'NOVA', $21, $22, $23, $24,
      $25, $26, $27, $28, $29::jsonb, $30::jsonb, $31::jsonb,
      $32, $33, $34, $35
    )
    RETURNING *`,
    [
      tutorId,
      protocol,
      pick(body.tutor_name, body.tutorName, body.tutor),
      pick(body.tutor_email, body.tutorEmail, body.email),
      cpf,
      body.phone,
      body.address,
      body.neighborhood,
      body.city,
      body.state,
      body.cep,
      pick(body.animal_name, body.animalName, firstAnimal.name),
      pick(body.species, firstAnimal.species),
      pick(body.animal_id, body.animalId, firstAnimal.id) || null,
      pick(body.animal_microchip, body.animalMicrochip, firstAnimal.microchip) || null,
      JSON.stringify(animals),
      requestType,
      pick(body.municipality, body.scheduleMunicipality),
      municipalityId,
      body.notes,
      scheduleDate,
      pick(body.schedule_location_name, body.scheduleLocationName),
      pick(body.schedule_address, body.scheduleAddress),
      pick(body.schedule_address_url, body.scheduleAddressUrl),
      pick(body.schedule_municipality, body.scheduleMunicipality),
      pick(body.responsible_unit, body.responsibleUnit),
      body.veterinarian,
      // The electronic acceptance is the moment the server received the declaration accepted on the web or on WhatsApp; nothing else
      // sets it.
      !internal && isProcedureRequest(requestType) && body.declarationAccepted === true ? new Date() : null,
      JSON.stringify([]),
      JSON.stringify(Array.isArray(body.tags) ? body.tags : []),
      JSON.stringify(workflow),
      pick(body.latitude, body.lat) || null,
      pick(body.longitude, body.lng) || null,
      internal ? RequestOrigin.INTERNAL : origin,
      requestId,
    ]
  );

  rows[0] = await registerRequestAnimals(client, { body, request: rows[0], user, tutorId, municipalityId, requestTypes: settings.requestTypes });
  rows[0].documents = await prepareRequestDocuments(client, {
    body, user, tutorId, municipalityId, settings, requestId, atReception: Boolean(reception),
    animalIds: (rows[0].animals || []).map((animal) => animal.id).filter(Boolean),
  });
  assertMaterializedRequestSize(rows[0]);
  await client.query("UPDATE requests SET documents = $1::jsonb WHERE id = $2 AND municipality_id = $3", [JSON.stringify(rows[0].documents), requestId, municipalityId]);
  await insertRequestCreatedNotification(client, rows[0]);
  return withoutAnimalSize(rows[0]);
}
