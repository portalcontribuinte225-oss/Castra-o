import { Fragment } from "react";
import { ClipboardPlus, Plus, X } from "lucide-react";
import { DOSE_UNITS, MEDICATION_DECIMAL_MAX_LENGTH } from "../../../shared/medication-settings-contract.js";
import { MAX_ATTENDANCE_MEDICATIONS } from "../../../shared/quick-attendance-contract.js";
import { displayScheduleDate } from "../../../shared/schedule-contract.js";
import { Button } from "../../components/button";
import { Input, fieldControlStyle } from "../../components/input";
import { MultiSelectDropdown } from "../../components/multi-select-dropdown";
import { chipSelected, medicationValue, quickMedications, quickVisit, requestVersion, reviewQuickDraft, selectedQuickProcedures } from "./quick-attendance-model";
import type { MedicationDraft, QuickDraft, QuickOptions, QuickRow } from "./quick-attendance-model";
import type { MedicationUnit } from "../medication-settings/medication-types";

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
  const name = row.animal.name || `Animal ${row.animalIndex + 1}`;
  const stale = draft.requestVersion !== requestVersion(row.request);
  const disabled = busy || stale || Boolean(row.blocked);
  const entries = quickMedications(row, draft, options);
  const selectedProcedures = selectedQuickProcedures(row, draft);
  const [date, time] = row.appointment.split(" ");
  const appointment = [displayScheduleDate(date), time].filter(Boolean).join(" · ");
  const exceedsLimit = entries.length > MAX_ATTENDANCE_MEDICATIONS;

  function patchMedication(item: MedicationDraft, patch: Partial<MedicationDraft>) {
    const previous = draft.medications.find(({ id }) => id === item.id);
    const next = { ...item, ...patch };
    onChange({ ...draft, medications: previous ? draft.medications.map((entry) => entry.id === item.id ? next : entry) : [...draft.medications, next] });
  }

  function chooseMedication(item: MedicationDraft | undefined, medicationId: string) {
    if (item && !medicationId) {
      removeMedication(item);
    } else if (item) {
      patchMedication(item, { medicationId, manual: false, quantity: "", unit: "", review: false, reviewedMedicationVersion: undefined });
    } else if (medicationId) {
      onChange({ ...draft, medications: [...draft.medications, emptyMedication(medicationId)] });
    }
  }

  function removeMedication(item: MedicationDraft) {
    onChange({ ...draft, medications: draft.medications.filter(({ id }) => id !== item.id),
      dismissed: item.routine ? [...draft.dismissed, item.medicationId] : draft.dismissed });
  }

  return <tbody>
    {(entries.length ? entries : [undefined]).map((item, index) => {
      const primary = index === 0;
      const dose = item && medicationValue(row, draft, item, options);
      const medication = dose?.medication;
      const unavailable = Boolean(item?.medicationId && !medication);
      const quantity = dose?.quantity || "";
      const unit = dose?.unit || "";
      const manualEdit = { manual: true, review: item?.review || Boolean(dose?.requiresReview),
        reviewedMedicationVersion: item?.manual ? item.reviewedMedicationVersion : medication?.version };
      const doseLabel = item?.manual ? "Dose manual" : dose?.suggestion ? "Dose sugerida" : "Dose";
      return <Fragment key={primary ? "primary" : item?.id}>
        <tr className={primary ? undefined : "quick-attendance-extra"}>
          {primary ? <>
            <td><div className="data-grid-identity">
              <input type="checkbox" checked={selected} onChange={(event) => onSelect(event.target.checked)}
                disabled={disabled || !quickVisit(row, draft, options)} aria-label={`Selecionar ${name} para finalizar`} />
              <button type="button" className="data-grid-link" onClick={onOpen} disabled={busy} aria-label={`Abrir solicitação #${row.request.protocol}`}>#{row.request.protocol}</button>
            </div></td>
            <td><strong>{name}</strong><div className="tw:text-ui-muted">{appointment}</div></td>
            <td><MultiSelectDropdown label={`Procedimentos de ${name}`} emptyText="Nenhum procedimento agendado" placeholder="Selecione" disabled={disabled} floatingPanel
              items={row.procedures.map(({ requestTypeId: id, name: label }) => ({ id, label }))}
              selectedIds={selectedProcedures.map(({ requestTypeId }) => requestTypeId)} onChange={(requestTypeIds) => onChange({ ...draft, requestTypeIds })} /></td>
          </> : <td colSpan={3} />}
          <td><select className={fieldControlStyle} aria-label={`Medicamento ${index + 1} de ${name}`} value={item?.medicationId || ""}
            disabled={disabled || Boolean(item?.routine) || (!options.medications.length && !unavailable)} onChange={(event) => chooseMedication(item, event.target.value)}>
            <option value="">Sem medicamento</option>
            {options.medications.map(({ id, name: label }) => <option key={id} value={id}>{label}</option>)}
            {unavailable && <option value={item?.medicationId}>Medicamento indisponível</option>}
          </select></td>
          <td>{primary && <span title={stale ? "Peso atual na recepção" : "Peso aferido na recepção"}>{row.weight.replace(".", ",")}</span>}</td>
          <td><div className="quick-attendance-dose">
            <Input aria-label={`Dose ${index + 1} de ${name}`} title={doseLabel} value={quantity.replace(".", ",")} inputMode="decimal"
              maxLength={MEDICATION_DECIMAL_MAX_LENGTH} disabled={disabled || !medication} aria-invalid={dose?.requiresReview || unavailable}
              onChange={(event) => item && patchMedication(item, { ...manualEdit, quantity: event.target.value, unit })} />
            <select className={fieldControlStyle} aria-label={`Unidade da dose ${index + 1} de ${name}`} value={unit} disabled={disabled || !medication}
              onChange={(event) => item && patchMedication(item, { ...manualEdit, quantity, unit: event.target.value as MedicationUnit | "" })}>
              <option value="">—</option>
              {DOSE_UNITS.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </div></td>
          <td>{primary && <Input aria-label={`Número do microchip de ${name}`} value={chipSelected(row, draft) ? draft.microchip : ""}
            maxLength={32} disabled={disabled || !chipSelected(row, draft)} onChange={(event) => onChange({ ...draft, microchip: event.target.value.toUpperCase() })} />}</td>
          <td><div className="data-grid-actions quick-attendance-actions">
            {primary && <Button variant="icon" title="Adicionar medicamento" aria-label={`Adicionar medicamento para ${name}`} disabled={disabled || !options.medications.length || entries.length >= MAX_ATTENDANCE_MEDICATIONS}
              onClick={() => onChange({ ...draft, medications: [...draft.medications, emptyMedication()] })}><Plus size={16} aria-hidden="true" /></Button>}
            <Button variant="iconDanger" title="Remover medicamento" aria-label={`Remover medicamento ${index + 1} de ${name}`} disabled={disabled || !item}
              onClick={() => item && removeMedication(item)}><X size={16} aria-hidden="true" /></Button>
            {primary && <Button variant="icon" title="Saúde e receita" aria-label={`Saúde e receita de ${name}`} disabled={disabled}
              onClick={onClinicalDetails}><ClipboardPlus size={17} aria-hidden="true" /></Button>}
          </div></td>
        </tr>
        {(unavailable || dose?.requiresReview) && <tr className="quick-attendance-feedback"><td colSpan={8}>
          {unavailable ? <span className="field-error-message">Medicamento indisponível. Revise o item antes de finalizar.</span>
            : <div className="data-grid-actions">
              <span className="field-error-message">{dose?.catalogChanged ? "O cadastro do medicamento mudou. Confira a dose e a unidade." : "O peso mudou. Revise a dose manual."}</span>
              <Button variant="outline" disabled={disabled || !quantity || !unit} onClick={() => item && patchMedication(item, { review: false, reviewedMedicationVersion: medication?.version })}>Confirmar dose manual</Button>
            </div>}
        </td></tr>}
      </Fragment>;
    })}
    {(row.blocked || stale || error || exceedsLimit) && <tr className="quick-attendance-feedback"><td colSpan={8}>
      {row.blocked && <p className="tw:m-0 tw:text-ui-muted">{row.blocked}</p>}
      {stale && <div className="data-grid-actions"><span role="status">A solicitação mudou. Revise a versão atual.</span>
        <Button variant="outline" disabled={busy} onClick={() => onChange(reviewQuickDraft(row, draft))}>Revisar versão atual</Button></div>}
      {exceedsLimit && <p className="field-error-message" role="alert">Revise os medicamentos. O atendimento aceita até {MAX_ATTENDANCE_MEDICATIONS} itens.</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </td></tr>}
  </tbody>;
}
