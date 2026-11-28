import { RequestStatus, RequestTag } from "../../../shared/request-contract.js";
import type { AnyRecord } from "../../types";
import { requestHasTag } from "../../domain";

export enum RequestStage {
  INBOX = "inbox",
  ANALYSIS = "analysis",
  SCHEDULED = "scheduled",
  RESCHEDULED = "rescheduled",
  DONE = "done",
  CANCELED = "canceled",
  REJECTED = "rejected",
}

export const requestStageOrder: RequestStage[] = [
  RequestStage.INBOX,
  RequestStage.ANALYSIS,
  RequestStage.SCHEDULED,
  RequestStage.RESCHEDULED,
  RequestStage.DONE,
  RequestStage.CANCELED,
  RequestStage.REJECTED,
];

export const requestStageLabels: Record<RequestStage, string> = {
  [RequestStage.INBOX]: "Novas",
  [RequestStage.ANALYSIS]: "Em análise",
  [RequestStage.SCHEDULED]: "Agendadas",
  [RequestStage.RESCHEDULED]: "Reagendadas",
  [RequestStage.DONE]: "Realizadas",
  [RequestStage.CANCELED]: "Canceladas",
  [RequestStage.REJECTED]: "Indeferidas",
};

export const requestStageOptions: { value: RequestStage; label: string }[] = requestStageOrder.map((stage) => ({
  value: stage,
  label: requestStageLabels[stage],
}));

// Expects a normalized request.
export function getRequestStage(request: AnyRecord = {}): RequestStage {
  switch (request.status) {
    case RequestStatus.SCHEDULED:
      return requestHasTag(request, RequestTag.RESCHEDULED) ? RequestStage.RESCHEDULED : RequestStage.SCHEDULED;
    case RequestStatus.COMPLETED:
      return RequestStage.DONE;
    case RequestStatus.CANCELLED:
      return RequestStage.CANCELED;
    case RequestStatus.REJECTED:
      return RequestStage.REJECTED;
    case RequestStatus.NEW:
    default:
      return requestHasTag(request, RequestTag.ASSIGNED) ? RequestStage.ANALYSIS : RequestStage.INBOX;
  }
}
