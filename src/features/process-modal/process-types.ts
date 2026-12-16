import { ProcedureAction } from "../../../shared/request-procedure-contract.js";
import type { AnyRecord } from "../../types";
import type { QuickVisit } from "../quick-attendance/quick-attendance-model";

export enum ProcessPreviewStatus {
  LOADING = "loading",
  ERROR = "error",
  READY = "ready",
}

export type ProcessPreview = { id: string; protocol: string; municipalityId: string } & (
  | { status: ProcessPreviewStatus.LOADING | ProcessPreviewStatus.ERROR }
  | { status: ProcessPreviewStatus.READY; request: AnyRecord }
);

export interface AppointmentSlot {
  date: string;
  occurrenceKey?: string;
  slotTime?: string;
  locationName?: string;
  endTime?: string;
  kind?: string;
  publicName?: string;
  address?: string;
  addressUrl?: string;
}

export interface ProcedureTarget {
  animalIndex: number;
  requestTypeId: string;
}

// The procedure endpoint is the boundary to the saved health record.
export type HealthEdit = { animalIndex: number; doencas?: string; alergias?: string; microchip?: string };
export interface ClinicalBatch {
  health: HealthEdit[];
  results: ProcedureTarget[];
}

export interface ScheduleSelection {
  date: string;
  occurrenceKey: string;
  time: string;
}

export interface PrescriptionDraft {
  animalIndex: number;
  requestTypeId: string;
  text: string;
}

export type ProcedureOperation =
  | { action: typeof ProcedureAction.QUICK_ATTENDANCE; data: { visits: QuickVisit[] } }
  | { action: typeof ProcedureAction.REGISTER_ARRIVAL; data: ReceptionTarget & { intake?: IntakeCheck } }
  | { action: typeof ProcedureAction.RECORD_WEIGHT; data: ReceptionTarget & { weight: string } }
  | { action: typeof ProcedureAction.CONFIRM_MICROCHIP; data: { animalIndex: number } }
  | { action: typeof ProcedureAction.SAVE | typeof ProcedureAction.CLOSE; data: ClinicalBatch }
  | { action: typeof ProcedureAction.NO_SHOW; data: { results: ProcedureTarget[] } }
  | { action: typeof ProcedureAction.CONFIRM_SCHEDULE }
  | { action: typeof ProcedureAction.RESCHEDULE; data: { schedule: ScheduleSelection; reason: string } }
  | { action: typeof ProcedureAction.REMOVE; data: { target: ProcedureTarget; reason: string } }
  | { action: typeof ProcedureAction.PRESCRIPTION; data: { prescriptions: PrescriptionDraft[] } };

export type ProcessActionResult = { ok: true } | { ok: false; message: string; code?: string };

export type ProcessProcedure = AnyRecord & { requestTypeId: string; status: string; name: string; schedule?: AppointmentSlot | null };
export type ProcessAnimal = AnyRecord & { procedures: ProcessProcedure[] };

export type IntakeCheck = { cpf: string; documentsChecked: boolean; phoneChecked: boolean };
export type ReceptionTarget = { animalIndex: number; slotKey: string };
export type ReceptionVisit = ReceptionTarget & { animal: ProcessAnimal; animalId: string; schedule: AppointmentSlot;
  procedures: ProcessProcedure[]; weight: string; record?: { arrivedAt: string; weight?: string } };
export type ReceiveAction = (request: AnyRecord, operation: ProcedureOperation, title: string) => Promise<ProcessActionResult>;

export const procedureTargetKey = ({ animalIndex, requestTypeId }: ProcedureTarget) => JSON.stringify([animalIndex, requestTypeId]);
