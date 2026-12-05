import { RequestStatus } from "./request-contract.js";

export const RequestHistoryCategory = Object.freeze({
  PROCESS: "process", DOCUMENTS: "documents", SCHEDULE: "schedule", TUTOR: "tutor", HEALTH: "health",
});
export const RequestScheduleHistoryTitle = Object.freeze({
  CONFIRMED: "Agendamento confirmado",
  CHANGED: "Solicitação reagendada",
});
export const RequestDocumentHistoryTitle = Object.freeze({
  REVIEWED: "Análise de documentos",
  REPLACED: "Documento corrigido enviado",
});

export const RequestHistoryEvent = Object.freeze({
  SCHEDULE_CONFIRMED: "schedule_confirmed", SCHEDULE_CHANGED: "schedule_changed", ATTENDANCE_CLOSED: "attendance_closed",
  ARRIVAL_REGISTERED: "arrival_registered", WEIGHT_RECORDED: "weight_recorded",
});

export function isScheduleChangeEntry(entry) {
  if (!entry || entry.notification) return false;
  if (entry.event) return entry.event === RequestHistoryEvent.SCHEDULE_CHANGED;
  if (entry.category && entry.category !== RequestHistoryCategory.SCHEDULE) return false;
  return entry.title === RequestScheduleHistoryTitle.CHANGED
    || (!entry.category && !entry.title && /^reagendad[ao](?:\s+por\b|\s*[:·])/i.test(entry.notes || ""));
}

export function findRequestClosure(history, status) {
  const legacyClosure = status === RequestStatus.COMPLETED
    ? /^(confirmado por\b)|:\s*atendimento realizado\b/i
    : /^(indeferida por\b)|:\s*(indeferido|não compareceu)\b/i;
  const matchesStatus = (entry) => entry.status === status
    || (status === RequestStatus.REJECTED && entry.status === RequestStatus.CANCELLED && /^indeferida por\b/i.test(entry.notes || ""));
  let closure;
  for (const entry of history) {
    if (!entry?.at || !entry.status || entry.notification) continue;
    if (!matchesStatus(entry)) closure = undefined;
    else if (!closure && (entry.event === RequestHistoryEvent.ATTENDANCE_CLOSED
      || (entry.previousStatus ? entry.previousStatus !== entry.status : legacyClosure.test(entry.notes || "")))) closure = entry;
  }
  return closure;
}
