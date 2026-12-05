import { useState } from "react";
import { ProcedureAction, isClosedRequest, needsProcedureAssignment, resolveRequestProcedures, distinctProcedureSchedules } from "../../../shared/request-procedure-contract.js";
import { RequestStatus, isProcedureRequest } from "../../../shared/request-contract.js";
import { RequestDocumentStage } from "../../../shared/document-reuse-contract.js";
import { receptionVisits } from "../../../shared/request-reception-contract.js";
import { procedureGroupScheduleSelection, scheduleDate, scheduleLocalDate } from "../../../shared/schedule-contract.js";
import { Button } from "../../components/button";
import type { AnyRecord } from "../../types";
import type { ReceiveAction, ReceptionVisit } from "./process-types";
import { ReceptionFields } from "./request-reception";

export function RequestReceptionCell({ request, requestTypes, todayOnly, onOpen, onSave }: {
  request: AnyRecord; requestTypes: AnyRecord[]; todayOnly: boolean; onOpen: () => void; onSave: ReceiveAction;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (isClosedRequest(request) || !isProcedureRequest(request.request_type || request.type)) return <>—</>;
  const animals = resolveRequestProcedures(request, requestTypes);
  const today = scheduleLocalDate();
  const visits: ReceptionVisit[] = receptionVisits(request, animals).filter(({ schedule }) => scheduleDate(schedule.date) === today);
  if (todayOnly && visits.length) {
    const forms = visits.map((visit) => <div key={`${visit.animalIndex}:${visit.slotKey}`}>
      {visits.length > 1 && <strong>{visit.animal.name || `Animal ${visit.animalIndex + 1}`}</strong>}
      <ReceptionFields visit={visit} request={request} onSave={onSave} />
    </div>);
    return visits.length === 1 ? <>{forms}</> : <details><summary>Recepção ({visits.length})</summary><div className="tw:grid tw:gap-3 tw:py-2">{forms}</div></details>;
  }
  if (request.status !== RequestStatus.NEW) return <>—</>;
  const selection = procedureGroupScheduleSelection(distinctProcedureSchedules(animals));
  const waitingForDocuments = [RequestDocumentStage.PENDING, RequestDocumentStage.CORRECTION].includes(request.documentStage);
  const canConfirm = selection && selection.date >= today && !waitingForDocuments && !needsProcedureAssignment(request)
    && animals.length && animals.every((animal) => animal.procedures.length);

  async function confirm() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await onSave(request, { action: ProcedureAction.CONFIRM_SCHEDULE }, "Agendamento confirmado");
      if (result.ok === false) setError(result.message);
    } catch {
      setError("Não foi possível confirmar a agenda. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="tw:grid tw:justify-items-start tw:gap-1">
    {canConfirm ? <Button variant="outline" disabled={busy} onClick={() => void confirm()}>Confirmar agenda</Button>
      : <button type="button" className="data-grid-link" onClick={onOpen}>{waitingForDocuments ? "Analisar documentos" : "Revisar solicitação"}</button>}
    {error && <span className="field-error-message" role="alert">{error}</span>}
  </div>;
}
