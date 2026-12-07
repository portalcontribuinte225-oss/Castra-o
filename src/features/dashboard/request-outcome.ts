import type { AnyRecord } from "../../types";
import { normalizeScheduleDateText } from "../../domain";
import { parseAnyDate } from "../../analytics";
import { RequestStatus, isProcedureRequest, requestStatusOf } from "../../../shared/request-contract.js";
import { NO_SHOW_CANCEL_REASON } from "../../../shared/notification-contract.js";
import { ProcedureStatus, hasStoredProcedures, resolveRequestProcedures } from "../../../shared/request-procedure-contract.js";
import { scheduleDate, scheduleLocalDate } from "../../../shared/schedule-contract.js";
import { daysBetween, fromInputDate, isInRange, type PeriodRange } from "./dashboard-period";

// Why a cancelled request left the queue.
export enum CancelCause {
  NO_SHOW = "no_show",
  OTHER = "other",
}

export function isOpenRequest(request: AnyRecord): boolean {
  return request.status === RequestStatus.NEW || request.status === RequestStatus.SCHEDULED;
}

export function isCompletedRequest(request: AnyRecord): boolean {
  return request.status === RequestStatus.COMPLETED;
}

export function isProcedureRequestRecord(request: AnyRecord): boolean {
  return isProcedureRequest(request.request_type ?? request.type);
}

export function isCancelledRequest(request: AnyRecord): boolean {
  return requestStatusOf(request) === RequestStatus.CANCELLED;
}

export function isRejectedRequest(request: AnyRecord): boolean {
  return requestStatusOf(request) === RequestStatus.REJECTED;
}

export function cancelCauseOf(request: AnyRecord): CancelCause | null {
  if (!isCancelledRequest(request)) return null;
  const reason = String((request.workflow_data || request.workflowData || {}).cancelReason || "").trim();
  if (reason === NO_SHOW_CANCEL_REASON) return CancelCause.NO_SHOW;
  return CancelCause.OTHER;
}

export function isNoShowRequest(request: AnyRecord): boolean {
  return isProcedureRequestRecord(request) && cancelCauseOf(request) === CancelCause.NO_SHOW;
}

export function createdDateOf(request: AnyRecord): Date | null {
  return parseAnyDate(request.createdAt || request.created_at);
}

// The agenda day the request is booked for, as "dd/mm/yyyy" (or "" when it has none).
function scheduleDayTextOf(request: AnyRecord): string {
  const text = normalizeScheduleDateText(request.preferredSchedule || request.appointment);
  return /^\d{2}\/\d{2}\/\d{4}/.test(text) ? text.slice(0, 10) : "";
}

function scheduleDateOf(request: AnyRecord): Date | null {
  return parseAnyDate(scheduleDayTextOf(request));
}

// When a closed request reached its outcome: the day of its visit for a completed request or a no-show, the last update for
// any other cancellation. An open request has none.
export function outcomeDateOf(request: AnyRecord): Date | null {
  if (isOpenRequest(request)) return null;
  const visit = isCompletedRequest(request) || isNoShowRequest(request) ? scheduleDateOf(request) : null;
  return visit || parseAnyDate(request.updatedAt || request.updated_at) || createdDateOf(request);
}

// The requests whose outcome happened in the range.
export function closedInRange(requests: AnyRecord[], range: PeriodRange): AnyRecord[] {
  return requests.filter((request) => !isOpenRequest(request) && isInRange(outcomeDateOf(request), range));
}

export function arrivedInRange(requests: AnyRecord[], range: PeriodRange): AnyRecord[] {
  return requests.filter((request) => isInRange(createdDateOf(request), range));
}

export function servedAnimalsOf(request: AnyRecord): { animal: AnyRecord; dates: Date[] }[] {
  if (!isProcedureRequestRecord(request) || !Array.isArray(request.animals)) return [];
  const outcome = outcomeDateOf(request);
  if (!hasStoredProcedures(request)) {
    return isCompletedRequest(request) && outcome
      ? request.animals.map((animal) => ({ animal, dates: [outcome] }))
      : [];
  }
  return request.animals.flatMap((animal) => {
    const procedures = Array.isArray(animal?.procedures) ? animal.procedures : [];
    const dates = procedures
      .filter((procedure) => procedure?.status === ProcedureStatus.DONE)
      .map((procedure) => parseAnyDate(procedure.schedule?.date) || parseAnyDate(procedure.updatedAt) || outcome)
      .filter((date): date is Date => date !== null);
    return dates.length ? [{ animal, dates }] : [];
  });
}

export function performedProceduresOf(request: AnyRecord, requestTypes: AnyRecord[]): { animal: AnyRecord; dates: Date[] }[] {
  if (!isProcedureRequestRecord(request)) return [];
  const stored = hasStoredProcedures(request);
  if (!stored && !isCompletedRequest(request)) return [];
  const animals = stored ? request.animals : resolveRequestProcedures(request, requestTypes);
  return animals.flatMap((animal: AnyRecord) => {
    const dates = new Map<string, Date>();
    const procedures = Array.isArray(animal?.procedures) ? animal.procedures : [];
    for (const procedure of procedures) {
      const requestTypeId = String(procedure?.requestTypeId || "").trim();
      if (procedure?.status !== ProcedureStatus.DONE || !requestTypeId) continue;
      const recordedAt = parseAnyDate(procedure.updatedAt);
      const recordedDay = scheduleDate(procedure.updatedAt) || (recordedAt ? scheduleLocalDate(recordedAt) : "");
      const day = fromInputDate(recordedDay || scheduleDate(procedure.schedule?.date));
      if (day && !dates.has(requestTypeId)) dates.set(requestTypeId, day);
    }
    return dates.size ? [{ animal, dates: [...dates.values()] }] : [];
  });
}

// Days from the arrival of a completed request to its visit.
export function daysToCompleteOf(request: AnyRecord): number | null {
  if (!isCompletedRequest(request) || !isProcedureRequestRecord(request)) return null;
  const created = createdDateOf(request);
  const completed = outcomeDateOf(request);
  if (!created || !completed) return null;
  const days = daysBetween(created, completed);
  return days >= 0 ? days : null;
}

// How many days an open request has been waiting.
export function waitingDaysOf(request: AnyRecord, now: Date): number | null {
  const created = createdDateOf(request);
  return created ? Math.max(daysBetween(created, now), 0) : null;
}
