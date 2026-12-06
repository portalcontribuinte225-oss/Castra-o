import type { ConcentrationUnit, DosePerKgUnit, DoseUnit, DosageMethod } from "../../../shared/medication-settings-contract.js";

export type MedicationUnit = typeof DoseUnit[keyof typeof DoseUnit];
export type MedicationDosageMethod = typeof DosageMethod[keyof typeof DosageMethod];
export type MedicationConcentrationUnit = typeof ConcentrationUnit[keyof typeof ConcentrationUnit];
export type MedicationDosePerKgUnit = typeof DosePerKgUnit[keyof typeof DosePerKgUnit];

export interface MedicationRuleInput {
  id: string;
  speciesIds: string[];
  sexes: string[];
  method: MedicationDosageMethod;
  minimumWeightKg: string;
  maximumWeightKg: string;
  dosePerKg: string;
  doseUnit: MedicationDosePerKgUnit | "";
  volumeMl: string;
}

export interface MedicationRule extends MedicationRuleInput {
  scopeReviewRequired?: boolean;
  priorDose?: string;
}

export interface MedicationInput {
  version: number | null;
  name: string;
  concentration: string;
  concentrationUnit: MedicationConcentrationUnit;
  procedureIds?: string[];
  rules: MedicationRuleInput[];
}

export interface Medication extends MedicationInput {
  id: string;
  version: number;
  rules: MedicationRule[];
}

export type MedicationDraft = Omit<Medication, "version"> & { version: number | null };

export interface MedicationSpecies { id: string; name: string }

export interface MedicationCatalog {
  medications: Medication[];
  species: MedicationSpecies[];
  procedures: MedicationSpecies[];
  canEditDosages: boolean;
}

export interface MedicationErrors {
  fields?: Partial<Record<"name" | "concentration" | "concentrationUnit" | "procedureIds", string>>;
  rules?: Record<string, string>;
}
