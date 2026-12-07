import { isPubliclyTrackableRequest, normalizeRequestProtocol, PublicRequestEvent } from "../../../../shared/request-access-contract.js";
import { RequestStatus, requestStatusOf } from "../../../../shared/request-contract.js";
import { RequestDocumentStage } from "../../../../shared/document-reuse-contract.js";
import { RequestDocumentHistoryTitle, RequestHistoryCategory, RequestHistoryEvent, RequestScheduleHistoryTitle } from "../../../../shared/request-history-contract.js";
import { CLOSED_WITHOUT_ATTENDANCE, POSITIVE_CLOSURE } from "../../../../shared/request-procedure-contract.js";
import { buildScheduleOccurrences, requestAppointment, ScheduleKind, scheduleDate, scheduleLocalDate } from "../../../../shared/schedule-contract.js";
import { loadScheduleCalendar } from "../../repositories/schedule-availability.js";
import { pool } from "../../db/index.js";
import { consumeAuthLimit } from "../../repositories/auth-limits.js";
import { findPublicRequestStatus } from "../../repositories/request-access.js";
import { isUuid } from "../../repositories/request-tracking.js";
import { authError } from "../auth/auth-security.js";

const statusEvents = new Map([
  [RequestStatus.SCHEDULED, PublicRequestEvent.SCHEDULE_CONFIRMED],
  [RequestStatus.COMPLETED, PublicRequestEvent.COMPLETED],
  [RequestStatus.CANCELLED, PublicRequestEvent.CLOSED],
  [RequestStatus.REJECTED, PublicRequestEvent.REJECTED],
]);
const lookupWindowSeconds = 60;

function eventType(entry) {
  if (!entry || entry.notification) return undefined;
  if (entry.event === RequestHistoryEvent.SCHEDULE_CHANGED) return PublicRequestEvent.DATE_CHANGED;
  if (entry.event === RequestHistoryEvent.SCHEDULE_CONFIRMED) return PublicRequestEvent.SCHEDULE_CONFIRMED;
  if (entry.event === RequestHistoryEvent.ATTENDANCE_CLOSED) return statusEvents.get(entry.status);
  if (entry.category === RequestHistoryCategory.SCHEDULE) {
    if (entry.title === RequestScheduleHistoryTitle.CHANGED) return PublicRequestEvent.DATE_CHANGED;
    if (entry.title === RequestScheduleHistoryTitle.CONFIRMED) return PublicRequestEvent.SCHEDULE_CONFIRMED;
  }
  if (entry.category === RequestHistoryCategory.DOCUMENTS) {
    if (entry.title === RequestDocumentHistoryTitle.REVIEWED) return PublicRequestEvent.DOCUMENTS_REVIEWED;
    if (entry.title === RequestDocumentHistoryTitle.REPLACED) return PublicRequestEvent.DOCUMENT_REPLACED;
  }
  if (entry.category === RequestHistoryCategory.PROCESS) {
    if (entry.title === POSITIVE_CLOSURE) return PublicRequestEvent.COMPLETED;
    if (entry.title === CLOSED_WITHOUT_ATTENDANCE) return PublicRequestEvent.CLOSED;
  }
  if (Object.values(RequestStatus).includes(entry.previousStatus) && entry.previousStatus !== entry.status) {
    return statusEvents.get(entry.status);
  }
  return undefined;
}

function movement(type, at) {
  if (!type || (typeof at !== "string" && !(at instanceof Date))) return [];
  const timestamp = new Date(at);
  return Number.isNaN(timestamp.getTime()) ? [] : [{ type, date: scheduleLocalDate(timestamp) }];
}

function publicStatus(request, appointment) {
  const history = Array.isArray(request.history) ? request.history : [];
  const status = requestStatusOf(request);
  const legacyEnd = status === RequestStatus.REJECTED && request.status === RequestStatus.CANCELLED
    ? history.findLast((entry) => !entry?.notification && entry?.status === RequestStatus.CANCELLED
      && (eventType(entry) === PublicRequestEvent.CLOSED || /^indeferida por\b/i.test(entry.notes || ""))) : undefined;
  const documentStage = history.findLast((entry) => entry?.category === RequestHistoryCategory.DOCUMENTS
    && [RequestDocumentHistoryTitle.REVIEWED, RequestDocumentHistoryTitle.REPLACED].includes(entry.title))?.documentStage;
  return {
    protocol: request.protocol,
    status,
    ...(appointment?.kind === ScheduleKind.CAMPAIGN && { appointment }),
    ...(status === RequestStatus.NEW && Object.values(RequestDocumentStage).includes(documentStage) ? { documentStage } : {}),
    events: [
      ...movement(PublicRequestEvent.RECEIVED, request.created_at),
      ...history.flatMap((entry) => movement(entry && entry === legacyEnd ? PublicRequestEvent.REJECTED : eventType(entry), entry?.at)),
    ],
  };
}

export async function getPublicRequestStatus(req, res) {
  const municipalityId = req.query?.municipalityId;
  if (!isUuid(municipalityId)) throw authError(400, "Selecione um município válido.");
  const protocol = normalizeRequestProtocol(req.query?.protocol);
  if (!protocol) throw authError(400, "Informe o protocolo completo, com o número e o ano.");
  const allowed = await consumeAuthLimit(["public-request-status", req.ip || "unknown"], { limit: 60, seconds: lookupWindowSeconds });
  if (!allowed) throw Object.assign(authError(429, "Muitas consultas. Aguarde um minuto e tente novamente."), { retryAfter: lookupWindowSeconds });

  const request = await findPublicRequestStatus(municipalityId, protocol);
  if (!isPubliclyTrackableRequest(request) || !Object.values(RequestStatus).includes(request.status)) {
    throw authError(404, "Solicitação indisponível. Confira o protocolo e o município selecionado.");
  }
  const date = scheduleDate(request.schedule_date);
  let appointment = requestAppointment(request);
  if (date && request.workflow_data?.scheduleOccurrenceKey && !request.workflow_data.scheduleKind) {
    const calendar = await loadScheduleCalendar(pool, municipalityId);
    appointment = requestAppointment(request, buildScheduleOccurrences(calendar.days, calendar.rules, date, date));
  }
  res.set("Cache-Control", "no-store").json(publicStatus(request, appointment));
}
