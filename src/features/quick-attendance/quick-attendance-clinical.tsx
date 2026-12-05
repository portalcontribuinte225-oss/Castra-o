import { useState } from "react";
import { MAX_HEALTH_TEXT, ProcedureAction, animalPrescriptionRecords, resolveRequestProcedures } from "../../../shared/request-procedure-contract.js";
import { Button } from "../../components/button";
import { configTextareaStyle } from "../../components/ui";
import type { AnyRecord } from "../../types";
import { ProcessDialog } from "../process-modal/process-dialog";
import { PrescriptionDialog } from "../process-modal/prescription-dialog";
import type { ProcedureOperation, ReceiveAction } from "../process-modal/process-types";
import type { QuickRow } from "./quick-attendance-model";

export function QuickAttendanceClinical({ row, requestTypes, municipality, professional, canIssuePrescription, onSave, onClose }: {
  row: QuickRow; requestTypes: AnyRecord[]; municipality: AnyRecord | null; professional: { name: string; registry?: string };
  canIssuePrescription: boolean; onSave: ReceiveAction; onClose: () => void;
}) {
  const workflow = row.request.workflow_data || row.request.workflowData;
  const primary = row.animalIndex === 0;
  const initial = { doencas: String(row.animal.doencas ?? row.animal.conditions ?? (primary ? workflow?.doencas : "") ?? ""),
    alergias: String(row.animal.alergias ?? row.animal.allergies ?? (primary ? workflow?.alergias : "") ?? "") };
  const [health, setHealth] = useState(initial);
  const [recipe, setRecipe] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(operation: ProcedureOperation, title: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await onSave(row.request, operation, title);
      if (result.ok === false) setError(result.message);
      else onClose();
    } catch {
      setError("Não foi possível salvar os dados do atendimento. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  if (recipe) return <PrescriptionDialog request={row.request} animals={resolveRequestProcedures(row.request, requestTypes)} municipality={municipality}
    defaultProfessionalName={professional.name} defaultProfessionalRegistry={professional.registry} onlyAnimalIndex={row.animalIndex}
    readOnly={!canIssuePrescription} busy={busy} submitError={error} onClose={onClose}
    onSave={(prescriptions) => void save({ action: ProcedureAction.PRESCRIPTION, data: { prescriptions } }, "Receita salva")} />;

  const dirty = health.doencas.trim() !== initial.doencas.trim() || health.alergias.trim() !== initial.alergias.trim();
  return <ProcessDialog title={`Saúde · ${row.animal.name || `Animal ${row.animalIndex + 1}`}`} busy={busy} onClose={onClose} actions={<>
    {(canIssuePrescription || animalPrescriptionRecords(row.animal).length > 0) && <Button variant="outline" disabled={busy || dirty} onClick={() => setRecipe(true)}>
      {canIssuePrescription ? "Receita" : "Ver receita"}
    </Button>}
    <Button disabled={busy || !dirty} onClick={() => void save({ action: ProcedureAction.SAVE, data: { results: [], health: [{ animalIndex: row.animalIndex, ...health }] } }, "Dados de saúde salvos")}>
      Salvar saúde
    </Button>
  </>}>
    <label className="prm-field"><span>Doenças preexistentes</span><textarea data-ui-input="" className={configTextareaStyle} disabled={busy} maxLength={MAX_HEALTH_TEXT}
      value={health.doencas} onChange={(event) => setHealth({ ...health, doencas: event.target.value })} /></label>
    <label className="prm-field"><span>Alergias conhecidas</span><textarea data-ui-input="" className={configTextareaStyle} disabled={busy} maxLength={MAX_HEALTH_TEXT}
      value={health.alergias} onChange={(event) => setHealth({ ...health, alergias: event.target.value })} /></label>
    {error && <p className="form-error" role="alert">{error}</p>}
  </ProcessDialog>;
}
