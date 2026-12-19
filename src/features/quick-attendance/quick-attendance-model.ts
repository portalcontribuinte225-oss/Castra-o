import { isClosedRequest, isMicrochipProcedure, needsProcedureAssignment, resolveRequestProcedures, submissionRequestTypes } from "../../../shared/request-procedure-contract.js";
import { isValidMicrochip } from "../../../shared/animal-contract.js";
import { receptionVisits } from "../../../shared/request-reception-contract.js";
import { AttendanceDoseSource, MAX_ATTENDANCE_MEDICATIONS, attendanceWeight, evaluateMedicationDose, isRoutineMedication } from "../../../shared/quick-attendance-contract.js";
import { DoseUnit, positiveMedicationDecimal } from "../../../shared/medication-settings-contract.js";
import { scheduleDate } from "../../../shared/schedule-contract.js";
import type { AnyRecord } from "../../types";
import type { Medication, MedicationCatalog, MedicationRuleInput, MedicationUnit } from "../medication-settings/medication-types";
import type { ProcessAnimal, ProcessProcedure } from "../process-modal/process-types";

export type QuickMedication = Omit<Medication, "rules"> & { rules: MedicationRuleInput[] };
export type QuickOptions = Pick<MedicationCatalog, "species"> & { medications: QuickMedication[]; sexes: string[] };
export type AppliedMedication = { medicationId: string; version: number; quantity: string; unit: MedicationUnit;
  source: typeof AttendanceDoseSource[keyof typeof AttendanceDoseSource] };
export type QuickVisit = { animalIndex: number; slotKey: string; requestTypeIds: string[]; weight: string; microchip: string; medications: AppliedMedication[] };
export type MedicationDraft = {
  id: string;
  medicationId: string;
  manual: boolean;
  quantity: string;
  unit: MedicationUnit | "";
  unitLocked?: boolean;
  review: boolean;
  routine?: boolean;
  reviewedMedicationVersion?: number;
};
export type QuickDraft = { requestVersion: string; weight: string; microchip: string; requestTypeIds: string[]; medications: MedicationDraft[]; dismissed: string[] };

export type QuickProcedureOption = Pick<ProcessProcedure, "requestTypeId" | "name">;

export interface QuickRow {
  key: string;
  request: AnyRecord;
  animal: ProcessAnimal;
  animalIndex: number;
  slotKey: string;
  procedures: ProcessProcedure[];
  // The visit's scheduled procedures, then the municipality's other procedures the animal does not have in the request.
  procedureOptions: QuickProcedureOption[];
  appointment: string;
  weight: string;
  blocked: string;
}

export const requestVersion = (request: AnyRecord) => request.updated_at || request.updatedAt || "";

export function quickRows(requests: AnyRecord[], types: AnyRecord[], today = ""): QuickRow[] {
  return requests.flatMap((request) => {
    if (isClosedRequest(request)) return [];
    const available = submissionRequestTypes(types, request.municipality_id, true);
    return receptionVisits(request, resolveRequestProcedures(request, types))
      .filter(({ weight, schedule }) => weight && (!today || scheduleDate(schedule.date) === scheduleDate(today)))
      .map(({ animal, animalId, animalIndex, slotKey, procedures, schedule, weight }) => ({
        key: JSON.stringify([request.id, animalId, slotKey]), request, animal, animalIndex, slotKey, procedures, weight,
        procedureOptions: [...procedures, ...available.flatMap(({ id, name }) =>
          animal.procedures.some(({ requestTypeId }) => requestTypeId === id) ? [] : [{ requestTypeId: id, name }])],
        appointment: `${scheduleDate(schedule.date)} ${schedule.slotTime || ""}`,
        blocked: needsProcedureAssignment(request) ? "Defina o setor e o responsável na solicitação." : "",
      }));
  }).sort((a, b) => a.appointment.localeCompare(b.appointment));
}

export function initialQuickDraft(row: QuickRow): QuickDraft {
  const savedChip = row.procedures.find(({ name, requestTypeId }) => isMicrochipProcedure(name, requestTypeId))?.microchip;
  return { requestVersion: requestVersion(row.request), weight: row.weight, requestTypeIds: row.procedures.map(({ requestTypeId }) => requestTypeId),
    microchip: row.animal.confirmedMicrochip || savedChip || row.animal.declaredMicrochip || row.animal.microchip || "",
    medications: [], dismissed: [] };
}

export function reviewQuickDraft(row: QuickRow, draft: QuickDraft): QuickDraft {
  const current = changeQuickProcedures(row, draft, draft.requestTypeIds);
  return { ...changeQuickWeight(current, row.weight), microchip: row.animal.confirmedMicrochip || draft.microchip,
    requestVersion: requestVersion(row.request) };
}

export function selectedQuickProcedures(row: QuickRow, draft: QuickDraft) {
  return row.procedureOptions.filter(({ requestTypeId }) => draft.requestTypeIds.includes(requestTypeId));
}

export function changeQuickProcedures(row: QuickRow, draft: QuickDraft, ids: string[]): QuickDraft {
  return { ...draft, requestTypeIds: row.procedureOptions.map(({ requestTypeId }) => requestTypeId).filter((id) => ids.includes(id)) };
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
  const quantity = item.manual ? item.quantity : suggestion?.quantity || "";
  return { medication, calculation, suggestion, catalogChanged, requiresReview: item.review || catalogChanged, quantity,
    normalizedQuantity: positiveMedicationDecimal(quantity), unit: item.manual ? item.unit : suggestion?.unit || item.unit };
}

type DoseEdit = Pick<Partial<MedicationDraft>, "quantity" | "unit">;

export function editMedicationDose(item: MedicationDraft, dose: ReturnType<typeof medicationValue>, edit: DoseEdit): Partial<MedicationDraft> {
  if (item.manual) return edit;
  return { manual: true, unit: dose.unit || DoseUnit.VOLUME, unitLocked: Boolean(dose.suggestion),
    reviewedMedicationVersion: dose.medication?.version, ...edit };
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

export function quickVisit(row: QuickRow, draft: QuickDraft, options: QuickOptions): QuickVisit | null {
  if (row.blocked || requestVersion(row.request) !== draft.requestVersion) return null;
  const weight = attendanceWeight(draft.weight);
  const procedures = selectedQuickProcedures(row, draft);
  const requiresChip = procedures.some(({ name, requestTypeId }) => isMicrochipProcedure(name, requestTypeId));
  const confirmed = row.animal.confirmedMicrochip;
  const microchip = confirmed && !requiresChip ? "" : confirmed || draft.microchip;
  if (!weight || weight !== row.weight || !procedures.length || ((requiresChip || microchip) && !isValidMicrochip(microchip))) return null;
  const known = [...row.procedureOptions, ...row.animal.procedures].map(({ requestTypeId }) => requestTypeId);
  if (draft.requestTypeIds.some((id) => !known.includes(id))) return null;
  const medications: AppliedMedication[] = [];
  const entries = quickMedications(row, draft, options);
  if (entries.length > MAX_ATTENDANCE_MEDICATIONS) return null;
  for (const item of entries) {
    const { medication, normalizedQuantity, unit, requiresReview } = medicationValue(row, draft, item, options);
    if (!medication || !normalizedQuantity || !unit || requiresReview) return null;
    medications.push({ medicationId: medication.id, version: medication.version, unit, quantity: normalizedQuantity,
      source: item.manual ? AttendanceDoseSource.MANUAL : AttendanceDoseSource.SUGGESTED });
  }
  return { animalIndex: row.animalIndex, slotKey: row.slotKey, requestTypeIds: procedures.map(({ requestTypeId }) => requestTypeId),
    weight, microchip: microchip.toUpperCase(), medications };
}
