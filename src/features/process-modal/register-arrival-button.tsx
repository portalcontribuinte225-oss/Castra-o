import { useRef, useState } from "react";
import type { MouseEvent } from "react";
import { UserCheck } from "lucide-react";
import { RequestDocumentStage } from "../../../shared/document-reuse-contract.js";
import { ProcedureAction, isClosedRequest, needsProcedureAssignment, resolveRequestProcedures } from "../../../shared/request-procedure-contract.js";
import { receptionVisits } from "../../../shared/request-reception-contract.js";
import { scheduleDate } from "../../../shared/schedule-contract.js";
import { Button } from "../../components/button";
import type { AnyRecord } from "../../types";
import type { ReceiveAction, ReceptionVisit } from "./process-types";

export function RegisterArrivalButton({ request, requestTypes, today, onChooseVisit, onSave, onError }: {
  request: AnyRecord; requestTypes: AnyRecord[]; today: string;
  onChooseVisit: () => void; onSave: ReceiveAction; onError: (message: string) => void;
}) {
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const awaitingDocuments = [RequestDocumentStage.PENDING, RequestDocumentStage.CORRECTION].includes(request.documentStage);
  if (isClosedRequest(request) || needsProcedureAssignment(request) || awaitingDocuments) return null;

  const date = scheduleDate(today);
  const visits: ReceptionVisit[] = receptionVisits(request, resolveRequestProcedures(request, requestTypes));
  const pending = visits.filter(({ animalId, record, schedule }) => animalId && !record?.arrivedAt && scheduleDate(schedule.date) === date);
  if (!pending.length) return null;

  async function registerArrival(event: MouseEvent<HTMLButtonElement>) {
    event.stopPropagation();
    if (saving.current) return;
    if (pending.length > 1) {
      onChooseVisit();
      return;
    }
    const { animalIndex, slotKey } = pending[0];
    saving.current = true;
    setBusy(true);
    try {
      const result = await onSave(request, { action: ProcedureAction.REGISTER_ARRIVAL, data: { animalIndex, slotKey } }, "Chegada registrada");
      if (result.ok === false) onError(result.message);
    } catch {
      onError("Tente novamente.");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return <Button variant="icon" title="Registrar chegada" aria-label="Registrar chegada"
    aria-haspopup={pending.length > 1 ? "dialog" : undefined} aria-disabled={busy || undefined} onClick={registerArrival}>
    <UserCheck size={18} aria-hidden="true" />
  </Button>;
}
