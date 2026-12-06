import { ConcentrationUnit, DOSE_CONCENTRATION_UNIT, DosePerKgUnit, DosageMethod } from "../../../shared/medication-settings-contract.js";
import { DoseEvaluationStatus, evaluateMedicationDose } from "../../../shared/quick-attendance-contract.js";
import type { MedicationConcentrationUnit, MedicationDraft, MedicationInput, MedicationRule, MedicationRuleInput } from "./medication-types";

export function dosageFormula(rule: MedicationRuleInput, concentration: string, concentrationUnit: MedicationConcentrationUnit, weight?: string) {
  const decimal = (value: string) => value.replace(".", ",");
  if (rule.method === DosageMethod.FIXED) return `Volume = ${decimal(rule.volumeMl) || "volume cadastrado"} mL`;
  const unit = rule.doseUnit || DosePerKgUnit.MASS;
  const weightText = weight ? `${decimal(weight)} kg` : "peso em kg";
  const numerator = `(${decimal(rule.dosePerKg) || "dose"} ${unit} × ${weightText})`;
  const requiredUnit = DOSE_CONCENTRATION_UNIT[unit];
  const matchingConcentration = requiredUnit === concentrationUnit ? decimal(concentration) : "";
  return `Volume (mL) = ${numerator}${requiredUnit ? ` ÷ ${matchingConcentration || "concentração em"} ${requiredUnit}` : ""}`;
}

const doseMessages = {
  [DoseEvaluationStatus.INCOMPLETE]: "Preencha espécie, sexo e peso válido.",
  [DoseEvaluationStatus.NO_RULE]: "Sem regra para este animal",
  [DoseEvaluationStatus.AMBIGUOUS]: "Mais de uma regra para este animal",
  [DoseEvaluationStatus.INVALID]: "Revise a regra de dosagem",
  [DoseEvaluationStatus.PRECISION]: "Volume exige revisão de precisão",
  [DoseEvaluationStatus.READY]: "",
};

export function doseEvaluationMessage(result: ReturnType<typeof evaluateMedicationDose>) {
  const { estimate, status } = result;
  if (!estimate?.quantity) return doseMessages[status];
  const operator = estimate.below ? "<" : "≈";
  return `${operator} ${estimate.quantity.replace(".", ",")} mL · informe a dose aplicada`;
}

export function newMedicationRule(id = crypto.randomUUID(), concentrationUnit: MedicationConcentrationUnit = ConcentrationUnit.MASS): MedicationRule {
  return { id, speciesIds: [], sexes: [], method: DosageMethod.PROPORTIONAL, minimumWeightKg: "", maximumWeightKg: "",
    dosePerKg: "", doseUnit: defaultDoseUnit(concentrationUnit), volumeMl: "" };
}

export const defaultDoseUnit = (unit: MedicationConcentrationUnit) => unit === ConcentrationUnit.ACTIVITY ? DosePerKgUnit.ACTIVITY : DosePerKgUnit.MASS;

export function newMedication(): MedicationDraft {
  return {
    id: crypto.randomUUID(), version: null, name: "", concentration: "",
    concentrationUnit: ConcentrationUnit.MASS, procedureIds: [], rules: [newMedicationRule()],
  };
}

export function medicationInput({ version, name, concentration, concentrationUnit, procedureIds, rules }: MedicationDraft): MedicationInput {
  return {
    version, name, concentration: concentration.trim(), concentrationUnit, procedureIds: procedureIds ?? [],
    rules: rules.map(({ scopeReviewRequired: _review, priorDose: _priorDose, ...rule }) => rule),
  };
}
