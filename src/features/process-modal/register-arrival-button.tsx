import { useRef, useState } from "react";
import type { MouseEvent } from "react";
import { UserCheck } from "lucide-react";
import { receptionIntake } from "../../../shared/request-reception-contract.js";
import { ProcedureAction } from "../../../shared/request-procedure-contract.js";
import { Button } from "../../components/button";
import type { AnyRecord } from "../../types";
import type { ReceiveAction } from "./process-types";
import { pendingArrivalVisits } from "./request-arrival";

export function RegisterArrivalButton({ request, requestTypes, today, onChooseVisit, onSave, onError }: {
  request: AnyRecord; requestTypes: AnyRecord[]; today: string;
  onChooseVisit: () => void; onSave: ReceiveAction; onError: (message: string) => void;
}) {
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const pending = pendingArrivalVisits(request, requestTypes, today);
  if (!pending.length) return null;
  const intake = receptionIntake(request);
  const openReception = pending.length > 1 || Boolean(intake && !intake.checkedAt);

  async function registerArrival(event: MouseEvent<HTMLButtonElement>) {
    event.stopPropagation();
    if (saving.current) return;
    if (openReception) {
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
    aria-haspopup={openReception ? "dialog" : undefined} aria-disabled={busy || undefined} onClick={registerArrival}>
    <UserCheck size={18} aria-hidden="true" />
  </Button>;
}
