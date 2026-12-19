import { FileText } from "lucide-react";
import { useId } from "react";
import { MAX_MICROCHIP_LENGTH, MICROCHIP_FORMAT_MESSAGE, isValidMicrochip, normalizeChip } from "../../../shared/animal-contract.js";
import { MAX_ATTENDANCE_MEDICATIONS } from "../../../shared/quick-attendance-contract.js";
import { Button } from "../../components/button";
import { Input } from "../../components/input";
import { MultiSelectDropdown } from "../../components/multi-select-dropdown";
import { QuickAttendanceMedications } from "./quick-attendance-medications";
import { changeQuickProcedures, quickMedications, quickVisit, requestVersion, reviewQuickDraft } from "./quick-attendance-model";
import type { QuickDraft, QuickOptions, QuickRow, QuickVisit } from "./quick-attendance-model";

export const PROCEDURE_DATA_COLUMNS = ["Animal", "Procedimento", "Medicamentos", "Peso (kg)", "Número do microchip", "Receita"] as const;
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

  return <tbody>
    <tr>
      <td><div className="data-grid-identity">
        <input type="checkbox" checked={selected} onChange={(event) => onSelect(event.target.checked)}
          disabled={disabled || !visit} aria-label={`Selecionar ${name} para finalizar`} />
        <button type="button" className="data-grid-link" onClick={onOpen} disabled={busy} aria-label={`Abrir solicitação #${row.request.protocol}`}>#{row.request.protocol}</button>
      </div></td>
      <td><strong>{name}</strong></td>
      <td><MultiSelectDropdown label={`Procedimentos de ${name}`} emptyText="Nenhum procedimento disponível" placeholder="Selecione" disabled={disabled} floatingPanel
        items={row.procedureOptions.map(({ requestTypeId: id, name: label }) => ({ id, label }))} selectedIds={draft.requestTypeIds}
        onChange={(ids) => onChange(changeQuickProcedures(row, draft, ids))} /></td>
      <td><QuickAttendanceMedications name={name} row={row} draft={draft} options={options} disabled={disabled} onChange={onChange} /></td>
      <td><span title={stale ? "Peso atual na recepção" : "Peso aferido na recepção"}>{row.weight.replace(".", ",")}</span></td>
      <td><Input aria-label={`Número do microchip de ${name}`} value={chip} maxLength={MAX_MICROCHIP_LENGTH} disabled={disabled}
        readOnly={Boolean(row.animal.confirmedMicrochip)} title={row.animal.confirmedMicrochip ? "Microchip confirmado no cadastro" : undefined}
        aria-invalid={invalidChip || undefined} aria-describedby={invalidChip ? `${fieldHintPrefix}-chip` : undefined}
        onChange={(event) => onChange({ ...draft, microchip: normalizeChip(event.target.value) })} />
        {invalidChip && <span id={`${fieldHintPrefix}-chip`} className="field-error-message">{MICROCHIP_FORMAT_MESSAGE}</span>}
      </td>
      <td><div className="data-grid-actions quick-attendance-actions">
        {onIssuePrescription && <Button variant="icon" title="Emitir receita" aria-label={`Emitir receita de ${name}`}
          disabled={disabled || issuingPrescription || !visit}
          onClick={() => { if (visit) onIssuePrescription(visit); }}><FileText size={17} aria-hidden="true" /></Button>}
      </div></td>
    </tr>
    {(row.blocked || stale || error || exceedsLimit) && <tr className="quick-attendance-feedback"><td colSpan={columnCount}>
      {row.blocked && <p className="tw:m-0 tw:text-ui-muted">{row.blocked}</p>}
      {stale && <div className="data-grid-actions"><span role="status">A solicitação mudou. Revise a versão atual.</span>
        <Button variant="outline" disabled={busy} onClick={() => onChange(reviewQuickDraft(row, draft))}>Revisar versão atual</Button></div>}
      {exceedsLimit && <p className="field-error-message" role="alert">Revise os medicamentos. O atendimento aceita até {MAX_ATTENDANCE_MEDICATIONS} itens.</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </td></tr>}
  </tbody>;
}
