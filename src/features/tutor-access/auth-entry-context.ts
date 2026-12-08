import { AuthAudience } from "../../../shared/auth-contract.js";
import type { AuthAudienceValue } from "./auth-types";

export enum AuthEntryOrigin { STAFF = "staff-entry", REGISTERED_ANIMAL = "registered-animal", REQUEST_ACCESS = "request-access" }
export interface AuthEntryContext { origin: AuthEntryOrigin; audience: AuthAudienceValue; municipalityId: string; initialCpf?: string }

export function createAuthEntryContext(origin: AuthEntryOrigin, municipalityId: string, cpf = ""): AuthEntryContext | null {
  const audience = origin === AuthEntryOrigin.STAFF ? AuthAudience.STAFF : AuthAudience.TUTOR;
  if (audience === AuthAudience.TUTOR && !municipalityId) return null;
  return { origin, audience, municipalityId, ...(origin === AuthEntryOrigin.REQUEST_ACCESS && cpf ? { initialCpf: cpf } : {}) };
}

export function authEntryKey(context: AuthEntryContext) { return `${context.origin}:${context.audience}:${context.municipalityId}`; }
