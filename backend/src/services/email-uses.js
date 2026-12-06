import { DeliveryCode } from "../../../shared/notification-contract.js";
import { EMAIL_ACTIVE_USES_CONFIG_KEY, isEmailUseActive, normalizeEmailActiveUses } from "../../../shared/email-contract.js";
import { emailUses, getEmailUse } from "../../../shared/email-uses-contract.js";
import { readConfigValue, updateConfigValue } from "../repositories/config-values.js";
import { loadMunicipalityIdentity } from "../repositories/municipality-identity.js";
import { AUDIT_ACTIONS } from "./audit.js";
import { isEmailAccountConfigured, readEmailAccount } from "./email-account.js";

function badRequest(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

export async function loadActiveEmailUses(municipalityId, database) {
  return normalizeEmailActiveUses(await readConfigValue(EMAIL_ACTIVE_USES_CONFIG_KEY, municipalityId, database));
}

// One row per message: what it is and whether the municipality turned it on.
export async function listEmailUses({ municipalityId = null, database } = {}) {
  const active = municipalityId ? await loadActiveEmailUses(municipalityId, database) : {};
  return emailUses.map(({ key, kind, label }) => ({
    key,
    kind,
    label,
    active: municipalityId ? isEmailUseActive(active, key) : false,
  }));
}

// Turning a use on needs the account integrated; turning it off is always allowed.
export async function setEmailUseActive({ municipalityId, use, active, audit, database, env = process.env } = {}) {
  if (!municipalityId) throw badRequest("Município não identificado.");
  if (!getEmailUse(use) || typeof active !== "boolean") throw badRequest("Informe a mensagem e se ela deve ficar ativa.");
  if (!await loadMunicipalityIdentity(municipalityId, database)) throw badRequest("Município não encontrado.", 404);
  if (active && !isEmailAccountConfigured(readEmailAccount(env))) throw badRequest("Só é possível ligar mensagens com a conta de e-mail integrada.");
  await updateConfigValue(EMAIL_ACTIVE_USES_CONFIG_KEY, municipalityId, (current) => ({ active: { ...normalizeEmailActiveUses(current), [use]: active } }), {
    database,
    audit: audit && { ...audit, action: AUDIT_ACTIONS.EMAIL_USE_UPDATE, entityType: "config", entityId: EMAIL_ACTIVE_USES_CONFIG_KEY, changes: { use, active } },
  });
}

// The single answer to "may this use be sent?". The municipal switch comes first: a use the municipality did not turn on is
// simply not in use (channel disabled), while one it turned on without the account integrated is a real gap (not configured).
// A null municipality is the platform itself (staff recovery), which has no switch.
export async function resolveEmailUse({ municipalityId = null, use, database, env = process.env } = {}) {
  if (municipalityId && !isEmailUseActive(await loadActiveEmailUses(municipalityId, database), use)) return { ok: false, code: DeliveryCode.CHANNEL_DISABLED };
  if (!getEmailUse(use) || !isEmailAccountConfigured(readEmailAccount(env))) return { ok: false, code: DeliveryCode.NOT_CONFIGURED };
  return { ok: true };
}
