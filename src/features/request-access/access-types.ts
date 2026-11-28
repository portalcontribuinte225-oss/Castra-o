import { NotificationChannel } from "../../../shared/notification-contract.js";
import type { PublicRequestEvent } from "../../../shared/request-access-contract.js";
import type { RequestStatus } from "../../../shared/request-contract.js";

export type AccessChannel = typeof NotificationChannel[keyof typeof NotificationChannel];

export interface PublicRequestStatus {
  protocol: string;
  status: typeof RequestStatus[keyof typeof RequestStatus];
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
