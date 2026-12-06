import { X } from "lucide-react";
import { ANIMAL_SEX_OPTIONS } from "../../../shared/animal-contract.js";
import { DosePerKgUnit, DosageMethod, MEDICATION_DECIMAL_MAX_LENGTH } from "../../../shared/medication-settings-contract.js";
import { Button } from "../../components/button";
import { MultiSelectDropdown } from "../../components/multi-select-dropdown";
import { ConfigField, ConfigSelectField, configFieldStyle } from "../../components/ui";
import { defaultDoseUnit, dosageFormula } from "./medication-draft";
import type { MedicationConcentrationUnit, MedicationDosePerKgUnit, MedicationDosageMethod, MedicationRule, MedicationRuleInput, MedicationSpecies } from "./medication-types";

const sexOptions = ANIMAL_SEX_OPTIONS.map((sex) => ({ id: sex, label: sex }));
const methodOptions = [{ value: DosageMethod.PROPORTIONAL, label: "Proporcional" }, { value: DosageMethod.FIXED, label: "Volume fixo" }];
const doseUnitOptions = Object.values(DosePerKgUnit).map((value) => ({ value, label: value }));
const decimal = { inputMode: "decimal", maxLength: MEDICATION_DECIMAL_MAX_LENGTH } as const;

export function MedicationRuleRow({ rule, number, species, concentration, concentrationUnit, editable, error, onChange, onRemove }: {
  rule: MedicationRule; number: number; species: MedicationSpecies[]; concentration: string; concentrationUnit: MedicationConcentrationUnit; editable: boolean;
  error?: string; onChange: (patch: Partial<MedicationRuleInput>) => void; onRemove: () => void;
}) {
  const missingSpecies = rule.speciesIds.some((id) => !species.some((option) => option.id === id));
  const fixed = rule.method === DosageMethod.FIXED;
  return <div role="group" aria-label={`Regra ${number}`} className="medication-rule">
    <div className="medication-rule-bar">
      <strong>Regra {number}</strong>
      {editable && <Button variant="iconDanger" aria-label={`Remover regra ${number}`} onClick={onRemove}><X size={16} aria-hidden="true" /></Button>}
    </div>
    <div className="medication-rule-fields">
      <div className={configFieldStyle}>
        <span>Espécie</span>
        <MultiSelectDropdown label={`Espécies da regra ${number}`} placeholder="Selecione"
          items={species.map(({ id, name }) => ({ id, label: name }))} selectedIds={rule.speciesIds}
          emptyText="Nenhuma espécie ativa." disableWhenEmpty floatingPanel invalid={missingSpecies} disabled={!editable}
          onChange={(speciesIds) => onChange({ speciesIds })} />
      </div>
      <div className={configFieldStyle}>
        <span>Sexo</span>
        <MultiSelectDropdown label={`Sexos da regra ${number}`} placeholder="Todos" items={sexOptions}
          selectedIds={rule.sexes} floatingPanel emptyText="Nenhum sexo disponível." disabled={!editable}
          onChange={(sexes) => onChange({ sexes })} />
      </div>
      <ConfigSelectField label="Método" value={rule.method} options={methodOptions}
        onChange={(method: MedicationDosageMethod) => onChange({ method, doseUnit: rule.doseUnit || defaultDoseUnit(concentrationUnit) })} />
      <ConfigField {...decimal} label="A partir de (kg)" value={rule.minimumWeightKg} onChange={(minimumWeightKg) => onChange({ minimumWeightKg })} />
      <ConfigField {...decimal} label="Abaixo de (kg)" value={rule.maximumWeightKg} onChange={(maximumWeightKg) => onChange({ maximumWeightKg })} />
      {fixed
        ? <ConfigField {...decimal} label="Volume (mL)" value={rule.volumeMl} onChange={(volumeMl) => onChange({ volumeMl })} />
        : <div className="medication-unit-fields">
          <ConfigField {...decimal} label="Dose por peso" value={rule.dosePerKg} onChange={(dosePerKg) => onChange({ dosePerKg })} />
          <ConfigSelectField label="Unidade da dose" value={rule.doseUnit || DosePerKgUnit.MASS} options={doseUnitOptions}
            onChange={(doseUnit: MedicationDosePerKgUnit) => onChange({ doseUnit, dosePerKg: "" })} />
        </div>}
    </div>
    <div className="medication-rule-summary">
      <strong>Fórmula</strong>
      <div>{dosageFormula(rule, concentration, concentrationUnit)}</div>
    </div>
    {missingSpecies && <small className="field-error-message">Revise as espécies que ficaram indisponíveis.</small>}
    {rule.scopeReviewRequired && <small className="field-error-message">
      Revise esta regra antiga para habilitar o cálculo.{rule.priorDose && ` Valor anterior: ${rule.priorDose}.`}
    </small>}
    {error && <p className="field-error-message" role="alert">{error}</p>}
  </div>;
}
