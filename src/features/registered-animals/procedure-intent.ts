import { AuthAudience } from "../../../shared/auth-contract.js";
import type { ScheduleKind } from "../../../shared/schedule-contract.js";
import type { SessionUser } from "../tutor-access/auth-types";
import type { ScheduleSelection } from "../process-modal/process-types";

export type PublicScheduleKind = typeof ScheduleKind[keyof typeof ScheduleKind];
export type PublicScheduleSelection = ScheduleSelection & { kind: PublicScheduleKind };

export interface ProcedureIntent {
  scheduleSelection?: PublicScheduleSelection;
  municipalityId: string;
  requestTypeId?: string;
  ownerId?: string;
}

export function bindProcedureIntent(intent: ProcedureIntent | null, user: SessionUser | null): ProcedureIntent | null {
  if (!intent || !user || user.role !== AuthAudience.TUTOR || user.municipalityId !== intent.municipalityId || (intent.ownerId && intent.ownerId !== user.id)) return null;
  return { ...intent, ownerId: user.id };
}
