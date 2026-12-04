import { X } from "lucide-react";
import { ANIMAL_SEX_OPTIONS } from "../../../shared/animal-contract.js";
import { DOSE_UNITS, MEDICATION_DECIMAL_MAX_LENGTH } from "../../../shared/medication-settings-contract.js";
import { Button } from "../../components/button";
import { MultiSelectDropdown } from "../../components/multi-select-dropdown";
import { ConfigField, ConfigSelectField, configFieldStyle } from "../../components/ui";
import { breedsForSpecies, withRuleSpecies } from "./medication-draft";
import type { MedicationBreed, MedicationRule, MedicationRuleInput, MedicationSpecies, MedicationUnit } from "./medication-types";

export const doseUnitOptions = DOSE_UNITS.map((unit) => ({ value: unit, label: unit }));
const sexOptions = ANIMAL_SEX_OPTIONS.map((sex) => ({ id: sex, label: sex }));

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
  return (
    <div role="group" aria-label={`Regra ${number}`} className="tw:grid tw:gap-2 tw:border-t tw:border-card-border tw:pt-2">
      <div className="tw:grid tw:grid-cols-2 tw:items-start tw:gap-2 tw:min-[630px]:grid-cols-3 tw:min-[870px]:grid-cols-[repeat(3,minmax(0,1fr))_minmax(0,1fr)_minmax(60px,.65fr)_minmax(0,1fr)_auto]">
        <div className={configFieldStyle}>
          <span>Espécie</span>
          <MultiSelectDropdown label={`Espécies da regra ${number}`} placeholder="Selecionar"
            items={species.map(({ id, name }) => ({ id, label: name }))} selectedIds={rule.speciesIds}
            emptyText="Nenhuma espécie ativa." invalid={missingSpecies}
            onChange={(ids) => onChange(withRuleSpecies(rule, ids, breeds))} />
        </div>
        <div className={configFieldStyle}>
          <span>Raça</span>
          <MultiSelectDropdown label={`Raças da regra ${number}`} placeholder="Todas" items={breedOptions}
            selectedIds={rule.breedIds} invalid={missingBreeds}
            emptyText={rule.speciesIds.length ? "Nenhuma raça ativa." : "Selecione uma espécie."}
            onChange={(ids) => onChange({ breedIds: ids })}
            onClear={() => onChange({ breedIds: [] })} />
          {missingBreeds && !breedOptions.length && (
            <Button type="button" variant="outline" onClick={() => onChange({ breedIds: [] })}>Limpar raças indisponíveis</Button>
          )}
        </div>
        <div className={configFieldStyle}>
          <span>Sexo</span>
          <MultiSelectDropdown label={`Sexos da regra ${number}`} placeholder="Todos" items={sexOptions}
            selectedIds={rule.sexes} emptyText="Nenhum sexo disponível."
            onChange={(ids) => onChange({ sexes: ids })} onClear={() => onChange({ sexes: [] })} />
        </div>
        <ConfigField label="Qtd. de referência" value={rule.referenceQuantity} inputMode="decimal" maxLength={MEDICATION_DECIMAL_MAX_LENGTH}
          onChange={(referenceQuantity) => onChange({ referenceQuantity })} />
        <ConfigSelectField label="Unidade" value={rule.unit} options={doseUnitOptions} onChange={(unit: MedicationUnit) => onChange({ unit })} />
        <ConfigField label="Peso de ref. (kg)" value={rule.referenceWeightKg} inputMode="decimal" maxLength={MEDICATION_DECIMAL_MAX_LENGTH}
          onChange={(referenceWeightKg) => onChange({ referenceWeightKg })} />
        <Button type="button" variant="outline" className="tw:justify-self-start tw:min-[870px]:mt-6"
          aria-label={`Remover regra ${number}`} onClick={onRemove}><X size={16} aria-hidden="true" /></Button>
      </div>
      <div className="tw:flex tw:flex-wrap tw:items-center tw:gap-2">
        <span className={`schedule-status ${rule.approval ? "active" : "inactive"}`}>{rule.approval ? "Aprovada" : "Rascunho"}</span>
        {canApprove && !rule.approval && (
          <label className="tw:inline-flex tw:items-center tw:gap-2 tw:text-sm">
            <input type="checkbox" aria-label={`Selecionar regra ${number} para aprovação`} checked={selected} disabled={approvalDisabled}
              onChange={(event) => onSelect(event.target.checked)} />
            Aprovar
          </label>
        )}
        {(missingSpecies || missingBreeds) && (
          <small className="field-error-message">Revise as espécies ou raças que ficaram indisponíveis.</small>
        )}
      </div>
      {error && <p className="field-error-message" role="alert">{error}</p>}
    </div>
  );
}
