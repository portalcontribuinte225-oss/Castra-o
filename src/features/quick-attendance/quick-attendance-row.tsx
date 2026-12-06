import { ClipboardPlus, Plus, X } from "lucide-react";
import { useRef } from "react";
import { DOSE_UNITS, DoseUnit, MEDICATION_DECIMAL_MAX_LENGTH } from "../../../shared/medication-settings-contract.js";
import { MAX_ATTENDANCE_MEDICATIONS, medicationMatchesAnimal } from "../../../shared/quick-attendance-contract.js";
import { Button } from "../../components/button";
import { Input, fieldControlStyle } from "../../components/input";
import { MultiSelectDropdown } from "../../components/multi-select-dropdown";
import { doseEvaluationMessage } from "../medication-settings/medication-draft";
import type { MedicationUnit } from "../medication-settings/medication-types";
import { chipSelected, medicationValue, quickMedications, quickVisit, requestVersion, reviewQuickDraft, selectedQuickProcedures } from "./quick-attendance-model";
import type { MedicationDraft, QuickDraft, QuickOptions, QuickRow } from "./quick-attendance-model";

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
  onClinicalDetails: () => void;
}

function emptyMedication(medicationId = ""): MedicationDraft {
  return { id: crypto.randomUUID(), medicationId, manual: false, quantity: "", unit: "", review: false };
}

export function QuickAttendanceRow({ row, draft, options, selected, busy, error, onSelect, onChange, onOpen, onClinicalDetails }: Props) {
  const doseToFocus = useRef("");
  const name = row.animal.name || `Animal ${row.animalIndex + 1}`;
  const stale = draft.requestVersion !== requestVersion(row.request);
  const disabled = busy || stale || Boolean(row.blocked);
  const entries = quickMedications(row, draft, options);
  const selectedProcedures = selectedQuickProcedures(row, draft);
  const showAnesthesia = selectedProcedures.length > 0
    && !selectedProcedures.some(({ name }) => /^castra[çc][ãa]o$/i.test(name.trim()));
  const anesthesia = showAnesthesia ? options.medications.filter((medication) => medication.anesthesia
    && medicationMatchesAnimal(medication, row.animal, options) && !entries.some(({ medicationId }) => medicationId === medication.id)) : [];
  const exceedsLimit = entries.length > MAX_ATTENDANCE_MEDICATIONS;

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
          disabled={disabled || !quickVisit(row, draft, options)} aria-label={`Selecionar ${name} para finalizar`} />
        <button type="button" className="data-grid-link" onClick={onOpen} disabled={busy} aria-label={`Abrir solicitação #${row.request.protocol}`}>#{row.request.protocol}</button>
      </div></td>
      <td><strong>{name}</strong></td>
      <td><MultiSelectDropdown label={`Procedimentos de ${name}`} emptyText="Nenhum procedimento agendado" placeholder="Selecione" disabled={disabled} floatingPanel
        items={row.procedures.map(({ requestTypeId: id, name: label }) => ({ id, label }))}
        selectedIds={selectedProcedures.map(({ requestTypeId }) => requestTypeId)} onChange={(requestTypeIds) => onChange({ ...draft, requestTypeIds })} /></td>
      <td><span title={stale ? "Peso atual na recepção" : "Peso aferido na recepção"}>{row.weight.replace(".", ",")}</span></td>
      <td>{chipSelected(row, draft) ? <Input aria-label={`Número do microchip de ${name}`} value={draft.microchip} maxLength={32} disabled={disabled}
        onChange={(event) => onChange({ ...draft, microchip: event.target.value.toUpperCase() })} /> : "—"}</td>
      <td><div className="data-grid-actions quick-attendance-actions">
        {anesthesia.length > 0 && <Button variant="outline" disabled={disabled || entries.length + anesthesia.length > MAX_ATTENDANCE_MEDICATIONS}
          onClick={() => onChange({ ...draft, medications: [...draft.medications, ...anesthesia.map(({ id }) => emptyMedication(id))] })}>Anestesia</Button>}
        <Button variant="icon" title="Adicionar medicamento" aria-label={`Adicionar medicamento para ${name}`}
          disabled={disabled || !options.medications.length || entries.length >= MAX_ATTENDANCE_MEDICATIONS}
          onClick={() => onChange({ ...draft, medications: [...draft.medications, emptyMedication()] })}><Plus size={16} aria-hidden="true" /></Button>
        <Button variant="icon" title="Saúde e receita" aria-label={`Saúde e receita de ${name}`} disabled={disabled}
          onClick={onClinicalDetails}><ClipboardPlus size={17} aria-hidden="true" /></Button>
      </div></td>
    </tr>
    {entries.length > 0 && <tr className="quick-attendance-medications"><td colSpan={columnCount}>
      <div className="quick-attendance-medication-list" role="region" tabIndex={0} aria-label={`Medicamentos de ${name}`}>
        <span className="tw:font-medium">Medicamentos</span>
        {entries.map((item, index) => {
          const dose = medicationValue(row, draft, item, options);
          const { medication, quantity, unit, requiresReview, exceedsMaximum, catalogChanged, calculation } = dose;
          const label = medication?.name || `Medicamento ${index + 1}`;
          const edit = { manual: true, quantity, unit: unit || DoseUnit.VOLUME, reviewedMedicationVersion: medication?.version };
          return <div className="quick-attendance-medication" key={item.id}>
            {item.routine && medication ? <span className="tw:font-medium">{label}</span> :
              <select className={`${fieldControlStyle} quick-attendance-medication-select`} aria-label={`${label} de ${name}`} value={item.medicationId} disabled={disabled}
                onChange={(event) => patchMedication(item, { medicationId: event.target.value, manual: false, quantity: "", unit: "", review: false, reviewedMedicationVersion: undefined })}>
                <option value="">Selecione</option>
                {options.medications.filter(({ id }) => !entries.some((entry) => entry !== item && entry.medicationId === id)).map(({ id, name }) =>
                  <option key={id} value={id}>{name}</option>)}
                {item.medicationId && !medication && <option value={item.medicationId}>Medicamento indisponível</option>}
              </select>}
            {medication && (item.manual ? <>
              <Input className="quick-attendance-medication-volume" aria-label={`Dose de ${label} para ${name}`} value={quantity.replace(".", ",")}
                ref={(input) => { if (input && doseToFocus.current === item.id) { doseToFocus.current = ""; input.focus(); input.select(); } }}
                autoComplete="off" inputMode="decimal" maxLength={MEDICATION_DECIMAL_MAX_LENGTH} disabled={disabled} aria-invalid={requiresReview || exceedsMaximum || undefined}
                onChange={(event) => patchMedication(item, { quantity: event.target.value })} />
              <select className={`${fieldControlStyle} quick-attendance-medication-unit`} aria-label={`Unidade de ${label} para ${name}`} value={unit} disabled={disabled}
                onChange={(event) => patchMedication(item, { unit: event.target.value as MedicationUnit })}>
                {DOSE_UNITS.map((value) => <option key={value} value={value}>{value}</option>)}
              </select>
              {exceedsMaximum && <span className="field-error-message">Confira a unidade e o teto da dose.</span>}
              {requiresReview && <Button variant="outline" disabled={disabled || !quantity || !unit || exceedsMaximum}
                title={catalogChanged ? "O cadastro do medicamento mudou" : "O peso aferido mudou"}
                onClick={() => patchMedication(item, { review: false, reviewedMedicationVersion: medication.version })}>Confirmar dose manual</Button>}
            </> : <button type="button" className={`data-grid-link${!quantity ? " field-error-message" : ""}`} disabled={disabled} title="Editar dose"
              aria-label={`Editar dose de ${label} para ${name}`} onClick={() => { doseToFocus.current = item.id; patchMedication(item, edit); }}>
              {quantity ? `${quantity.replace(".", ",")} ${unit}` : doseEvaluationMessage(calculation.status)}
            </button>)}
            <Button variant="iconDanger" title="Remover medicamento" aria-label={`Remover ${label} de ${name}`} disabled={disabled}
              onClick={() => removeMedication(item)}><X size={16} aria-hidden="true" /></Button>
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
