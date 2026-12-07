import { NotificationChannel } from "../../../shared/notification-contract.js";
import type { PublicRequestEvent } from "../../../shared/request-access-contract.js";
import type { RequestStatus } from "../../../shared/request-contract.js";
import type { RequestDocumentStage } from "../../../shared/document-reuse-contract.js";
import type { AppointmentSummaryData } from "../schedule-picker/appointment-summary";

export type AccessChannel = typeof NotificationChannel[keyof typeof NotificationChannel];

export interface PublicRequestStatus {
  protocol: string;
  status: typeof RequestStatus[keyof typeof RequestStatus];
  documentStage?: typeof RequestDocumentStage[keyof typeof RequestDocumentStage];
  appointment?: AppointmentSummaryData;
  events: { type: typeof PublicRequestEvent[keyof typeof PublicRequestEvent]; date: string }[];
}

export interface AccessSession {
  token: string;
  expiresIn: number;
  accountExists: boolean;
}

export interface AccessStartBody {
  municipalityId: string;
  cpf: string;
  channel: AccessChannel;
}
