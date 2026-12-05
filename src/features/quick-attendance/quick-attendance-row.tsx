import { Plus, X } from "lucide-react";
import { DOSE_UNITS, MEDICATION_DECIMAL_MAX_LENGTH } from "../../../shared/medication-settings-contract.js";
import { attendanceWeight, MAX_ATTENDANCE_MEDICATIONS } from "../../../shared/quick-attendance-contract.js";
import { displayScheduleDate } from "../../../shared/schedule-contract.js";
import { Button } from "../../components/button";
import { Card } from "../../components/card";
import { MultiSelectDropdown } from "../../components/multi-select-dropdown";
import { ConfigField, ConfigSelectField, configFieldStyle } from "../../components/ui";
import { changeQuickWeight, chipSelected, initialQuickDraft, medicationValue, quickMedications, quickVisit, requestVersion, selectedQuickProcedures } from "./quick-attendance-model";
import type { MedicationDraft, QuickDraft, QuickOptions, QuickRow } from "./quick-attendance-model";
import type { MedicationUnit } from "../medication-settings/medication-types";

const units = [{ value: "", label: "Unidade" }, ...DOSE_UNITS.map((value) => ({ value, label: value }))];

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
}

export function QuickAttendanceRow({ row, draft, options, selected, busy, error, onSelect, onChange, onOpen }: Props) {
  const name = row.animal.name || `Animal ${row.animalIndex + 1}`;
  const stale = draft.requestVersion !== requestVersion(row.request);
  const medications = [{ value: "", label: "Selecione" }, ...options.medications.map(({ id, name: label }) => ({ value: id, label }))];
  const entries = quickMedications(row, draft, options);
  const selectedProcedures = selectedQuickProcedures(row, draft);
  const [date, time] = row.appointment.split(" ");
  const appointment = [displayScheduleDate(date), time].filter(Boolean).join(" · ");
  const weightReady = Boolean(attendanceWeight(draft.weight));
  const visibleMedications = entries.filter((item) => weightReady || !item.routine || item.manual);
  const pendingRoutine = entries.length - visibleMedications.length;
  function patchMedication(item: MedicationDraft, patch: Partial<MedicationDraft>) {
    onChange({ ...draft, medications: [...draft.medications.filter(({ id }) => id !== item.id), { ...item, ...patch }] });
  }

  return (
    <Card className="tw:grid tw:min-w-0 tw:gap-3 tw:p-3">
      <header className="tw:flex tw:flex-wrap tw:items-center tw:gap-2">
        <label className="tw:flex tw:items-center tw:gap-2 tw:text-sm tw:font-semibold">
          <input type="checkbox" checked={selected} onChange={(event) => onSelect(event.target.checked)}
            disabled={busy || !quickVisit(row, draft, options)} aria-label={`Selecionar ${name} para finalizar`} />
          {name}
        </label>
        <Button variant="outline" onClick={onOpen} disabled={busy} aria-label={`Abrir solicitação #${row.request.protocol}`}>#{row.request.protocol}</Button>
        {appointment && <span className="tw:text-sm tw:text-ui-muted">{appointment}</span>}
      </header>
      {row.blocked && <p className="tw:m-0 tw:text-sm tw:text-ui-muted">{row.blocked}</p>}
      {stale && <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-2">
        <span role="status" className="tw:text-sm">A solicitação mudou. Revise a versão atual.</span>
        <Button variant="outline" disabled={busy} onClick={() => onChange(initialQuickDraft(row))}>Revisar versão atual</Button>
      </div>}
      <fieldset disabled={busy || stale || Boolean(row.blocked)} className="tw:m-0 tw:grid tw:min-w-0 tw:gap-3 tw:border-0 tw:p-0">
        <div className="tw:grid tw:items-end tw:gap-2 tw:min-[760px]:grid-cols-[minmax(0,2fr)_minmax(7rem,1fr)_minmax(9rem,1fr)]">
          <div className={configFieldStyle}>
            <span>Procedimentos realizados</span>
            <MultiSelectDropdown label={`Procedimentos de ${name}`} emptyText="Nenhum procedimento agendado."
              placeholder="Selecione" items={row.procedures.map(({ requestTypeId: id, name: label, schedule }) =>
                ({ id, label, detail: [displayScheduleDate(schedule?.date), schedule?.slotTime].filter(Boolean).join(" · ") }))}
              selectedIds={selectedProcedures.map(({ requestTypeId }) => requestTypeId)} onChange={(requestTypeIds) => onChange({ ...draft, requestTypeIds })} />
          </div>
          <ConfigField label="Peso aferido (kg)" inputMode="decimal" value={draft.weight} maxLength={MEDICATION_DECIMAL_MAX_LENGTH}
            onChange={(weight) => onChange(changeQuickWeight(draft, weight))} />
          {chipSelected(row, draft) && <ConfigField label="Número do microchip" value={draft.microchip} maxLength={32}
            onChange={(microchip) => onChange({ ...draft, microchip: microchip.toUpperCase() })} />}
        </div>
        {pendingRoutine > 0 && <span className="tw:text-sm tw:text-ui-muted">
          {pendingRoutine === 1 ? "1 medicamento de rotina após a pesagem" : `${pendingRoutine} medicamentos de rotina após a pesagem`}
        </span>}
        {visibleMedications.map((item) => {
          const { medication, quantity, unit, suggestion, catalogChanged, requiresReview } = medicationValue(row, draft, item, options);
          const unavailable = Boolean(item.medicationId && !medication);
          const medicationOptions = unavailable ? [...medications, { value: item.medicationId, label: "Medicamento indisponível" }] : medications;
          const manualEdit = { manual: true, review: false, reviewedMedicationVersion: item.manual ? item.reviewedMedicationVersion : medication?.version };
          return (
            <div key={item.id} className="tw:grid tw:gap-2 tw:border-t tw:border-card-border tw:pt-2">
              <div className="tw:grid tw:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] tw:items-end tw:gap-2 tw:min-[760px]:grid-cols-[minmax(0,2fr)_minmax(7rem,1fr)_minmax(6rem,.65fr)_auto]">
                <div className="tw:col-span-full tw:min-[760px]:col-span-1">
                  <ConfigSelectField label="Medicamento" value={item.medicationId} options={medicationOptions} disabled={item.routine} onChange={(medicationId) =>
                    patchMedication(item, { medicationId, manual: false, quantity: "", unit: "", review: false, reviewedMedicationVersion: undefined })} />
                </div>
                <ConfigField label="Dose" value={quantity.replace(".", ",")} inputMode="decimal" maxLength={MEDICATION_DECIMAL_MAX_LENGTH}
                  disabled={!medication} invalid={requiresReview || unavailable}
                  onChange={(value) => patchMedication(item, { ...manualEdit, quantity: value, unit })} />
                <ConfigSelectField label="Unidade" value={unit} options={units} disabled={!medication}
                  onChange={(value: MedicationUnit | "") => patchMedication(item, { ...manualEdit, quantity, unit: value })} />
                <Button variant="iconDanger" aria-label="Remover medicamento" onClick={() =>
                  onChange({ ...draft, medications: draft.medications.filter(({ id }) => id !== item.id),
                    dismissed: item.routine ? [...draft.dismissed, item.medicationId] : draft.dismissed })}><X size={15} aria-hidden="true" /></Button>
              </div>
              {unavailable ? <span className="field-error-message">O medicamento está indisponível. Revise o item antes de finalizar.</span>
              : requiresReview ? <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-2">
                <span className="field-error-message">{catalogChanged ? "O cadastro do medicamento mudou. Confira a dose e a unidade." : "O peso mudou. Revise a dose manual."}</span>
                <Button variant="outline" disabled={!quantity || !unit} onClick={() =>
                  patchMedication(item, { review: false, reviewedMedicationVersion: medication?.version })}>Confirmar dose manual</Button>
              </div> : item.medicationId && <small className="tw:text-ui-muted">
                {item.manual ? "Dose manual" : suggestion ? "Dose sugerida" : weightReady
                  ? "Sugestão indisponível. Informe a dose e a unidade." : "Informe o peso para ver a sugestão."}
              </small>}
            </div>
          );
        })}
        {entries.length > MAX_ATTENDANCE_MEDICATIONS && <span className="field-error-message" role="alert">
          Revise os medicamentos. O atendimento aceita até {MAX_ATTENDANCE_MEDICATIONS} itens.
        </span>}
        <Button variant="outline" className="tw:justify-self-start" disabled={!options.medications.length || entries.length >= MAX_ATTENDANCE_MEDICATIONS}
          onClick={() => onChange({ ...draft, medications: [...draft.medications,
            { id: crypto.randomUUID(), medicationId: "", manual: false, quantity: "", unit: "", review: false }] })}>
          <Plus size={15} aria-hidden="true" /> Medicamento
        </Button>
      </fieldset>
      {error && <p className="form-error" role="alert">{error}</p>}
    </Card>
  );
}
