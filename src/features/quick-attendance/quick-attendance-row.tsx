import { FileText, Plus, X } from "lucide-react";
import { useId } from "react";
import { MAX_MICROCHIP_LENGTH, MICROCHIP_FORMAT_MESSAGE, isValidMicrochip, normalizeChip } from "../../../shared/animal-contract.js";
import { DOSE_UNITS, DoseUnit, MEDICATION_DECIMAL_MAX_LENGTH, positiveMedicationDecimal } from "../../../shared/medication-settings-contract.js";
import { MAX_ATTENDANCE_MEDICATIONS } from "../../../shared/quick-attendance-contract.js";
import { Button } from "../../components/button";
import { Input, fieldControlStyle } from "../../components/input";
import { MultiSelectDropdown } from "../../components/multi-select-dropdown";
import { doseEvaluationMessage } from "../medication-settings/medication-draft";
import type { MedicationUnit } from "../medication-settings/medication-types";
import { changeQuickProcedures, editMedicationDose, medicationValue, quickMedications, quickVisit, requestVersion, reviewQuickDraft } from "./quick-attendance-model";
import type { MedicationDraft, QuickDraft, QuickOptions, QuickRow, QuickVisit } from "./quick-attendance-model";

export const PROCEDURE_DATA_COLUMNS = ["Animal", "Procedimento", "Peso (kg)", "Número do microchip", "Ações"] as const;
const columnCount = PROCEDURE_DATA_COLUMNS.length + 1;

interface Props {
  row: QuickRow;
  draft: QuickDraft;
  options: QuickOptions;
  selected: boolean;
  busy: boolean;
  error?: string;
  onSelect: (checked: boolean) => void;
  onChange: (draft: QuickDraft) => void;
  onOpen: () => void;
  issuingPrescription?: boolean;
  onIssuePrescription?: (visit: QuickVisit) => void;
}

function emptyMedication(): MedicationDraft {
  return { id: crypto.randomUUID(), medicationId: "", manual: false, quantity: "", unit: "", review: false };
}

export function QuickAttendanceRow({ row, draft, options, selected, busy, error, onSelect, onChange, onOpen, issuingPrescription, onIssuePrescription }: Props) {
  const fieldHintPrefix = useId();
  const name = row.animal.name || `Animal ${row.animalIndex + 1}`;
  const stale = draft.requestVersion !== requestVersion(row.request);
  const disabled = busy || stale || Boolean(row.blocked);
  const entries = quickMedications(row, draft, options);
  const chip = row.animal.confirmedMicrochip || draft.microchip;
  const invalidChip = Boolean(chip && !isValidMicrochip(chip));
  const exceedsLimit = entries.length > MAX_ATTENDANCE_MEDICATIONS;
  const visit = quickVisit(row, draft, options);

  function patchMedication(item: MedicationDraft, patch: Partial<MedicationDraft>) {
    const previous = draft.medications.find(({ id }) => id === item.id);
    const next = { ...item, ...patch };
    onChange({ ...draft, medications: previous ? draft.medications.map((entry) => entry.id === item.id ? next : entry) : [...draft.medications, next] });
  }

  function removeMedication(item: MedicationDraft) {
    onChange({ ...draft, medications: draft.medications.filter(({ id }) => id !== item.id),
      dismissed: item.routine ? [...draft.dismissed, item.medicationId] : draft.dismissed });
  }

  return <tbody>
    <tr>
      <td><div className="data-grid-identity">
        <input type="checkbox" checked={selected} onChange={(event) => onSelect(event.target.checked)}
          disabled={disabled || !visit} aria-label={`Selecionar ${name} para finalizar`} />
        <button type="button" className="data-grid-link" onClick={onOpen} disabled={busy} aria-label={`Abrir solicitação #${row.request.protocol}`}>#{row.request.protocol}</button>
      </div></td>
      <td><strong>{name}</strong></td>
      <td><MultiSelectDropdown label={`Procedimentos de ${name}`} emptyText="Nenhum procedimento agendado" placeholder="Selecione" disabled={disabled} floatingPanel
        items={row.procedures.map(({ requestTypeId: id, name: label }) => ({ id, label }))} selectedIds={draft.requestTypeIds}
        onChange={(ids) => onChange(changeQuickProcedures(row, draft, ids))} /></td>
      <td><span title={stale ? "Peso atual na recepção" : "Peso aferido na recepção"}>{row.weight.replace(".", ",")}</span></td>
      <td><Input aria-label={`Número do microchip de ${name}`} value={chip} maxLength={MAX_MICROCHIP_LENGTH} disabled={disabled}
        readOnly={Boolean(row.animal.confirmedMicrochip)} title={row.animal.confirmedMicrochip ? "Microchip confirmado no cadastro" : undefined}
        aria-invalid={invalidChip || undefined} aria-describedby={invalidChip ? `${fieldHintPrefix}-chip` : undefined}
        onChange={(event) => onChange({ ...draft, microchip: normalizeChip(event.target.value) })} />
        {invalidChip && <span id={`${fieldHintPrefix}-chip`} className="field-error-message">{MICROCHIP_FORMAT_MESSAGE}</span>}
      </td>
      <td><div className="data-grid-actions quick-attendance-actions">
        <Button variant="icon" title="Adicionar medicamento" aria-label={`Adicionar medicamento para ${name}`}
          disabled={disabled || !options.medications.length || entries.length >= MAX_ATTENDANCE_MEDICATIONS}
          onClick={() => onChange({ ...draft, medications: [...draft.medications, emptyMedication()] })}><Plus size={16} aria-hidden="true" /></Button>
        {onIssuePrescription && <Button variant="icon" title="Emitir receita" aria-label={`Emitir receita de ${name}`}
          disabled={disabled || issuingPrescription || !visit}
          onClick={() => { if (visit) onIssuePrescription(visit); }}><FileText size={17} aria-hidden="true" /></Button>}
      </div></td>
    </tr>
    {entries.length > 0 && <tr className="quick-attendance-medications"><td colSpan={columnCount}>
      <div className="quick-attendance-medication-list" role="region" aria-label={`Medicamentos de ${name}`}>
        <span className="tw:font-medium">Medicamentos</span>
        {entries.map((item, index) => {
          const dose = medicationValue(row, draft, item, options);
          const { medication, quantity, unit, suggestion, requiresReview, catalogChanged, calculation } = dose;
          const label = medication?.name || `Medicamento ${index + 1}`;
          const inputUnit = unit || DoseUnit.VOLUME;
          const unitLocked = item.unitLocked || Boolean(suggestion);
          const invalidQuantity = Boolean(quantity && !positiveMedicationDecimal(quantity));
          const hint = invalidQuantity ? "Informe uma dose válida." : calculation && !suggestion ? doseEvaluationMessage(calculation) : "";
          const hintId = `${fieldHintPrefix}-dose-${index}`;
          return <div className="quick-attendance-medication" key={item.id}>
            <div className="quick-attendance-medication-controls">
              {item.routine && medication ? <span className="tw:font-medium">{label}</span> :
                <select className={`${fieldControlStyle} quick-attendance-medication-select`} aria-label={`${label} de ${name}`} value={item.medicationId} disabled={disabled}
                  onChange={(event) => patchMedication(item, { medicationId: event.target.value, manual: false, quantity: "", unit: "", unitLocked: false, review: false, reviewedMedicationVersion: undefined })}>
                  <option value="">Selecione</option>
                  {options.medications.filter(({ id }) => !entries.some((entry) => entry !== item && entry.medicationId === id)).map(({ id, name }) =>
                    <option key={id} value={id}>{name}</option>)}
                  {item.medicationId && !medication && <option value={item.medicationId}>Medicamento indisponível</option>}
                </select>}
              {medication && <>
                <Input className="quick-attendance-medication-dose" value={quantity.replace(".", ",")}
                  aria-label={`Dose de ${label} para ${name}${unitLocked ? ` em ${inputUnit}` : ""}`}
                  aria-describedby={hint ? hintId : undefined} aria-invalid={invalidQuantity || requiresReview || undefined}
                  autoComplete="off" inputMode="decimal" maxLength={MEDICATION_DECIMAL_MAX_LENGTH} disabled={disabled}
                  onFocus={(event) => { if (!item.manual && suggestion) event.currentTarget.select(); }}
                  onChange={(event) => patchMedication(item, editMedicationDose(item, dose, { quantity: event.target.value }))} />
                {unitLocked ? <span className="tw:text-ui-muted">{inputUnit}</span>
                : <select className={`${fieldControlStyle} quick-attendance-medication-unit`} aria-label={`Unidade de ${label} para ${name}`} value={inputUnit} disabled={disabled}
                  onChange={(event) => patchMedication(item, editMedicationDose(item, dose, { unit: event.target.value as MedicationUnit }))}>
                  {DOSE_UNITS.map((value) => <option key={value} value={value}>{value}</option>)}
                </select>}
              </>}
              <Button variant="iconDanger" title="Remover medicamento" aria-label={`Remover ${label} de ${name}`} disabled={disabled}
                onClick={() => removeMedication(item)}><X size={14} aria-hidden="true" /></Button>
            </div>
            {medication && hint && <span id={hintId} className="field-error-message">{hint}</span>}
            {medication && requiresReview && <Button variant="outline" disabled={disabled || !quantity || !unit || invalidQuantity}
              title={catalogChanged ? "O cadastro do medicamento mudou" : "O peso aferido mudou"}
              onClick={() => patchMedication(item, { review: false, reviewedMedicationVersion: medication.version })}>Confirmar dose manual</Button>}
          </div>;
        })}
      </div>
    </td></tr>}
    {(row.blocked || stale || error || exceedsLimit) && <tr className="quick-attendance-feedback"><td colSpan={columnCount}>
      {row.blocked && <p className="tw:m-0 tw:text-ui-muted">{row.blocked}</p>}
      {stale && <div className="data-grid-actions"><span role="status">A solicitação mudou. Revise a versão atual.</span>
        <Button variant="outline" disabled={busy} onClick={() => onChange(reviewQuickDraft(row, draft))}>Revisar versão atual</Button></div>}
      {exceedsLimit && <p className="field-error-message" role="alert">Revise os medicamentos. O atendimento aceita até {MAX_ATTENDANCE_MEDICATIONS} itens.</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </td></tr>}
  </tbody>;
}
