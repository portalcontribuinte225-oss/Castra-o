import { X } from "lucide-react";
import { useId } from "react";
import { DOSE_UNITS, DoseUnit, MEDICATION_DECIMAL_MAX_LENGTH } from "../../../shared/medication-settings-contract.js";
import { MAX_ATTENDANCE_MEDICATIONS } from "../../../shared/quick-attendance-contract.js";
import { Button } from "../../components/button";
import { Input, fieldControlStyle } from "../../components/input";
import { doseEvaluationMessage } from "../medication-settings/medication-draft";
import type { MedicationUnit } from "../medication-settings/medication-types";
import { editMedicationDose, medicationValue, quickMedications } from "./quick-attendance-model";
import type { MedicationDraft, QuickDraft, QuickOptions, QuickRow } from "./quick-attendance-model";

export interface QuickMedicationEditorProps {
  name: string;
  row: QuickRow;
  draft: QuickDraft;
  options: QuickOptions;
  disabled: boolean;
  onChange: (draft: QuickDraft) => void;
}

export function QuickMedicationEditor({ name, row, draft, options, disabled, onChange }: QuickMedicationEditorProps) {
  const hintPrefix = useId();
  const entries = quickMedications(row, draft, options);
  const available = options.medications.filter(({ id }) => !entries.some(({ medicationId }) => medicationId === id));

  function patchMedication(item: MedicationDraft, patch: Partial<MedicationDraft>) {
    const next = { ...item, ...patch };
    const stored = draft.medications.some(({ id }) => id === item.id);
    onChange({ ...draft, medications: stored ? draft.medications.map((entry) => entry.id === item.id ? next : entry) : [...draft.medications, next] });
  }

  function removeMedication(item: MedicationDraft) {
    onChange({ ...draft, medications: draft.medications.filter(({ id }) => id !== item.id),
      dismissed: item.routine ? [...draft.dismissed, item.medicationId] : draft.dismissed });
  }

  function addMedication(medicationId: string) {
    if (!available.some(({ id }) => id === medicationId) || entries.length >= MAX_ATTENDANCE_MEDICATIONS) return;
    onChange({ ...draft, medications: [...draft.medications, {
      id: crypto.randomUUID(), medicationId, manual: false, quantity: "", unit: "", review: false,
    }] });
  }

  return <>
    <div className="quick-medication-panel-body">
      {entries.length ? <ul className="quick-medication-list">
        {entries.map((item, index) => {
          const dose = medicationValue(row, draft, item, options);
          const { medication, quantity, normalizedQuantity, unit, suggestion, requiresReview, catalogChanged, calculation } = dose;
          const label = medication?.name || "Medicamento indisponível";
          const inputUnit = unit || DoseUnit.VOLUME;
          const unitLocked = item.unitLocked || Boolean(suggestion);
          const invalidQuantity = Boolean(quantity && !normalizedQuantity);
          const hint = invalidQuantity ? "Informe uma dose válida." : calculation && !suggestion ? doseEvaluationMessage(calculation) : "";
          const hintId = `${hintPrefix}-${index}`;
          return <li className="quick-medication-item" key={item.id}>
            <div className="quick-medication-item-controls">
              <strong>{label}</strong>
              {medication && <div className="quick-medication-dose-fields">
                <Input className="quick-medication-dose" value={quantity.replace(".", ",")}
                  aria-label={`Dose de ${label} para ${name}${unitLocked ? ` em ${inputUnit}` : ""}`}
                  aria-describedby={hint ? hintId : undefined} aria-invalid={invalidQuantity || requiresReview || undefined}
                  autoComplete="off" inputMode="decimal" maxLength={MEDICATION_DECIMAL_MAX_LENGTH} disabled={disabled}
                  onFocus={(event) => { if (!item.manual && suggestion) event.currentTarget.select(); }}
                  onChange={(event) => patchMedication(item, editMedicationDose(item, dose, { quantity: event.target.value }))} />
                {unitLocked ? <span className="tw:text-ui-muted">{inputUnit}</span>
                : <select className={`${fieldControlStyle} quick-medication-unit`} aria-label={`Unidade de ${label} para ${name}`} value={inputUnit} disabled={disabled}
                  onChange={(event) => patchMedication(item, editMedicationDose(item, dose, { unit: event.target.value as MedicationUnit }))}>
                  {DOSE_UNITS.map((value) => <option key={value} value={value}>{value}</option>)}
                </select>}
              </div>}
              <Button variant="iconDanger" title="Remover medicamento" aria-label={`Remover ${label} de ${name}`} disabled={disabled}
                onClick={(event) => {
                  const current = event.currentTarget.closest("li");
                  const sibling = current?.nextElementSibling ?? current?.previousElementSibling;
                  const next = sibling?.querySelector<HTMLElement>("input") ?? event.currentTarget.closest("[role=dialog]")?.querySelector<HTMLElement>("[data-ui-close-button]");
                  next?.focus({ preventScroll: true });
                  removeMedication(item);
                }}><X size={16} aria-hidden="true" /></Button>
            </div>
            {medication && hint && <span id={hintId} className="field-error-message">{hint}</span>}
            {medication && requiresReview && <Button variant="outline" disabled={disabled || !normalizedQuantity || !unit}
              title={catalogChanged ? "O cadastro do medicamento mudou" : "O peso aferido mudou"}
              onClick={() => patchMedication(item, { review: false, reviewedMedicationVersion: medication.version })}>Confirmar dose manual</Button>}
          </li>;
        })}
      </ul> : <p className="tw:m-0 tw:text-sm tw:text-ui-muted">
        {options.medications.length ? "Nenhum medicamento selecionado." : "Nenhum medicamento cadastrado."}
      </p>}
    </div>
    {options.medications.length > 0 && <div className="quick-medication-panel-footer">
      <select className={fieldControlStyle} aria-label={`Adicionar medicamento para ${name}`} value=""
        disabled={disabled || !available.length || entries.length >= MAX_ATTENDANCE_MEDICATIONS}
        onChange={(event) => addMedication(event.target.value)}>
        <option value="">Adicionar medicamento</option>
        {available.map(({ id, name: medicationName }) => <option key={id} value={id}>{medicationName}</option>)}
      </select>
    </div>}
  </>;
}
