import { DoseUnit, DosageMethod } from "../../../shared/medication-settings-contract.js";
import type { MedicationDraft, MedicationInput, MedicationRule } from "./medication-types";

export function newMedicationRule(id = crypto.randomUUID()): MedicationRule {
  return { id, speciesIds: [], sexes: [], referenceQuantity: "", unit: DoseUnit.MASS, method: DosageMethod.PROPORTIONAL, referenceWeightKg: "", approval: null };
}

export function newMedication(): MedicationDraft {
  return {
    id: crypto.randomUUID(), version: null, name: "", concentration: "",
    limits: { minimum: "", maximum: "", unit: DoseUnit.MASS }, procedureIds: [], rules: [newMedicationRule()],
  };
}

export function medicationInput({ version, name, concentration, limits, procedureIds, rules }: MedicationDraft): MedicationInput {
  return {
    version, name, concentration: concentration.trim(), procedureIds: procedureIds ?? [],
    limits: { ...limits, minimum: limits.minimum.trim(), maximum: limits.maximum.trim() },
    rules: rules.map(({ approval: _approval, scopeReviewRequired: _scopeReview, ...rule }) => rule),
  };
}
