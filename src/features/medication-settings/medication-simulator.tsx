import { useState } from "react";
import { ANIMAL_SEX_OPTIONS } from "../../../shared/animal-contract.js";
import { MEDICATION_DECIMAL_MAX_LENGTH } from "../../../shared/medication-settings-contract.js";
import { evaluateMedicationDose } from "../../../shared/quick-attendance-contract.js";
import { Button } from "../../components/button";
import { ConfigField, ConfigSelectField } from "../../components/ui";
import { dosageFormula, doseEvaluationMessage } from "./medication-draft";
import type { MedicationDraft, MedicationSpecies } from "./medication-types";

const blank = { value: "", label: "Selecione" };

type SimulationAnimal = { species: string; sex: string; weight: string };
type Simulation = {
  animal: SimulationAnimal;
  draft: MedicationDraft;
  species: MedicationSpecies[];
  result: ReturnType<typeof evaluateMedicationDose>;
};

export function MedicationSimulator({ draft, species }: { draft: MedicationDraft; species: MedicationSpecies[] }) {
  const [animal, setAnimal] = useState<SimulationAnimal>({ species: "", sex: "", weight: "" });
  const [simulation, setSimulation] = useState<Simulation | null>(null);
  const result = simulation?.animal === animal && simulation.draft === draft && simulation.species === species
    ? simulation.result
    : null;
  const rule = result?.rule;
  const dose = result?.dose;

  function simulate() {
    const result = evaluateMedicationDose(draft, animal, animal.weight, { species, sexes: ANIMAL_SEX_OPTIONS });
    setSimulation({ animal, draft, species, result });
  }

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
      <div className="medication-simulator-weight">
        <ConfigField label="Peso (kg)" value={animal.weight} inputMode="decimal" maxLength={MEDICATION_DECIMAL_MAX_LENGTH}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              simulate();
            }
          }}
          onChange={(weight) => setAnimal((current) => ({ ...current, weight }))} />
        <Button variant="outline" type="button" onClick={simulate}>Simular</Button>
      </div>
    </div>
    <div aria-live="polite">
      {rule && <div>{`Regra ${draft.rules.indexOf(rule) + 1} · de ${rule.minimumWeightKg.replace(".", ",")} a menos de ${rule.maximumWeightKg.replace(".", ",")} kg`}</div>}
      {rule && <div>{dosageFormula(rule, draft.concentration, draft.concentrationUnit, animal.weight)}</div>}
      {result && !dose && <strong>{doseEvaluationMessage(result)}</strong>}
    </div>
  </section>;
}
