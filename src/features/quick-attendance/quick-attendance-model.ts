import { isClosedRequest, isMicrochipProcedure, needsProcedureAssignment, resolveRequestProcedures } from "../../../shared/request-procedure-contract.js";
import { receptionVisits } from "../../../shared/request-reception-contract.js";
import { AttendanceDoseSource, MAX_ATTENDANCE_MEDICATIONS, attendanceWeight, doseWithinConfiguredMaximum, evaluateMedicationDose, isRoutineMedication } from "../../../shared/quick-attendance-contract.js";
import { positiveMedicationDecimal } from "../../../shared/medication-settings-contract.js";
import { scheduleDate } from "../../../shared/schedule-contract.js";
import type { AnyRecord } from "../../types";
import type { Medication, MedicationCatalog, MedicationRuleInput, MedicationUnit } from "../medication-settings/medication-types";
import type { ProcessAnimal, ProcessProcedure } from "../process-modal/process-types";

export type QuickMedication = Omit<Medication, "rules"> & { rules: MedicationRuleInput[] };
export type QuickOptions = Pick<MedicationCatalog, "species"> & { medications: QuickMedication[]; sexes: string[] };
export type AppliedMedication = { medicationId: string; version: number; quantity: string; unit: MedicationUnit;
  source: typeof AttendanceDoseSource[keyof typeof AttendanceDoseSource] };
export type QuickVisit = { animalIndex: number; requestTypeIds: string[]; weight: string; microchip: string; medications: AppliedMedication[] };
export type MedicationDraft = {
  id: string;
  medicationId: string;
  manual: boolean;
  quantity: string;
  unit: MedicationUnit | "";
  review: boolean;
  routine?: boolean;
  reviewedMedicationVersion?: number;
};
export type QuickDraft = { requestVersion: string; weight: string; microchip: string; requestTypeIds: string[]; medications: MedicationDraft[]; dismissed: string[] };

export interface QuickRow {
  key: string;
  request: AnyRecord;
  animal: ProcessAnimal;
  animalIndex: number;
  procedures: ProcessProcedure[];
  appointment: string;
  weight: string;
  blocked: string;
}

export const requestVersion = (request: AnyRecord) => request.updated_at || request.updatedAt || "";

export function quickRows(requests: AnyRecord[], types: AnyRecord[], today = ""): QuickRow[] {
  return requests.flatMap((request) => {
    if (isClosedRequest(request)) return [];
    return receptionVisits(request, resolveRequestProcedures(request, types))
      .filter(({ weight, schedule }) => weight && (!today || scheduleDate(schedule.date) === scheduleDate(today)))
      .map(({ animal, animalId, animalIndex, slotKey, procedures, schedule, weight }) => ({
        key: JSON.stringify([request.id, animalId, slotKey]), request, animal, animalIndex, procedures, weight,
        appointment: `${scheduleDate(schedule.date)} ${schedule.slotTime || ""}`,
        blocked: needsProcedureAssignment(request) ? "Defina o setor e o responsável na solicitação." : "",
      }));
  }).sort((a, b) => a.appointment.localeCompare(b.appointment));
}

export function initialQuickDraft(row: QuickRow): QuickDraft {
  return { requestVersion: requestVersion(row.request), weight: row.weight, requestTypeIds: row.procedures.map(({ requestTypeId }) => requestTypeId),
    microchip: row.procedures.find(({ name }) => isMicrochipProcedure(name))?.microchip || "", medications: [], dismissed: [] };
}

export function reviewQuickDraft(row: QuickRow, draft: QuickDraft): QuickDraft {
  const requestTypeIds = selectedQuickProcedures(row, draft).map(({ requestTypeId }) => requestTypeId);
  return { ...changeQuickWeight(draft, row.weight), requestTypeIds, requestVersion: requestVersion(row.request) };
}

export function selectedQuickProcedures(row: QuickRow, draft: QuickDraft) {
  return row.procedures.filter(({ requestTypeId }) => draft.requestTypeIds.includes(requestTypeId));
}

export function changeQuickWeight(draft: QuickDraft, weight: string): QuickDraft {
  if (attendanceWeight(draft.weight) === attendanceWeight(weight)) return { ...draft, weight };
  return { ...draft, weight, medications: draft.medications.map((item) => item.manual ? { ...item, review: true } : item) };
}

export function medicationValue(row: QuickRow, draft: QuickDraft, item: MedicationDraft, options: QuickOptions) {
  const medication = options.medications.find(({ id }) => id === item.medicationId);
  const calculation = item.manual ? null : evaluateMedicationDose(medication, row.animal, draft.weight, options);
  const suggestion = calculation?.dose;
  const catalogChanged = item.manual && medication !== undefined && item.reviewedMedicationVersion !== medication.version;
  const exceedsMaximum = item.manual && Boolean(item.quantity && item.unit && medication)
    && !doseWithinConfiguredMaximum(medication, row.animal, draft.weight, options, item.quantity, item.unit);
  return { medication, calculation, suggestion, catalogChanged, exceedsMaximum, requiresReview: item.review || catalogChanged, quantity: item.manual ? item.quantity : suggestion?.quantity || "",
    unit: item.manual ? item.unit : suggestion?.unit || item.unit };
}

export function quickMedications(row: QuickRow, draft: QuickDraft, options: QuickOptions): MedicationDraft[] {
  const entered = new Map(draft.medications.map((item) => [item.medicationId, item]));
  const procedureIds = selectedQuickProcedures(row, draft).map(({ requestTypeId }) => requestTypeId);
  const dismissed = new Set(draft.dismissed);
  const routine = options.medications.flatMap((medication): MedicationDraft[] => {
    if (dismissed.has(medication.id) || !isRoutineMedication(medication, row.animal, procedureIds, options)) return [];
    const item = entered.get(medication.id);
    if (item && !item.routine) return [];
    return [item ?? { id: medication.id, medicationId: medication.id, manual: false, quantity: "", unit: "", review: false, routine: true }];
  });
  const routineIds = new Set(routine.map(({ id }) => id));
  return [...routine, ...draft.medications.filter(({ id }) => !routineIds.has(id))];
}

export function chipSelected(row: QuickRow, draft: QuickDraft) {
  return selectedQuickProcedures(row, draft).some(({ name }) => isMicrochipProcedure(name));
}

export function quickVisit(row: QuickRow, draft: QuickDraft, options: QuickOptions): QuickVisit | null {
  if (row.blocked || requestVersion(row.request) !== draft.requestVersion) return null;
  const weight = attendanceWeight(draft.weight);
  const procedures = selectedQuickProcedures(row, draft);
  const requiresChip = procedures.some(({ name }) => isMicrochipProcedure(name));
  const microchip = requiresChip ? draft.microchip.trim().toUpperCase() : "";
  if (!weight || weight !== row.weight || !procedures.length || (requiresChip && !/^[A-Z0-9]{4,32}$/.test(microchip))) return null;
  const medications: AppliedMedication[] = [];
  const entries = quickMedications(row, draft, options);
  if (entries.length > MAX_ATTENDANCE_MEDICATIONS) return null;
  for (const item of entries) {
    const { medication, quantity, unit, requiresReview, exceedsMaximum } = medicationValue(row, draft, item, options);
    const value = positiveMedicationDecimal(quantity);
    if (!medication || !value || !unit || requiresReview || exceedsMaximum) return null;
    medications.push({ medicationId: medication.id, version: medication.version, unit, quantity: value,
      source: item.manual ? AttendanceDoseSource.MANUAL : AttendanceDoseSource.SUGGESTED });
  }
  return { animalIndex: row.animalIndex, requestTypeIds: procedures.map(({ requestTypeId }) => requestTypeId), weight, microchip, medications };
}
