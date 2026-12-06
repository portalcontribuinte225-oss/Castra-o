import { X } from "lucide-react";
import { ANIMAL_SEX_OPTIONS } from "../../../shared/animal-contract.js";
import { DOSE_UNITS, DosageMethod, MEDICATION_DECIMAL_MAX_LENGTH } from "../../../shared/medication-settings-contract.js";
import { Button } from "../../components/button";
import { MultiSelectDropdown } from "../../components/multi-select-dropdown";
import { ConfigField, ConfigSelectField, configFieldStyle } from "../../components/ui";
import { breedsForSpecies, withRuleSpecies } from "./medication-draft";
import type { MedicationBreed, MedicationDosageMethod, MedicationRule, MedicationRuleInput, MedicationSpecies, MedicationUnit } from "./medication-types";

export const doseUnitOptions = DOSE_UNITS.map((unit) => ({ value: unit, label: unit }));
const sexOptions = ANIMAL_SEX_OPTIONS.map((sex) => ({ id: sex, label: sex }));
const methodOptions = [{ value: DosageMethod.PROPORTIONAL, label: "Proporcional ao peso" }, { value: DosageMethod.FIXED, label: "Dose fixa" }];

interface MedicationRuleRowProps {
  rule: MedicationRule;
  number: number;
  species: MedicationSpecies[];
  breeds: MedicationBreed[];
  error?: string;
  canApprove: boolean;
  selected: boolean;
  approvalDisabled: boolean;
  onSelect: (selected: boolean) => void;
  onChange: (patch: Partial<MedicationRuleInput>) => void;
  onRemove: () => void;
}

export function MedicationRuleRow({
  rule, number, species, breeds, error, canApprove, selected, approvalDisabled, onSelect, onChange, onRemove,
}: MedicationRuleRowProps) {
  const speciesNames = new Map(species.map(({ id, name }) => [id, name]));
  const breedOptions = breedsForSpecies(breeds, rule.speciesIds).map(({ id, name, speciesId }) => ({
    id, label: name, detail: speciesNames.get(speciesId),
  }));
  const missingSpecies = rule.speciesIds.some((id) => !speciesNames.has(id));
  const missingBreeds = rule.breedIds.some((id) => !breedOptions.some((breed) => breed.id === id));
  const method = rule.method ?? DosageMethod.PROPORTIONAL;
  const fixed = method === DosageMethod.FIXED;
  return (
    <div role="group" aria-label={`Regra ${number}`} className="medication-rule">
      <div className="medication-rule-bar">
        <span className={`schedule-status ${rule.approval ? "active" : "inactive"}`}>{rule.approval ? "Aprovada" : "Rascunho"}</span>
        {canApprove && !rule.approval && (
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
            emptyText="Nenhuma espécie ativa." disableWhenEmpty inlinePanel invalid={missingSpecies}
            onChange={(ids) => onChange(withRuleSpecies(rule, ids, breeds))} />
        </div>
        <div className={configFieldStyle}>
          <span>Raça</span>
          <MultiSelectDropdown label={`Raças da regra ${number}`} placeholder={rule.speciesIds.length ? "Todas" : "Sem espécie"} items={breedOptions}
            selectedIds={rule.breedIds} disableWhenEmpty inlinePanel invalid={missingBreeds}
            emptyText={rule.speciesIds.length ? "Nenhuma raça ativa." : "Selecione uma espécie."}
            onChange={(ids) => onChange({ breedIds: ids })}
            onClear={() => onChange({ breedIds: [] })} />
        </div>
        <div className={configFieldStyle}>
          <span>Sexo</span>
          <MultiSelectDropdown label={`Sexos da regra ${number}`} placeholder="Todos" items={sexOptions}
            selectedIds={rule.sexes} inlinePanel emptyText="Nenhum sexo disponível."
            onChange={(ids) => onChange({ sexes: ids })} onClear={() => onChange({ sexes: [] })} />
        </div>
        <ConfigField label={fixed ? "Dose fixa" : "Qtd. de referência"} value={rule.referenceQuantity} inputMode="decimal" maxLength={MEDICATION_DECIMAL_MAX_LENGTH}
          onChange={(referenceQuantity) => onChange({ referenceQuantity })} />
        <ConfigSelectField label="Unidade" value={rule.unit} options={doseUnitOptions} onChange={(unit: MedicationUnit) => onChange({ unit })} />
        {!fixed && <ConfigField label="Peso de ref. (kg)" value={rule.referenceWeightKg} inputMode="decimal" maxLength={MEDICATION_DECIMAL_MAX_LENGTH}
          onChange={(referenceWeightKg) => onChange({ referenceWeightKg })} />}
      </div>
      {(missingSpecies || missingBreeds) && (
        <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-2">
          <small className="field-error-message">Revise as espécies ou raças que ficaram indisponíveis.</small>
          {missingBreeds && !breedOptions.length && (
            <Button type="button" variant="outline" onClick={() => onChange({ breedIds: [] })}>Limpar raças indisponíveis</Button>
          )}
        </div>
      )}
      {error && <p className="field-error-message" role="alert">{error}</p>}
    </div>
  );
}
