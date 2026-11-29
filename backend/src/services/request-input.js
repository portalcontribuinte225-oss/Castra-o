import { RequestKind, RequestStatus, RequestTag } from "../../../shared/request-contract.js";

const requestStatuses = new Set(Object.values(RequestStatus));
const requestTags = new Set(Object.values(RequestTag));
const workflowKeys = new Set([
  "assignedSectorId", "assignedUserId", "assignedSectorName", "responsible", "previousSchedule",
  "rejectionReason", "rejectionNote", "scheduleTime", "scheduleSlotTime", "scheduleOccurrenceKey",
]);
const columnAliases = {
  preferredSchedule: "schedule_date",
  appointment: "schedule_date",
  scheduleLocationName: "schedule_location_name",
  scheduleAddress: "schedule_address",
  scheduleAddressUrl: "schedule_address_url",
  scheduleMunicipality: "schedule_municipality",
  responsibleUnit: "responsible_unit",
  animalId: "animal_id",
  animalMicrochip: "animal_microchip",
  targetTutorName: "target_tutor_name",
  targetTutorEmail: "target_tutor_email",
  targetTutorCpf: "target_tutor_cpf",
  targetTutorPhone: "target_tutor_phone",
  targetTutorAddress: "target_tutor_address",
  targetTutorNeighborhood: "target_tutor_neighborhood",
  targetTutorCity: "target_tutor_city",
  targetTutorState: "target_tutor_state",
  targetTutorCep: "target_tutor_cep",
  deathDate: "death_date",
  deathCause: "death_cause",
};
const allowedColumns = new Set([
  "tutor_name", "tutor_email", "cpf", "phone", "address", "neighborhood",
  "city", "state", "cep", "animal_name", "species", "size", "animals",
  "request_type", "municipality", "notes", "status", "schedule_date",
  "schedule_location_name", "schedule_address", "schedule_address_url", "schedule_municipality",
  "responsible_unit", "veterinarian", "assigned_sector", "tags", "workflow_data",
  "latitude", "longitude", "animal_id", "animal_microchip",
  "target_tutor_name", "target_tutor_email", "target_tutor_cpf", "target_tutor_phone",
  "target_tutor_address", "target_tutor_neighborhood", "target_tutor_city", "target_tutor_state", "target_tutor_cep",
  "death_date", "death_cause", "origin",
]);

export function parseRequestWorkflow(value) {
  if (!value) return {};
  if (typeof value === "object" && !Array.isArray(value)) return value;
  try {
    const workflow = JSON.parse(value);
    return workflow && typeof workflow === "object" && !Array.isArray(workflow) ? workflow : {};
  } catch {
    return {};
  }
}

function parseTags(value) {
  if (Array.isArray(value)) return value;
  if (!value) return [];
  try {
    const tags = JSON.parse(value);
    return Array.isArray(tags) ? tags : [];
  } catch {
    return [];
  }
}

export function mergeRequestTags(previous, next) {
  return [...new Set([...parseTags(previous), ...parseTags(next)].filter(Boolean))];
}

function invalidRequestUpdate(message) {
  return Object.assign(new Error(message), { status: 400 });
}

export function parseRequestUpdate(patch) {
  if (typeof patch.request_type === "string" && patch.request_type.trim() === RequestKind.COMPLAINT) {
    throw invalidRequestUpdate("Tipo de solicitação indisponível.");
  }
  if (patch.status !== undefined && !requestStatuses.has(patch.status)) {
    throw invalidRequestUpdate("Status invalido para solicitacao.");
  }
  if (patch.tags !== undefined && !parseTags(patch.tags).every((tag) => requestTags.has(tag))) {
    throw invalidRequestUpdate("Tag invalida para solicitacao.");
  }

  const workflowPatch = {};
  const columns = new Map();
  for (const [key, value] of Object.entries(patch)) {
    if (workflowKeys.has(key)) {
      workflowPatch[key] = value;
      continue;
    }
    const column = columnAliases[key] || key;
    if (allowedColumns.has(column)) columns.set(column, value);
  }

  const historyNote = patch.history_note || patch.historyNote || "";
  const changesDocuments = patch.documents !== undefined || patch.documentReviews !== undefined || patch.documentEvidence !== undefined;
  if (!columns.size && !Object.keys(workflowPatch).length && !historyNote && !changesDocuments) {
    throw invalidRequestUpdate("Nenhum campo válido.");
  }
  return { columns, workflowPatch, historyNote, changesDocuments };
}
