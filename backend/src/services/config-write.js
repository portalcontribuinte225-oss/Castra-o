import { DOCUMENT_TYPES_CONFIG_KEY, PERMISSION_GROUPS_CONFIG_KEY, REQUEST_TYPES_CONFIG_KEY } from "../../../shared/config-keys.js";
import { pool } from "../db/index.js";
import { lockConfigValue, readConfigValue, writeConfigValue } from "../repositories/config-values.js";
import { loadFutureRuleVisits } from "../repositories/adoption-visits.js";
import { SPECIES_CONFIG_KEY } from "../../../shared/breed-options-contract.js";
import { SCHEDULE_RULES_KEY } from "../../../shared/schedule-contract.js";
import { workspaceConfigSelection } from "../../../shared/config-permission-contract.js";
import { readSectorColor } from "../../../shared/sector-color-contract.js";
import { logAudit, AUDIT_ACTIONS } from "./audit.js";
import { normalizeDocumentPolicies } from "./config-document-policies.js";
import { decryptSecret, encryptSecret, encryptSecretStrict, isEncryptedSecret } from "./config-secret-cipher.js";
import { TEAMS_CONFIG_KEY } from "./config-permission.js";
import { testProviderKey } from "./documents/ai-document-validation.js";
import { httpError } from "./http-error.js";
import { lockMunicipalSchedule } from "./schedule/schedule-lock.js";
import { assertWhatsappNumberFree, prepareWhatsappCredentials } from "./whatsapp-credentials.js";
import { verifyStartFlowBinding } from "./whatsapp-start/flow-binding.js";

const RESERVATION_CONFIG_KEYS = new Set([SCHEDULE_RULES_KEY, REQUEST_TYPES_CONFIG_KEY, DOCUMENT_TYPES_CONFIG_KEY]);

export async function saveConfig({ key, input, municipalityId, audit }) {
  let client;
  let writeTransaction = false;
  try {
    client = await pool.connect();
    const locksConfigRow = [PERMISSION_GROUPS_CONFIG_KEY, TEAMS_CONFIG_KEY, SPECIES_CONFIG_KEY].includes(key);
    if (RESERVATION_CONFIG_KEYS.has(key) || locksConfigRow) {
      await client.query("BEGIN");
      writeTransaction = true;
    }
    if (RESERVATION_CONFIG_KEYS.has(key)) await lockMunicipalSchedule(client, municipalityId);
    if (locksConfigRow) await lockConfigValue(client, key, municipalityId);
    const value = await prepareConfigValue(key, input, municipalityId, client);
    if (key === SCHEDULE_RULES_KEY) {
      const visits = await loadFutureRuleVisits(client, { municipalityId });
      if (visits.length) {
        const stored = await readConfigValue(key, municipalityId, client);
        const previous = Array.isArray(stored) ? stored : [];
        const proposed = Array.isArray(value) ? value : [];
        if (visits.some(({ ruleId }) => ruleId && JSON.stringify(previous.find(({ id }) => id === ruleId))
          !== JSON.stringify(proposed.find(({ id }) => id === ruleId)))) {
          throw httpError(409, "Use o editor da Agenda para alterar uma regra com visitas de adoção marcadas.");
        }
      }
    }

    // A IA só pode ficar ativa com uma chave testada e aceita pelo provedor.
    // O teste só roda quando algo relevante mudou (chave/provider/model ou active passou a true),
    // para não gerar uma chamada paga ao provedor a cada salvamento de config não relacionada.
    if (key === "ai" && value.active) {
      const previous = value.__previous || {};
      const keyChanged = previous.apiKey !== value.apiKey && decryptSecret(previous.apiKey) !== decryptSecret(value.apiKey);
      const needsTest = !previous.active || keyChanged || previous.provider !== value.provider || previous.model !== value.model;

      if (needsTest) {
        const nextApiKey = decryptSecret(value.apiKey);
        if (value.apiKey && !nextApiKey) {
          throw httpError(503, "O armazenamento seguro da chave de IA está indisponível.");
        }
        const testResult = await testProviderKey(value.provider, { apiKey: nextApiKey, model: value.model });
        if (!testResult.valid) {
          throw httpError(400, testResult.error);
        }
        value.keyValid = true;
        value.lastValidatedAt = new Date().toISOString();
      } else {
        value.keyValid = previous.keyValid ?? true;
        value.lastValidatedAt = previous.lastValidatedAt || "";
      }
    }

    const row = await writeConfigValue(client, key, municipalityId, value);
    if (key !== "platform") {
      await logAudit(client, {
        ...audit,
        municipalityId,
        action: AUDIT_ACTIONS.CONFIG_UPDATE,
        entityType: "config",
        entityId: key,
        changes: configAuditChanges(key, municipalityId, value),
      });
    }

    if (writeTransaction) {
      await client.query("COMMIT");
      writeTransaction = false;
    }
    return row;
  } catch (error) {
    if (writeTransaction) await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client?.release();
  }
}

// What the audit keeps of a change, never the value of a secret. For WhatsApp, the name of the token variable when it changes.
function configAuditChanges(key, municipalityId, value) {
  if (key === "ai") return { key, municipalityId, provider: value.provider, model: value.model, active: Boolean(value.active) };
  const previousVariable = String(value?.__previous?.tokenVariable || "");
  if (key === "whatsapp" && value.tokenVariable !== previousVariable) {
    return { key, municipalityId, tokenVariable: { from: previousVariable, to: value.tokenVariable } };
  }
  return { key, municipalityId };
}

async function mergeTeamSectors(value, municipalityId, client) {
  const current = await readConfigValue(TEAMS_CONFIG_KEY, municipalityId, client);
  const sectors = value.sectors.map(({ color, ...sector }) => {
    const normalized = readSectorColor(color).color;
    return normalized ? { ...sector, color: normalized } : sector;
  });
  const sectorIds = new Set(sectors.map(({ id }) => id));
  const requestedUsers = new Map(value.users.map((user) => [user.id, user]));
  const users = Array.isArray(current?.users) ? current.users : [];
  const updateMembership = (user) => {
    const requested = requestedUsers.get(user?.id);
    if (!requested) return user;
    const ids = Array.isArray(requested.sectorIds) ? requested.sectorIds : [requested.sectorId];
    const selected = [...new Set(ids.filter((id) => sectorIds.has(id)))];
    return { ...user, sectorIds: selected, sectorId: selected[0] || "" };
  };
  return { ...current, sectors, users: users.map(updateMembership) };
}

async function prepareConfigValue(key, value = {}, municipalityId = null, client) {
  if (key === PERMISSION_GROUPS_CONFIG_KEY) return value.map((group) => ({ ...group, allowedConfigItems: workspaceConfigSelection(group.allowedConfigItems) }));
  if ([DOCUMENT_TYPES_CONFIG_KEY, REQUEST_TYPES_CONFIG_KEY].includes(key)) return normalizeDocumentPolicies(key, value);
  if (key === TEAMS_CONFIG_KEY) return mergeTeamSectors(value, municipalityId, client);
  if (!["ai", "whatsapp"].includes(key) || !value || typeof value !== "object") return value;
  const stored = await readConfigValue(key, municipalityId, client);
  const current = stored && typeof stored === "object" ? stored : {};
  if (key === "whatsapp") {
    const prepared = prepareWhatsappCredentials(current, value);
    await assertWhatsappNumberFree(client, municipalityId, prepared.phoneNumberId);
    await verifyStartFlowBinding(prepared, current, { municipalityId, database: client });
    Object.defineProperty(prepared, "__previous", { value: current, enumerable: false });
    return prepared;
  }
  const nextApiKey = String(value.apiKey || "").trim();
  const { clearApiKey, ...rest } = value;
  let apiKey = current.apiKey || "";
  if (clearApiKey === true) apiKey = "";
  else if (nextApiKey && nextApiKey !== decryptSecret(apiKey)) {
    try {
      apiKey = encryptSecretStrict(nextApiKey);
    } catch {
      throw Object.assign(new Error("O armazenamento seguro da chave de IA está indisponível."), { status: 503 });
    }
  } else if (apiKey && !isEncryptedSecret(apiKey)) apiKey = encryptSecret(apiKey);
  const merged = { ...current, ...rest, apiKey };
  if (clearApiKey === true) {
    merged.active = false;
    merged.keyValid = null;
    merged.lastValidatedAt = "";
  }
  // Expõe o valor já lido do banco sem entrar no JSON persistido, para
  // quem chamou não precisar refazer o mesmo SELECT logo em seguida.
  Object.defineProperty(merged, "__previous", { value: current, enumerable: false });
  return merged;
}
