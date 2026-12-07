import { RequestDocumentStage } from "../../../shared/document-reuse-contract.js";
import { isClosedRequest, needsProcedureAssignment, resolveRequestProcedures } from "../../../shared/request-procedure-contract.js";
import { receptionVisits } from "../../../shared/request-reception-contract.js";
import { scheduleDate } from "../../../shared/schedule-contract.js";
import type { AnyRecord } from "../../types";
import type { ReceptionVisit } from "./process-types";

export function pendingArrivalVisits(request: AnyRecord, requestTypes: AnyRecord[], today: string): ReceptionVisit[] {
  const date = scheduleDate(today);
  const awaitingDocuments = [RequestDocumentStage.PENDING, RequestDocumentStage.CORRECTION].includes(request.documentStage);
  if (!date || isClosedRequest(request) || needsProcedureAssignment(request) || awaitingDocuments) return [];

  const visits: ReceptionVisit[] = receptionVisits(request, resolveRequestProcedures(request, requestTypes));
  return visits.filter(({ animalId, record, schedule }) => animalId && !record?.arrivedAt && scheduleDate(schedule.date) === date);
}
