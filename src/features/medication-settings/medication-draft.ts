import { DoseUnit } from "../../../shared/medication-settings-contract.js";
import type { MedicationBreed, MedicationDraft, MedicationInput, MedicationRule } from "./medication-types";

export function newMedicationRule(id = crypto.randomUUID()): MedicationRule {
  return { id, speciesIds: [], breedIds: [], sexes: [], referenceQuantity: "", unit: DoseUnit.MASS, referenceWeightKg: "", approval: null };
}

export function newMedication(): MedicationDraft {
  return {
    id: crypto.randomUUID(), version: null, name: "", concentration: "",
    limits: { minimum: "", maximum: "", unit: DoseUnit.MASS }, rules: [newMedicationRule()],
  };
}

export function breedsForSpecies(breeds: MedicationBreed[], speciesIds: string[]) {
  return breeds.filter(({ speciesId }) => speciesIds.includes(speciesId));
}

export function withRuleSpecies(rule: MedicationRule, speciesIds: string[], breeds: MedicationBreed[]) {
  const validBreeds = new Set(breedsForSpecies(breeds, speciesIds).map(({ id }) => id));
  return { speciesIds, breedIds: rule.breedIds.filter((id) => validBreeds.has(id)) };
}

export function medicationInput({ version, name, concentration, limits, rules }: MedicationDraft): MedicationInput {
  return {
    version, name, concentration: concentration.trim(),
    limits: { ...limits, minimum: limits.minimum.trim(), maximum: limits.maximum.trim() },
    rules: rules.map(({ approval: _approval, ...rule }) => rule),
  };
}
