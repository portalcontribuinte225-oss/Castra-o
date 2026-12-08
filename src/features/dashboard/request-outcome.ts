import type { AnyRecord } from "../../types";
import { parseAnyDate } from "../../analytics";
import { RequestStatus, isProcedureRequest, requestStatusOf } from "../../../shared/request-contract.js";
import { NO_SHOW_CANCEL_REASON } from "../../../shared/notification-contract.js";
import { ProcedureStatus, hasStoredProcedures, scheduleFromRequest } from "../../../shared/request-procedure-contract.js";
import { findRequestClosure, isScheduleChangeEntry, RequestHistoryEvent } from "../../../shared/request-history-contract.js";
import { scheduleDate, scheduleSlotTime } from "../../../shared/schedule-contract.js";
import { daysBetween, fromInputDate, isInRange, municipalDay, type PeriodRange } from "./dashboard-period";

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

export function hasHadAppointment(request: AnyRecord): boolean {
  if (request.status === RequestStatus.SCHEDULED || isNoShowRequest(request) || scheduleDateOf(request)) return true;
  const history = request.rawHistory;
  if (Array.isArray(history) && history.some((event) =>
    (event?.event === RequestHistoryEvent.SCHEDULE_CONFIRMED && !event.notification) || isScheduleChangeEntry(event))) return true;
  return hasStoredProcedures(request) && request.animals.some((animal: AnyRecord) =>
    Array.isArray(animal?.procedures) && animal.procedures.some((procedure: AnyRecord) => scheduleDate(procedure?.schedule?.date)));
}

export function dashboardRecordDate(value: unknown): Date | null {
  const text = typeof value === "string" ? value : "";
  const localDate = text.match(/^(\d{4}-\d{2}-\d{2})[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/)?.[1];
  const day = scheduleDate(localDate || text);
  if (day) return fromInputDate(day);
  const timestamp = parseAnyDate(value);
  return timestamp ? municipalDay(timestamp) : null;
}

export function createdDateOf(request: AnyRecord): Date | null {
  return dashboardRecordDate(request.createdAt || request.created_at);
}

function scheduleDateOf(request: AnyRecord): Date | null {
  return fromInputDate(scheduleDate(scheduleFromRequest(request)?.date));
}

export function outcomeDateOf(request: AnyRecord): Date | null {
  if (isOpenRequest(request)) return null;
  const history = request.rawHistory || request.history;
  const closure = Array.isArray(history) ? findRequestClosure(history, requestStatusOf(request)) : undefined;
  const closedAt = dashboardRecordDate(closure?.at);
  if (closedAt) return closedAt;
  const visit = isCompletedRequest(request) || isNoShowRequest(request) ? scheduleDateOf(request) : null;
  return visit || dashboardRecordDate(request.updatedAt || request.updated_at) || createdDateOf(request);
}

interface AppointmentOutcome {
  date: Date;
  time: string;
  missed: boolean;
}

export function appointmentOutcomes(request: AnyRecord): AppointmentOutcome[] {
  if (!isProcedureRequestRecord(request)) return [];
  if (!hasStoredProcedures(request)) {
    const missed = isNoShowRequest(request);
    const date = scheduleDateOf(request) || (missed ? outcomeDateOf(request) : null);
    const time = scheduleSlotTime(scheduleFromRequest(request)?.slotTime || request.scheduleSlotTime);
    return date && (missed || isCompletedRequest(request)) ? [{ date, time, missed }] : [];
  }
  const visits = new Map<string, AppointmentOutcome>();
  for (const animal of request.animals) {
    for (const procedure of Array.isArray(animal?.procedures) ? animal.procedures : []) {
      const missed = procedure?.status === ProcedureStatus.NO_SHOW;
      if (!missed && procedure?.status !== ProcedureStatus.DONE) continue;
      const slot = procedure.schedule;
      const scheduledDay = scheduleDate(slot?.date);
      const date = fromInputDate(scheduledDay);
      if (!date) continue;
      const time = scheduleSlotTime(slot?.slotTime);
      const key = JSON.stringify([scheduledDay, slot?.occurrenceKey || slot?.locationName || "", time]);
      const previous = visits.get(key);
      visits.set(key, { date, time, missed: missed && (previous?.missed ?? true) });
    }
  }
  return [...visits.values()];
}

// The requests whose outcome happened in the range.
export function closedInRange(requests: AnyRecord[], range: PeriodRange): AnyRecord[] {
  return requests.filter((request) => !isOpenRequest(request) && isInRange(outcomeDateOf(request), range));
}

export function arrivedInRange(requests: AnyRecord[], range: PeriodRange): AnyRecord[] {
  return requests.filter((request) => isInRange(createdDateOf(request), range));
}

export function servedAnimalsOf(request: AnyRecord): { animal: AnyRecord; index: number; dates: Date[] }[] {
  if (!isProcedureRequestRecord(request) || !Array.isArray(request.animals)) return [];
  const outcome = outcomeDateOf(request);
  if (!hasStoredProcedures(request)) {
    return isCompletedRequest(request) && outcome
      ? request.animals.map((animal, index) => ({ animal, index, dates: [outcome] }))
      : [];
  }
  return request.animals.flatMap((animal, index) => {
    const procedures = Array.isArray(animal?.procedures) ? animal.procedures : [];
    const dates = procedures
      .filter((procedure) => procedure?.status === ProcedureStatus.DONE)
      .map((procedure) => dashboardRecordDate(procedure.updatedAt) || dashboardRecordDate(procedure.schedule?.date) || outcome)
      .filter((date): date is Date => date !== null);
    return dates.length ? [{ animal, index, dates }] : [];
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
  return created ? Math.max(daysBetween(created, municipalDay(now)), 0) : null;
}
