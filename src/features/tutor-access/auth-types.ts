import { AuthAudience, ContactKind } from "../../../shared/auth-contract.js";
import { NotificationChannel } from "../../../shared/notification-contract.js";
import type { TutorDetails, TutorFieldsValues } from "../tutor-data/tutor-data";

export type AuthAudienceValue = typeof AuthAudience[keyof typeof AuthAudience];
export type AuthChannel = typeof NotificationChannel[keyof typeof NotificationChannel];
export type TutorContactKind = typeof ContactKind[keyof typeof ContactKind];

export interface AuthRequestOptions {
  signal?: AbortSignal;
  isCurrent?: () => boolean;
  // Replaces the stored session token for one request, e.g. a request tracking session.
  bearerToken?: string;
}

export interface SessionUser extends Partial<Omit<TutorDetails, "name">> {
  id: string;
  name: string;
  role: string;
  municipalityId?: string;
  municipalityName?: string;
  municipalityState?: string;
  cpf?: string;
  email?: string;
  phone?: string;
  mustChangePassword: boolean;
  profileComplete?: boolean;
}

export interface AuthChallenge {
  challengeId: string;
  expiresIn: number;
  retryAfter: number;
  serverNow?: string;
  expiresAt?: string;
  retryAt?: string;
  delivery?: Array<{ status?: string; reason?: string }>;
}

export interface RecoveryOption {
  id: string;
  channel: AuthChannel;
  maskedDestination: string;
}

export interface RecoveryOptions {
  recoveryToken: string;
  options: RecoveryOption[];
}

export interface RecoveryContext {
  audience: AuthAudienceValue;
  municipalityId: string;
}

export interface TutorProfile extends TutorFieldsValues {
  id: string;
  municipalityId: string;
  version: number;
  emailVerified: boolean;
  phoneVerified: boolean;
  emailVerifiedAt?: string | null;
  phoneVerifiedAt?: string | null;
}

