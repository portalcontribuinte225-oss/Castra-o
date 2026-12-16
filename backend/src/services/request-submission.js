import { httpError } from "./http-error.js";
import { followUpContacts, normalizeFollowUp } from "../../../shared/notification-contract.js";
import { AuthAudience } from "../../../shared/auth-contract.js";
import { AnimalTutorship, isAnimalTutorship, tutorshipRequiresTutor } from "../../../shared/request-tutorship-contract.js";
import { MOBILE_PHONE_MESSAGE, isMobilePhone } from "../../../shared/phone-contract.js";
import { REQUEST_CONTACT_CPF_KEY } from "../../../shared/request-contract.js";
import { REQUESTED_SCHEDULE_KEY } from "../../../shared/request-procedure-contract.js";
import { RECEPTION_WORKFLOW_KEY, WHATSAPP_INTAKE_KEY } from "../../../shared/request-reception-contract.js";
import { isInternalUser } from "../tenant.js";
import { normalizeCpf, isValidCpf } from "../utils.js";
import { canReachByPhone } from "./follow-up-phone.js";
import { prepareAnimalNeighborhoods } from "./request-neighborhoods.js";
import { DERIVED_WORKFLOW_KEYS, prepareRequestProcedures, withDerivedProcedures } from "./request-procedures.js";
import { requestMicrochipDeclaration } from "./registered-animals/animal-data.js";

// Only a server-validated reception intake can defer a tutor's CPF. Never trust request fields for this.
export function prepareRequestSubmission({ body, user, municipalityId, workflow, settings, atReception = false, env = process.env }) {
  const internal = Boolean(user && isInternalUser(user));
  const suppliedCpf = body.cpf ?? body.tutor_cpf;
  const cleanCpf = normalizeCpf(suppliedCpf);
  const hasCpfInput = suppliedCpf !== undefined && suppliedCpf !== null && String(suppliedCpf).trim() !== "";
  const procedures = prepareRequestProcedures({ animals: body.animals, municipalityId, settings, internal });
  // Each new animal names the neighborhood where it lives; the normalized animals replace the ones the client sent.
  const located = procedures ? prepareAnimalNeighborhoods({ animals: procedures.animals, municipalityId, settings }).map((animal) => {
    const { hasChip, microchip, declaredMicrochip, confirmedMicrochip: _confirmed, microchipStatus: _status, ...details } = animal;
    const declaration = requestMicrochipDeclaration({ hasChip, microchip, declaredMicrochip });
    return declaration ? { ...details, declaredMicrochip: declaration } : details;
  }) : null;
  const nextWorkflow = withDerivedProcedures(workflow, procedures?.fields, procedures?.types);
  delete nextWorkflow.notificationDispatches;
  delete nextWorkflow.notificationResults;
  delete nextWorkflow.procedureScheduleDates;
  delete nextWorkflow[REQUESTED_SCHEDULE_KEY];
  delete nextWorkflow[RECEPTION_WORKFLOW_KEY];
  delete nextWorkflow[WHATSAPP_INTAKE_KEY];
  for (const key of ASSIGNMENT_WORKFLOW_KEYS) delete nextWorkflow[key];
  delete nextWorkflow[REQUEST_CONTACT_CPF_KEY];

  // The answer to "does the animal have a tutor?": one of the two values of AnimalTutorship, and no answer means with a tutor. It is the
  // only thing that dispenses the tutor, and the animals of the request have to say the same.
  function selectTutorship() {
    const answer = workflow.tutorship || AnimalTutorship.WITH_TUTOR;
    if (!isAnimalTutorship(answer)) throw httpError(400, "Resposta sobre o tutor inválida.");
    if (Array.isArray(body.animals) && body.animals.some((animal) => animal?.tutorship && animal.tutorship !== workflow.tutorship)) {
      throw httpError(400, "A resposta sobre o tutor do animal não corresponde à solicitação.");
    }
    return answer;
  }

  let tutorRequired = true;
  if (!internal) {
    if (Array.isArray(body.animals) && body.animals.some((animal) => !animal || typeof animal !== "object" || Array.isArray(animal))) {
      throw httpError(400, "Dados do animal inválidos.");
    }
    tutorRequired = tutorshipRequiresTutor(selectTutorship());
    const options = { phoneEnabled: canReachByPhone(settings, env) };
    const followUp = user?.role === AuthAudience.TUTOR && workflow.followUp?.enabled === true
      ? { enabled: true, ...followUpContacts({ email: body.tutor_email, phone: body.phone }, options) }
      : workflow.followUp;
    nextWorkflow.followUp = normalizeFollowUp(followUp, options);
  } else if (workflow.followUp !== undefined) {
    nextWorkflow.followUp = normalizeFollowUp(workflow.followUp, { phoneEnabled: canReachByPhone(settings, env) });
  }
  if (!procedures) throw httpError(400, "Escolha ao menos um procedimento para cada animal.");
  // Staff register a tutor too, unless they answer that the animal has none; the request types never dispense it.
  if (internal) tutorRequired = tutorshipRequiresTutor(selectTutorship());

  const deferred = atReception === true && !user;
  if ((hasCpfInput || (tutorRequired && !deferred) || user?.role === AuthAudience.TUTOR) && !isValidCpf(cleanCpf)) {
    throw httpError(400, "Informe um CPF válido para o tutor.");
  }
  // A signed-in tutor already has a phone in their profile.
  if (tutorRequired && user?.role !== AuthAudience.TUTOR && !isMobilePhone(body.phone)) throw httpError(400, MOBILE_PHONE_MESSAGE);
  return {
    cpf: cleanCpf || null, workflow: nextWorkflow, requestType: procedures.fields.requestType,
    animals: located, internal, tutorRequired,
  };
}

// The generic PATCH preserves consent, delivery metadata, contact identification and derived procedures.
const ASSIGNMENT_WORKFLOW_KEYS = ["assignedSectorId", "assignedUserId", "assignedSectorName", "responsible"];
const PROTECTED_WORKFLOW_KEYS = Object.freeze(["followUp", "notificationDispatches", "notificationResults", REQUEST_CONTACT_CPF_KEY,
  REQUESTED_SCHEDULE_KEY, RECEPTION_WORKFLOW_KEY, WHATSAPP_INTAKE_KEY, ...ASSIGNMENT_WORKFLOW_KEYS, ...DERIVED_WORKFLOW_KEYS]);

export function mergeProtectedWorkflow(current, patch) {
  const next = { ...current, ...patch };
  for (const key of PROTECTED_WORKFLOW_KEYS) {
    if (Object.hasOwn(current, key)) next[key] = current[key];
    else delete next[key];
  }
  return next;
}
