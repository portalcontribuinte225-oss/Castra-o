import { isClosedRequest, isMicrochipProcedure, needsProcedureAssignment, ProcedureStatus, resolveRequestProcedures } from "../../../shared/request-procedure-contract.js";
import { AttendanceDoseSource, MAX_ATTENDANCE_MEDICATIONS, attendanceWeight, isRoutineMedication, suggestAttendanceDose } from "../../../shared/quick-attendance-contract.js";
import { positiveMedicationDecimal } from "../../../shared/medication-settings-contract.js";
import { scheduleDate } from "../../../shared/schedule-contract.js";
import type { AnyRecord } from "../../types";
import type { Medication, MedicationCatalog, MedicationRuleInput, MedicationUnit } from "../medication-settings/medication-types";
import type { ProcessAnimal, ProcessProcedure } from "../process-modal/process-types";

export type QuickMedication = Omit<Medication, "rules"> & { rules: MedicationRuleInput[] };
export type QuickOptions = Pick<MedicationCatalog, "species" | "breeds"> & { medications: QuickMedication[]; sexes: string[] };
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
  blocked: string;
}

export const requestVersion = (request: AnyRecord) => request.updated_at || request.updatedAt || "";

export function quickRows(requests: AnyRecord[], types: AnyRecord[], today = ""): QuickRow[] {
  return requests.flatMap((request) => {
    if (isClosedRequest(request)) return [];
    return resolveRequestProcedures(request, types).flatMap((animal: ProcessAnimal, animalIndex) => {
      const procedures = animal.procedures.filter(({ status, schedule }) => status === ProcedureStatus.SCHEDULED
        && (!today || scheduleDate(schedule?.date) === scheduleDate(today)));
      if (!procedures.length) return [];
      const appointment = procedures.map(({ schedule }) => `${scheduleDate(schedule?.date)} ${schedule?.slotTime || ""}`).sort()[0];
      const animalId = animal.id || (animalIndex === 0 ? request.animal_id : "");
      const blocked = !animalId ? "Confira o vínculo do animal no atendimento completo."
        : needsProcedureAssignment(request) ? "Atribua um setor e um responsável no atendimento completo." : "";
      return [{ key: `${request.id}:${animalIndex}:${animalId}`, request, animal, animalIndex, procedures, appointment, blocked }];
    });
  }).sort((a, b) => a.appointment.localeCompare(b.appointment));
}

export function initialQuickDraft(row: QuickRow): QuickDraft {
  const firstDate = row.appointment.slice(0, 10).trim();
  const firstDayProcedures = row.procedures.filter(({ schedule }) => scheduleDate(schedule?.date) === firstDate);
  return { requestVersion: requestVersion(row.request), weight: "", requestTypeIds: firstDayProcedures.map(({ requestTypeId }) => requestTypeId),
    microchip: firstDayProcedures.find(({ name }) => isMicrochipProcedure(name))?.microchip || "", medications: [], dismissed: [] };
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
  const suggestion = item.manual ? null : suggestAttendanceDose(medication, row.animal, draft.weight, options);
  const catalogChanged = item.manual && medication !== undefined && item.reviewedMedicationVersion !== medication.version;
  return { medication, suggestion, catalogChanged, requiresReview: item.review || catalogChanged, quantity: item.manual ? item.quantity : suggestion?.quantity || "",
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
  if (!weight || !procedures.length || (requiresChip && !/^[A-Z0-9]{4,32}$/.test(microchip))) return null;
  const medications: AppliedMedication[] = [];
  const entries = quickMedications(row, draft, options);
  if (entries.length > MAX_ATTENDANCE_MEDICATIONS) return null;
  for (const item of entries) {
    const { medication, quantity, unit, requiresReview } = medicationValue(row, draft, item, options);
    const value = positiveMedicationDecimal(quantity);
    if (!medication || !value || !unit || requiresReview) return null;
    medications.push({ medicationId: medication.id, version: medication.version, unit, quantity: value,
      source: item.manual ? AttendanceDoseSource.MANUAL : AttendanceDoseSource.SUGGESTED });
  }
  return { animalIndex: row.animalIndex, requestTypeIds: procedures.map(({ requestTypeId }) => requestTypeId), weight, microchip, medications };
}
