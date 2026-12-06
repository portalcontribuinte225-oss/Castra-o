import { useState } from "react";
import { ANIMAL_SEX_OPTIONS } from "../../../shared/animal-contract.js";
import { MEDICATION_DECIMAL_MAX_LENGTH } from "../../../shared/medication-settings-contract.js";
import { evaluateMedicationDose } from "../../../shared/quick-attendance-contract.js";
import { ConfigField, ConfigSelectField } from "../../components/ui";
import { dosageFormula, doseEvaluationMessage } from "./medication-draft";
import type { MedicationDraft, MedicationSpecies } from "./medication-types";

const blank = { value: "", label: "Selecione" };

export function MedicationSimulator({ draft, species }: { draft: MedicationDraft; species: MedicationSpecies[] }) {
  const [animal, setAnimal] = useState({ species: "", sex: "", weight: "" });
  const { status, rule, dose } = evaluateMedicationDose(draft, animal, animal.weight, { species, sexes: ANIMAL_SEX_OPTIONS });

  return <section className="medication-simulator" aria-label="Simular dosagem">
    <div className="medication-simulator-heading">
      <h3>Simular dosagem</h3>
      <output aria-live="polite">{dose && `Volume calculado: ${dose.quantity.replace(".", ",")} ${dose.unit}`}</output>
    </div>
    <div className="medication-rule-fields">
      <ConfigSelectField label="Espécie" value={animal.species}
        options={[blank, ...species.map(({ id, name }) => ({ value: id, label: name }))]}
        onChange={(species: string) => setAnimal((current) => ({ ...current, species }))} />
      <ConfigSelectField label="Sexo" value={animal.sex}
        options={[blank, ...ANIMAL_SEX_OPTIONS.map((value) => ({ value, label: value }))]}
        onChange={(sex: string) => setAnimal((current) => ({ ...current, sex }))} />
      <ConfigField label="Peso (kg)" value={animal.weight} inputMode="decimal" maxLength={MEDICATION_DECIMAL_MAX_LENGTH}
        onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }}
        onChange={(weight) => setAnimal((current) => ({ ...current, weight }))} />
    </div>
    <div aria-live="polite">
      {rule && <div>{`Regra ${draft.rules.indexOf(rule) + 1} · ${rule.minimumWeightKg.replace(".", ",")} a ${rule.maximumWeightKg.replace(".", ",")} kg`}</div>}
      {rule && <div>{dosageFormula(rule, draft.concentration, animal.weight)}</div>}
      {!dose && <strong>{doseEvaluationMessage(status)}</strong>}
    </div>
  </section>;
}
