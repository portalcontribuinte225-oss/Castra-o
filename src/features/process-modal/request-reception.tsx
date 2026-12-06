import { useEffect, useRef, useState, type ReactNode } from "react";
import { Save, UserCheck } from "lucide-react";
import { ProcedureAction, needsProcedureAssignment } from "../../../shared/request-procedure-contract.js";
import { attendanceWeight } from "../../../shared/quick-attendance-contract.js";
import { scheduleDate, scheduleLocalDate } from "../../../shared/schedule-contract.js";
import { Button } from "../../components/button";
import { Input } from "../../components/input";
import type { AnyRecord } from "../../types";
import type { ReceptionVisit, ReceiveAction } from "./process-types";

function enterWeight(weight: string) {
  return weight.replace(".", ",");
}

export function ReceptionFields({ visit, request, readOnly, onSave, children }: {
  visit: ReceptionVisit; request: AnyRecord; readOnly: boolean; onSave: ReceiveAction;
  children: (weight: ReactNode, action: ReactNode) => ReactNode;
}) {
  const [draft, setDraft] = useState<string>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const focusWeight = useRef(false);
  const weightInput = useRef<HTMLInputElement>(null);
  const actionButton = useRef<HTMLButtonElement>(null);
  const name = visit.animal.name || `Animal ${visit.animalIndex + 1}`;
  const arrived = Boolean(visit.record?.arrivedAt);
  const text = draft ?? enterWeight(visit.weight);
  const weight = attendanceWeight(text);
  const today = scheduleDate(visit.schedule.date) === scheduleLocalDate();
  const blocked = !visit.animalId ? "Vincule o cadastro do animal."
    : needsProcedureAssignment(request) ? "Defina o setor e o responsável." : "";

  useEffect(() => {
    if (!focusWeight.current || busy || !arrived) return;
    focusWeight.current = false;
    if (document.activeElement === actionButton.current || document.activeElement === document.body) weightInput.current?.focus();
  }, [arrived, busy]);

  async function save() {
    if (saving.current || (arrived && (!weight || weight === visit.weight))) return;
    const data = { animalIndex: visit.animalIndex, slotKey: visit.slotKey };
    if (!arrived) focusWeight.current = true;
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      const result = arrived
        ? await onSave(request, { action: ProcedureAction.RECORD_WEIGHT, data: { ...data, weight } }, "Peso aferido salvo")
        : await onSave(request, { action: ProcedureAction.REGISTER_ARRIVAL, data }, "Chegada registrada");
      if (result.ok === false) {
        focusWeight.current = false;
        setError(result.message);
      }
      else setDraft(undefined);
    } catch {
      focusWeight.current = false;
      setError("Não foi possível atualizar a recepção. Tente novamente.");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  const editable = !readOnly && today && !blocked;
  const actionLabel = arrived ? `Salvar peso de ${name}` : `Registrar chegada de ${name}`;
  const action = editable && <Button ref={actionButton} variant="icon" title={actionLabel} aria-label={actionLabel} aria-busy={busy || undefined}
    disabled={busy || (arrived && (!weight || weight === visit.weight))} onClick={() => void save()}>
    {arrived ? <Save size={18} aria-hidden="true" /> : <UserCheck size={18} aria-hidden="true" />}
  </Button>;

  return children(<>
    {editable && arrived ? <Input ref={weightInput} className="tw:max-w-24" aria-label={`Peso aferido de ${name} em kg`} value={text}
      inputMode="decimal" maxLength={12} disabled={busy} onChange={(event) => setDraft(event.target.value)}
      onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void save(); } }} />
      : <span>{visit.weight ? enterWeight(visit.weight) : "—"}</span>}
    {blocked && today && !readOnly && <small className="tw:block">{blocked}</small>}
    {error && <span className="field-error-message" role="alert">{error}</span>}
  </>, action);
}
