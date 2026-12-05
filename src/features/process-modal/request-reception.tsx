import { useRef, useState } from "react";
import { ProcedureAction, needsProcedureAssignment } from "../../../shared/request-procedure-contract.js";
import { attendanceWeight } from "../../../shared/quick-attendance-contract.js";
import { displayScheduleDate, scheduleDate, scheduleLocalDate } from "../../../shared/schedule-contract.js";
import { Button } from "../../components/button";
import { Input } from "../../components/input";
import type { AnyRecord } from "../../types";
import type { ReceptionVisit, ReceiveAction } from "./process-types";

function enterWeight(weight: string) {
  return weight.replace(".", ",");
}

export function ReceptionFields({ visit, request, readOnly, onSave }: {
  visit: ReceptionVisit; request: AnyRecord; readOnly?: boolean; onSave: ReceiveAction;
}) {
  const [draft, setDraft] = useState<string>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const name = visit.animal.name || `Animal ${visit.animalIndex + 1}`;
  const arrived = Boolean(visit.record?.arrivedAt);
  const text = draft ?? enterWeight(visit.weight);
  const weight = attendanceWeight(text);
  const today = scheduleDate(visit.schedule.date) === scheduleLocalDate();
  const blocked = !visit.animalId ? "Vincule o cadastro do animal."
    : needsProcedureAssignment(request) ? "Defina o setor e o responsável." : "";

  async function save() {
    if (saving.current || (arrived && (!weight || weight === visit.weight))) return;
    const data = { animalIndex: visit.animalIndex, slotKey: visit.slotKey };
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      const result = arrived
        ? await onSave(request, { action: ProcedureAction.RECORD_WEIGHT, data: { ...data, weight } }, "Peso aferido salvo")
        : await onSave(request, { action: ProcedureAction.REGISTER_ARRIVAL, data }, "Chegada registrada");
      if (result.ok === false) setError(result.message);
      else setDraft(undefined);
    } catch {
      setError("Não foi possível atualizar a recepção. Tente novamente.");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return <div className="tw:grid tw:gap-1">
    <small className="tw:text-ui-muted">{[displayScheduleDate(visit.schedule.date), visit.schedule.slotTime, visit.schedule.locationName].filter(Boolean).join(" · ")}</small>
    {arrived && <span className="tw:text-ui-accent-strong">{visit.weight ? "Pronto para procedimento" : "Chegou · aguardando pesagem"}</span>}
    {blocked && today && !readOnly && <small>{blocked}</small>}
    {!readOnly && today && !blocked && (arrived ?
      <div className="data-grid-actions">
        <Input className="tw:max-w-24" aria-label={`Peso aferido de ${name} em kg`} placeholder="Peso (kg)" value={text} inputMode="decimal" maxLength={12} disabled={busy}
          onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void save(); } }} />
        <Button variant="outline" disabled={busy || !weight || weight === visit.weight} onClick={() => void save()}>Salvar peso</Button>
      </div> : <Button variant="outline" className="tw:justify-self-start" disabled={busy} onClick={() => void save()} aria-label={`Registrar chegada de ${name}`}>
        {busy ? "Registrando…" : "Registrar chegada"}
      </Button>)}
    {(readOnly || !today) && visit.weight && <span>{enterWeight(visit.weight)} kg</span>}
    {error && <span className="field-error-message" role="alert">{error}</span>}
  </div>;
}
