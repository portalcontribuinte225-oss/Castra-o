import type { DoseUnit } from "../../../shared/medication-settings-contract.js";

export type MedicationUnit = typeof DoseUnit[keyof typeof DoseUnit];

export interface MedicationRuleInput {
  id: string;
  speciesIds: string[];
  breedIds: string[];
  sexes: string[];
  referenceQuantity: string;
  unit: MedicationUnit;
  referenceWeightKg: string;
}

export interface MedicationRule extends MedicationRuleInput {
  approval: { userId: string; registry: string; at: string } | null;
}

export interface MedicationInput {
  version: number | null;
  name: string;
  concentration: string;
  limits: { minimum: string; maximum: string; unit: MedicationUnit };
  rules: MedicationRuleInput[];
}

export interface Medication extends MedicationInput {
  id: string;
  version: number;
  rules: MedicationRule[];
}

export type MedicationDraft = Omit<Medication, "version"> & { version: number | null };

export interface MedicationSpecies { id: string; name: string }
export interface MedicationBreed extends MedicationSpecies { speciesId: string }

export interface MedicationCatalog {
  medications: Medication[];
  species: MedicationSpecies[];
  breeds: MedicationBreed[];
  canApprove: boolean;
}

export interface MedicationErrors {
  fields?: Partial<Record<"name" | "concentration" | "limits", string>>;
  rules?: Record<string, string>;
}
