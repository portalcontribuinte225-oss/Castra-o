import { X } from "lucide-react";
import { ANIMAL_SEX_OPTIONS } from "../../../shared/animal-contract.js";
import { DOSE_UNITS, DosageMethod, MEDICATION_DECIMAL_MAX_LENGTH } from "../../../shared/medication-settings-contract.js";
import { Button } from "../../components/button";
import { MultiSelectDropdown } from "../../components/multi-select-dropdown";
import { ConfigField, ConfigSelectField, configFieldStyle } from "../../components/ui";
import type { MedicationDosageMethod, MedicationRule, MedicationRuleInput, MedicationSpecies, MedicationUnit } from "./medication-types";

export const doseUnitOptions = DOSE_UNITS.map((unit) => ({ value: unit, label: unit }));
const sexOptions = ANIMAL_SEX_OPTIONS.map((sex) => ({ id: sex, label: sex }));
const methodOptions = [{ value: DosageMethod.PROPORTIONAL, label: "Proporcional ao peso" }, { value: DosageMethod.FIXED, label: "Dose fixa" }];

interface MedicationRuleRowProps {
  rule: MedicationRule;
  number: number;
  species: MedicationSpecies[];
  error?: string;
  canApprove: boolean;
  selected: boolean;
  approvalDisabled: boolean;
  onSelect: (selected: boolean) => void;
  onChange: (patch: Partial<MedicationRuleInput>) => void;
  onRemove: () => void;
}

export function MedicationRuleRow({
  rule, number, species, error, canApprove, selected, approvalDisabled, onSelect, onChange, onRemove,
}: MedicationRuleRowProps) {
  const missingSpecies = rule.speciesIds.some((id) => !species.some((option) => option.id === id));
  const method = rule.method ?? DosageMethod.PROPORTIONAL;
  const fixed = method === DosageMethod.FIXED;
  return (
    <div role="group" aria-label={`Regra ${number}`} className="medication-rule">
      <div className="medication-rule-bar">
        <span className={`schedule-status ${rule.approval ? "active" : "inactive"}`}>{rule.approval ? "Aprovada" : "Rascunho"}</span>
        {canApprove && !rule.approval && !rule.scopeReviewRequired && (
          <label className="tw:ml-auto tw:inline-flex tw:items-center tw:gap-2 tw:text-sm">
            <input type="checkbox" aria-label={`Selecionar regra ${number} para aprovação`} checked={selected} disabled={approvalDisabled}
              onChange={(event) => onSelect(event.target.checked)} />
            Aprovar
          </label>
        )}
        <Button type="button" variant="iconDanger"
          aria-label={`Remover regra ${number}`} onClick={onRemove}><X size={16} aria-hidden="true" /></Button>
      </div>
      <div className="tw:max-w-56">
        <ConfigSelectField label="Método de dose" value={method} options={methodOptions}
          onChange={(value: MedicationDosageMethod) => onChange({ method: value, ...(value === DosageMethod.FIXED ? { referenceWeightKg: "" } : {}) })} />
      </div>
      <div className="medication-rule-fields">
        <div className={configFieldStyle}>
          <span>Espécie</span>
          <MultiSelectDropdown label={`Espécies da regra ${number}`} placeholder={species.length ? "Selecione" : "Sem opções"}
            items={species.map(({ id, name }) => ({ id, label: name }))} selectedIds={rule.speciesIds}
            emptyText="Nenhuma espécie ativa." disableWhenEmpty floatingPanel invalid={missingSpecies}
            onChange={(speciesIds) => onChange({ speciesIds })} />
        </div>
        <div className={configFieldStyle}>
          <span>Sexo</span>
          <MultiSelectDropdown label={`Sexos da regra ${number}`} placeholder="Todos" items={sexOptions}
            selectedIds={rule.sexes} floatingPanel emptyText="Nenhum sexo disponível."
            onChange={(sexes) => onChange({ sexes })} />
        </div>
        <ConfigField label={fixed ? "Dose fixa" : "Qtd. de referência"} value={rule.referenceQuantity} inputMode="decimal" maxLength={MEDICATION_DECIMAL_MAX_LENGTH}
          onChange={(referenceQuantity) => onChange({ referenceQuantity })} />
        <ConfigSelectField label="Unidade" value={rule.unit} options={doseUnitOptions} onChange={(unit: MedicationUnit) => onChange({ unit })} />
        {!fixed && <ConfigField label="Peso de ref. (kg)" value={rule.referenceWeightKg} inputMode="decimal" maxLength={MEDICATION_DECIMAL_MAX_LENGTH}
          onChange={(referenceWeightKg) => onChange({ referenceWeightKg })} />}
      </div>
      {missingSpecies && <small className="field-error-message">Revise as espécies que ficaram indisponíveis.</small>}
      {rule.scopeReviewRequired && <small className="field-error-message">Revise as espécies e o sexo desta regra antiga e salve antes de aprovar novamente.</small>}
      {error && <p className="field-error-message" role="alert">{error}</p>}
    </div>
  );
}
