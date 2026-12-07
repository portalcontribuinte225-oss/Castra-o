import { RequestOrigin, RequestStatus, isProcedureRequest, requestStatusOf } from "./request-contract.js";
import { NO_SHOW_CANCEL_REASON } from "./notification-contract.js";
import { MAX_REQUEST_ANIMALS, MAX_REQUEST_TYPES_PER_ANIMAL, animalRequestTypeIds } from "./request-types-contract.js";

// Each procedure of each animal of a request has its own state, kept in `animals[i].procedures`:
//   { requestTypeId, status, schedule: { date, occurrenceKey, slotTime, locationName, address, addressUrl } | null,
//     microchip, prescription: { text, professionalName, professionalRegistry, issuedAt, issuedBy } | null,
//     rejection: { reason, note } | null, updatedAt, updatedBy, supplemental? }
// A procedure that is not stored yet is read from the request's own status and agenda.
// The request keeps its own closure, while the procedures retain their individual outcomes and agenda.
export const ProcedureStatus = Object.freeze({
  WAITING: "AGUARDANDO", SCHEDULED: "AGENDADO", DONE: "REALIZADO", NO_SHOW: "NAO_COMPARECEU", REJECTED: "INDEFERIDO", REMOVED: "REMOVIDO", CANCELLED: "CANCELADO",
});

export const ProcedureAction = Object.freeze({
  SAVE: "save", CONFIRM_SCHEDULE: "confirm_schedule", RESCHEDULE: "reschedule", NO_SHOW: "no_show",
  REMOVE: "remove", CLOSE: "close", PRESCRIPTION: "prescription", QUICK_ATTENDANCE: "quick_attendance",
  REGISTER_ARRIVAL: "register_arrival", RECORD_WEIGHT: "record_weight", CONFIRM_MICROCHIP: "confirm_microchip",
});

export const ProcedureActionErrorCode = Object.freeze({
  RESERVATION_UNAVAILABLE: "RESERVATION_UNAVAILABLE", RESERVATION_AVAILABLE: "RESERVATION_AVAILABLE",
});

export const REQUESTED_SCHEDULE_KEY = "requestedSchedule";
export const CLOSED_WITHOUT_ATTENDANCE = "Encerrado sem realização";
export const POSITIVE_CLOSURE = "Conclusão positiva";
export const MAX_PROCEDURE_BATCH = MAX_REQUEST_ANIMALS * MAX_REQUEST_TYPES_PER_ANIMAL;
export const MAX_HEALTH_TEXT = 2000;
export const MAX_PROCEDURE_NOTE = 1000;
export const MAX_PRESCRIPTION_TEXT = 5000;
export const MAX_PROFESSIONAL_TEXT = 120;
export const MICROCHIP_PROCEDURE_ID = "microchipagem";

const { WAITING, SCHEDULED, DONE, NO_SHOW, REJECTED } = ProcedureStatus;
const OPEN = [WAITING, SCHEDULED];
const STATUSES = Object.values(ProcedureStatus);

export function isClosedRequest(request) {
  return [RequestStatus.COMPLETED, RequestStatus.CANCELLED, RequestStatus.REJECTED].includes(request?.status);
}

export function isOpenProcedure(procedure) {
  return OPEN.includes(procedure?.status);
}

export function isAwaitingProcedureClosure(request) {
  return isProcedureRequest(request?.request_type ?? request?.type) && !isClosedRequest(request)
    && Array.isArray(request?.animals) && request.animals.length > 0
    && request.animals.every((animal) => Array.isArray(animal?.procedures) && animal.procedures.length > 0
      && animal.procedures.every((procedure) => STATUSES.includes(procedure?.status) && !isOpenProcedure(procedure)));
}

// Only open procedures hold a place.
export function holdsSchedulePlace(procedure) {
  return isOpenProcedure(procedure) && Boolean(procedure?.schedule?.date);
}

// The microchip code is asked only in a microchip procedure, whatever id the municipality gave it.
export function isMicrochipProcedure(name, requestTypeId = "") {
  return requestTypeId === MICROCHIP_PROCEDURE_ID
    || String(name || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().includes("microchip");
}

/** @template T
 * @param {T[]} types
 * @returns {T[]}
 */
export function submissionRequestTypes(types, municipalityId, internal = false) {
  return (Array.isArray(types) ? types : []).filter((type) => type?.active !== false
    && typeof type?.id === "string" && type.id.trim() && typeof type.name === "string" && type.name.trim()
    && (!type.municipalityId || type.municipalityId === municipalityId)
    && (internal || !isMicrochipProcedure(type.name, type.id)));
}

export function hasMicrochipProcedure(animal) {
  return animal.procedures.some(({ name, requestTypeId }) => isMicrochipProcedure(name, requestTypeId));
}

function workflowOf(request) {
  const workflow = request?.workflow_data || request?.workflowData;
  return workflow && typeof workflow === "object" && !Array.isArray(workflow) ? workflow : {};
}

export function needsProcedureAssignment(request) {
  const { assignedSectorId, assignedUserId } = workflowOf(request);
  return request?.origin !== RequestOrigin.INTERNAL && !(assignedSectorId && assignedUserId);
}

function statusFromRequest(request) {
  const status = requestStatusOf(request);
  if (status === RequestStatus.SCHEDULED) return SCHEDULED;
  if (status === RequestStatus.COMPLETED) return DONE;
  if (status === RequestStatus.REJECTED) return REJECTED;
  if (status === RequestStatus.CANCELLED) return workflowOf(request).cancelReason === NO_SHOW_CANCEL_REASON ? NO_SHOW : ProcedureStatus.CANCELLED;
  return WAITING;
}

export function scheduleFromRequest(request) {
  const date = request?.schedule_date || request?.preferredSchedule || request?.appointment || "";
  if (!date) return null;
  const workflow = workflowOf(request);
  return {
    date, occurrenceKey: workflow.scheduleOccurrenceKey || "", slotTime: workflow.scheduleSlotTime || workflow.scheduleTime || "",
    locationName: request.schedule_location_name || request.scheduleLocationName || "",
    address: request.schedule_address || request.scheduleAddress || "",
    addressUrl: request.schedule_address_url || request.scheduleAddressUrl || "",
    ...(workflow.scheduleKind && { kind: workflow.scheduleKind }),
    ...(workflow.scheduleEndTime && { endTime: workflow.scheduleEndTime }),
    ...(workflow.schedulePublicName && { publicName: workflow.schedulePublicName }),
  };
}

export function distinctProcedureSchedules(animals, predicate = isOpenProcedure) {
  const schedules = new Map();
  for (const animal of animals) {
    for (const procedure of animal.procedures || []) {
      if (!predicate(procedure) || !procedure.schedule?.date) continue;
      const { date, occurrenceKey, slotTime, locationName } = procedure.schedule;
      schedules.set(JSON.stringify([date, occurrenceKey || "", slotTime || "", occurrenceKey ? "" : locationName || ""]), procedure.schedule);
    }
  }
  return [...schedules.values()];
}

export function appointmentNumberOfAnimals(animals) {
  return animals.filter((animal) => animal.procedures?.some(isOpenProcedure)).length;
}

export function openProcedureSelections(animals) {
  return animals.map((animal) => ({
    requestTypeIds: (animal.procedures || []).filter(isOpenProcedure).map((procedure) => procedure.requestTypeId),
  }));
}

// Legacy emissions on individual procedures are projected into the same list as the per-animal records.
export function animalPrescriptionRecords(animal) {
  if (Array.isArray(animal.prescriptions)) return animal.prescriptions;
  const records = (animal.procedures || []).flatMap(({ prescription, requestTypeId }) =>
    typeof prescription?.text === "string" && prescription.text.trim() ? [{ ...prescription, requestTypeId }] : []);
  records.sort((a, b) => String(a.issuedAt || "").localeCompare(String(b.issuedAt || "")));
  return records.map((record, index) => ({ ...record, archived: index !== records.length - 1 }));
}

export function hasStoredProcedures(request) {
  return (Array.isArray(request?.animals) ? request.animals : []).some((animal) => Array.isArray(animal?.procedures));
}

export function requestAnimals(request) {
  if (Array.isArray(request?.animals) && request.animals.length) return request.animals;
  const id = request?.animal_id || request?.animalId || "";
  const name = request?.animal_name || request?.animalName || request?.animal || "";
  const species = request?.species || "";
  const size = request?.size || "";
  const microchip = request?.animal_microchip || request?.animalMicrochip || request?.microchip || request?.microchip_number || request?.microchipNumber || "";
  return id || (typeof name === "string" && name) || species || size || microchip
    ? [{ id, name: typeof name === "string" ? name : "", species, size, microchip }]
    : [];
}

function typeIdForReference(reference, types) {
  const key = String(reference || "").trim();
  if (!key) return "";
  if (types.some((type) => type.id === key)) return key;
  const normalize = (name) => String(name || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
  const name = normalize(key);
  const matches = new Set(types.filter((type) => normalize(type.name) === name).map((type) => type.id));
  return matches.size === 1 ? [...matches][0] : "";
}

function legacyProcedureIds(animal, stored, request, types) {
  const storedIds = [...new Set(stored.filter((item) => !item?.supplemental).map((item) => item?.requestTypeId)
    .filter((id) => typeof id === "string" && id.trim()))];
  if (storedIds.length) return storedIds;
  const animalType = typeIdForReference(animal?.requestTypeId || animal?.procedure, types);
  if (animalType) return [animalType];
  const workflow = workflowOf(request);
  const workflowIds = animalRequestTypeIds(workflow);
  if (workflowIds.length > 1) return [];
  const references = [workflowIds[0], workflow.requestTypeId, request?.request_type ?? request?.type];
  const id = references.map((reference) => typeIdForReference(reference, types)).find(Boolean);
  return id ? [id] : [];
}

// The procedures each animal asked for, with their state: the stored one, or the one read from the request for what was never stored.
// The municipality's request types provide names for procedures.
export function resolveRequestProcedures(request, requestTypes = []) {
  const animals = requestAnimals(request);
  const kind = request?.request_type ?? request?.type;
  if (!isProcedureRequest(kind)) return animals.map((animal) => ({ ...animal, procedures: [] }));
  const types = Array.isArray(requestTypes) ? requestTypes.filter((type) => typeof type?.id === "string" && type.id) : [];
  return animals.map((animal) => {
    const stored = Array.isArray(animal?.procedures) ? animal.procedures : [];
    const ids = animalRequestTypeIds(animal);
    const procedures = (ids.length ? ids : legacyProcedureIds(animal, stored, request, types)).map((requestTypeId, index) => {
      const name = types.find((type) => type?.id === requestTypeId)?.name || animal?.requestTypeNames?.[index] || requestTypeId;
      const saved = stored.find((item) => item?.requestTypeId === requestTypeId);
      if (saved && STATUSES.includes(saved.status)) return { ...saved, name };
      return { requestTypeId, name, status: statusFromRequest(request), schedule: scheduleFromRequest(request),
        microchip: isMicrochipProcedure(name, requestTypeId) ? String(animal?.confirmedMicrochip || "") : "", prescription: null, rejection: null };
    });
    const supplemental = stored.filter((item) => item?.supplemental === true && item.status === DONE
      && typeof item.requestTypeId === "string" && !procedures.some(({ requestTypeId }) => requestTypeId === item.requestTypeId));
    return { ...animal, procedures: [...procedures, ...supplemental] };
  });
}

// The request's status from its procedures: scheduled while any is scheduled, new while any waits, done when every one is closed and
// one was done, cancelled otherwise (as a no-show when every one was a no-show). `null` when there is no procedure.
export function deriveRequestStatus(animals) {
  const statuses = (Array.isArray(animals) ? animals : []).flatMap((animal) => (animal?.procedures || []).map((item) => item?.status));
  if (!statuses.length) return null;
  if (statuses.includes(SCHEDULED)) return { status: RequestStatus.SCHEDULED, cancelReason: "" };
  if (statuses.includes(WAITING)) return { status: RequestStatus.NEW, cancelReason: "" };
  if (statuses.includes(DONE)) return { status: RequestStatus.COMPLETED, cancelReason: "" };
  if (statuses.every((status) => status === REJECTED)) return { status: RequestStatus.REJECTED, cancelReason: "" };
  const cancelReason = statuses.every((status) => status === NO_SHOW) ? NO_SHOW_CANCEL_REASON : CLOSED_WITHOUT_ATTENDANCE;
  return { status: RequestStatus.CANCELLED, cancelReason };
}
