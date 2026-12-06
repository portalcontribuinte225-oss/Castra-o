import { DosageMethod } from "../../../shared/medication-settings-contract.js";
import { DoseEvaluationStatus } from "../../../shared/quick-attendance-contract.js";
import type { MedicationDraft, MedicationInput, MedicationRule, MedicationRuleInput } from "./medication-types";

export function dosageFormula(rule: MedicationRuleInput, concentration: string, weight = "peso em kg") {
  const decimal = (value: string) => value.replace(".", ",");
  if (rule.method === DosageMethod.FIXED) return `Volume = ${decimal(rule.volumeMl) || "volume cadastrado"} mL`;
  return `Volume (mL) = (${decimal(rule.doseMgKg) || "dose em mg/kg"} × ${decimal(weight)}) ÷ ${decimal(concentration) || "concentração em mg/mL"}`;
}

const doseMessages = {
  [DoseEvaluationStatus.INCOMPLETE]: "Preencha espécie, sexo e peso válido.",
  [DoseEvaluationStatus.NO_RULE]: "Sem regra para este animal",
  [DoseEvaluationStatus.AMBIGUOUS]: "Mais de uma regra para este animal",
  [DoseEvaluationStatus.INVALID]: "Revise a regra de dosagem",
  [DoseEvaluationStatus.ABOVE_MAXIMUM]: "Volume acima do teto cadastrado",
  [DoseEvaluationStatus.PRECISION]: "Volume exige revisão de precisão",
  [DoseEvaluationStatus.READY]: "",
};

export const doseEvaluationMessage = (status: keyof typeof doseMessages) => doseMessages[status];

export function newMedicationRule(id = crypto.randomUUID()): MedicationRule {
  return { id, speciesIds: [], sexes: [], method: DosageMethod.PROPORTIONAL, minimumWeightKg: "", maximumWeightKg: "",
    doseMgKg: "", volumeMl: "", maximumVolumeMl: "" };
}

export function newMedication(): MedicationDraft {
  return {
    id: crypto.randomUUID(), version: null, name: "", concentration: "",
    procedureIds: [], anesthesia: false, rules: [newMedicationRule()],
  };
}

export function medicationInput({ version, name, concentration, procedureIds, anesthesia, rules }: MedicationDraft): MedicationInput {
  return {
    version, name, concentration: concentration.trim(), procedureIds: procedureIds ?? [], anesthesia: Boolean(anesthesia),
    rules: rules.map(({ scopeReviewRequired: _review, priorDose: _priorDose, ...rule }) => rule),
  };
}
