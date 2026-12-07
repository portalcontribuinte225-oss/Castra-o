import { Router } from "express";
import { pool } from "../db/index.js";
import { auth, optionalAuth, requireConfigItem, requireRole } from "../middleware/auth.js";
import { isGlobalUser, isMasterUser, isMunicipalAdmin, isInternalUser, MUNICIPALITY_ADMIN_ROLE, pickMunicipalityId } from "../tenant.js";
import { logAudit, auditCtx, AUDIT_ACTIONS } from "../services/audit.js";
import { decryptSecret, encryptSecret, encryptSecretStrict, isEncryptedSecret } from "../services/config-secret-cipher.js";
import { assertWhatsappNumberFree, prepareWhatsappCredentials, publicWhatsappConfig } from "../services/whatsapp-credentials.js";
import { verifyStartFlowBinding } from "../services/whatsapp-start/flow-binding.js";
import { testProviderKey } from "../services/documents/ai-document-validation.js";
import { BREEDS_CONFIG_KEY } from "../services/breed-defaults.js";
import { NEIGHBORHOODS_CONFIG_KEY, buildDefaultNeighborhoods, normalizeNeighborhoodName } from "../services/neighborhood-defaults.js";
import { normalizeDocumentReusePolicy, validateDocumentReusePolicy } from "../../../shared/document-reuse-contract.js";
import { lockMunicipalSchedule } from "../services/schedule/schedule-lock.js";
import { TEAMS_CONFIG_KEY, userHasConfigItem } from "../services/config-permission.js";
import { LEGACY_ENVIRONMENT_CONFIG_ITEM, WORKSPACE_ACTION_FIELD, WorkspaceAction, WorkspaceConfig, WorkspaceMenu, workspaceConfigSelection } from "../../../shared/config-permission-contract.js";
import { ClinicalRecordPermission } from "../../../shared/animal-history-contract.js";
import { SPECIES_CONFIG_KEY } from "../../../shared/breed-options-contract.js";
import { SCHEDULE_RULES_KEY } from "../../../shared/schedule-contract.js";
import { ATTENDANCE_PERMISSION_FIELD, isAttendancePermission } from "../../../shared/whatsapp-attendance-contract.js";
import { readSectorColor } from "../../../shared/sector-color-contract.js";
import { lockConfigValue, readConfigValue, updateConfigValue } from "../repositories/config-values.js";
import { isUuid } from "../repositories/request-tracking.js";
import { httpError } from "../services/http-error.js";
import { loadFutureRuleVisits } from "../repositories/adoption-visits.js";

const router = Router();
const PERMISSION_GROUPS_KEY = "permission_groups";
const RESERVATION_CONFIG_KEYS = new Set([
  SCHEDULE_RULES_KEY, "castragestao:request-types", "castragestao:document-types",
]);


// Keys that fall back to factory defaults when the municipality has no row yet. WhatsApp starts empty, so the master can still
// see which token variables the server holds before saving anything.
const DEFAULT_CONFIG_VALUE_BUILDERS = {
  [BREEDS_CONFIG_KEY]: () => [],
  [NEIGHBORHOODS_CONFIG_KEY]: buildDefaultNeighborhoods,
  whatsapp: () => ({}),
};

// Keys de configuração que expõem dados sensíveis (usuários, permissões)
// e que portanto exigem autenticação para leitura
const SENSITIVE_CONFIG_KEYS = new Set([
  TEAMS_CONFIG_KEY,
  PERMISSION_GROUPS_KEY,
]);

// Keys cujas alterações são registradas em audit_logs (nunca inclui o valor de secrets).
// Separada de SENSITIVE_CONFIG_KEYS porque esta não deve exigir autenticação para leitura.
const AUDITED_CONFIG_KEYS = new Set([...SENSITIVE_CONFIG_KEYS, "ai"]);

// Keys de configuração restritas a usuários globais (configurações de plataforma)
const GLOBAL_ONLY_CONFIG_KEYS = new Set([
  "platform",
]);

// Config keys that are publicly readable after publicConfigValue sanitization,
// but writable only by municipal or global admins. Each municipality stores its
// own row through municipality_id; operational roles cannot write here.
const MUNICIPAL_ADMIN_WRITE_CONFIG_KEYS = new Set([
  "ai",
  "castragestao:request-types",
  "whatsapp",
  "castragestao:document-types",
  SPECIES_CONFIG_KEY,
  BREEDS_CONFIG_KEY,
  NEIGHBORHOODS_CONFIG_KEY,
  TEAMS_CONFIG_KEY,
  SCHEDULE_RULES_KEY,
  PERMISSION_GROUPS_KEY,
]);

const MUNICIPAL_ONLY_CONFIG_KEYS = new Set(MUNICIPAL_ADMIN_WRITE_CONFIG_KEYS);

// Integration credentials stay in each municipality's row, but only the platform's administrator writes them.
const MASTER_WRITE_CONFIG_KEYS = new Set(["whatsapp"]);

const CONFIG_WRITE_ITEMS = new Map([
  ["ai", WorkspaceConfig.AI],
  ["whatsapp", WorkspaceConfig.WHATSAPP],
  [TEAMS_CONFIG_KEY, WorkspaceConfig.SECTORS],
  [PERMISSION_GROUPS_KEY, WorkspaceConfig.PERMISSIONS],
  ["castragestao:request-types", WorkspaceConfig.REQUEST_SETTINGS],
  ["castragestao:document-types", WorkspaceConfig.REQUEST_SETTINGS],
  [SPECIES_CONFIG_KEY, WorkspaceConfig.ANIMAL_CLASSIFICATION],
  [BREEDS_CONFIG_KEY, WorkspaceConfig.ANIMAL_CLASSIFICATION],
  [NEIGHBORHOODS_CONFIG_KEY, WorkspaceConfig.NEIGHBORHOODS],
  [SCHEDULE_RULES_KEY, WorkspaceConfig.SCHEDULE_RULES],
]);

// ── Validadores de estrutura para chaves críticas ─────────────────────────

/**
 * Valida a estrutura de um array de permission groups.
 * Impede salvar valores inválidos que corrompam o sistema de permissões.
 */
function validatePermissionGroups(value) {
  if (!Array.isArray(value)) return "permission_groups deve ser um array";
  const validMenus = new Set(Object.values(WorkspaceMenu));
  const validItems = new Set([...Object.values(WorkspaceConfig), LEGACY_ENVIRONMENT_CONFIG_ITEM, ClinicalRecordPermission.WRITE]);
  const validActions = new Set(Object.values(WorkspaceAction));
  for (const group of value) {
    if (!group || typeof group !== "object") return "Cada grupo deve ser um objeto";
    if (!group.id || typeof group.id !== "string") return "Cada grupo deve ter um id (string)";
    if (!group.name || typeof group.name !== "string") return "Cada grupo deve ter um name (string)";
    if (!Array.isArray(group.allowedMenuItems)) return `Grupo '${group.id}': allowedMenuItems deve ser array`;
    if (!Array.isArray(group.allowedConfigItems)) return `Grupo '${group.id}': allowedConfigItems deve ser array`;
    for (const item of group.allowedMenuItems) {
      if (!validMenus.has(item)) return `Item de menu inválido: '${item}'`;
    }
    for (const item of group.allowedConfigItems) {
      if (!validItems.has(item)) return `Item de config inválido: '${item}'`;
    }
    const actions = group[WORKSPACE_ACTION_FIELD];
    if (actions !== undefined && (!Array.isArray(actions) || actions.some((action) => !validActions.has(action)))) {
      return `Grupo '${group.id}': ações do sistema inválidas`;
    }
    // Groups saved before the service desk have no list of its permissions.
    const attendanceItems = group[ATTENDANCE_PERMISSION_FIELD];
    if (attendanceItems !== undefined && !Array.isArray(attendanceItems)) return `Grupo '${group.id}': ${ATTENDANCE_PERMISSION_FIELD} deve ser array`;
    for (const item of attendanceItems || []) {
      if (!isAttendancePermission(item)) return `Item da central de atendimento inválido: '${item}'`;
    }
  }
  return null; // válido
}

/**
 * Valida a estrutura de castragestao:teams.
 * Garante que setores e usuários do time tenham estrutura mínima esperada.
 */
function validateTeams(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return "castragestao:teams deve ser um objeto";
  }
  if (!Array.isArray(value.sectors)) return "teams.sectors deve ser um array";
  if (!Array.isArray(value.users)) return "teams.users deve ser um array";
  for (const sector of value.sectors) {
    if (!sector?.id || !sector?.name) return "Cada setor deve ter id e name";
    if (!readSectorColor(sector.color).valid) return "A cor do setor deve estar no formato #RRGGBB.";
  }
  for (const user of value.users) {
    if (!user?.id) return "Cada usuário do time deve ter id";
  }
  return null;
}

// The neighborhoods a municipality registers: a list of named items, with no repeated name.
function validateNeighborhoods(value) {
  if (!Array.isArray(value)) return "Os bairros devem ser uma lista.";
  if (value.length > 2000) return "Limite de 2000 bairros.";
  const names = new Set();
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return "Bairro inválido.";
    const name = typeof item.name === "string" ? item.name.trim() : "";
    if (!name || name.length > 120) return "Informe o nome do bairro com até 120 caracteres.";
    const key = normalizeNeighborhoodName(name);
    if (names.has(key)) return `O bairro "${name}" está repetido.`;
    names.add(key);
  }
  return null;
}

function validateDocumentPolicies(key, value) {
  if (!["castragestao:document-types", "castragestao:request-types"].includes(key)) return null;
  if (!Array.isArray(value)) return "A configuração deve conter uma lista.";
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return "Tipo inválido.";
    if (key === "castragestao:request-types" && item.documents !== undefined && !Array.isArray(item.documents)) return "Os documentos do pedido devem conter uma lista.";
    const documents = key === "castragestao:document-types" ? [item] : item.documents || [];
    for (const document of documents) {
      const error = validateDocumentReusePolicy(document);
      if (error) return error;
    }
  }
  return null;
}

function normalizeDocumentPolicies(key, value) {
  if (!Array.isArray(value)) return value;
  if (key === "castragestao:document-types") return value.map((item) => ({ ...item, ...normalizeDocumentReusePolicy(item) }));
  if (key === "castragestao:request-types") return value.map((item) => ({ ...item,
    ...(Array.isArray(item.documents) ? { documents: item.documents.map((document) => ({ ...document, ...normalizeDocumentReusePolicy(document) })) } : {}) }));
  return value;
}

// ── GET /:key ─────────────────────────────────────────────────────────────

router.get("/:key", optionalAuth, async (req, res) => {
  const key = req.params.key;
  if (!GLOBAL_ONLY_CONFIG_KEYS.has(key) && !MUNICIPAL_ONLY_CONFIG_KEYS.has(key)) {
    return res.status(404).json({ error: "Configuração não disponível." });
  }

  // Chaves sensíveis exigem autenticação
  if (SENSITIVE_CONFIG_KEYS.has(key) && !req.user) {
    return res.status(401).json({ error: "Autenticação necessária para esta configuração." });
  }
  if (SENSITIVE_CONFIG_KEYS.has(key) && !isInternalUser(req.user)) {
    return res.status(403).json({ error: "Configuração restrita à equipe do município." });
  }
  // Chaves globais exigem usuário global
  if (GLOBAL_ONLY_CONFIG_KEYS.has(key) && !isGlobalUser(req.user)) {
    return res.status(403).json({ error: "Configuração restrita à administração global." });
  }

  const municipalityId = pickMunicipalityId(req);

  if (MUNICIPAL_ONLY_CONFIG_KEYS.has(key) && !municipalityId) {
    if (key === "ai") return res.json(null);
    return res.status(400).json({ error: "Selecione um município para consultar esta configuração." });
  }

  const query = municipalityId
    ? { text: "SELECT value FROM config WHERE key=$1 AND municipality_id=$2", values: [key, municipalityId] }
    : { text: "SELECT value FROM config WHERE key=$1 AND municipality_id IS NULL", values: [key] };

  try {
    const { rows } = await pool.query(query.text, query.values);
    if (!rows[0]) {
      const buildDefault = DEFAULT_CONFIG_VALUE_BUILDERS[key];
      return res.json(buildDefault ? publicConfigValue(key, buildDefault(), req.user) : null);
    }
    res.json(publicConfigValue(key, rows[0].value, req.user));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.patch(`/${PERMISSION_GROUPS_KEY}/:id`, auth, requireRole(MUNICIPALITY_ADMIN_ROLE), requireConfigItem(WorkspaceConfig.PERMISSIONS), async (req, res) => {
  const municipalityId = pickMunicipalityId(req);
  if (!municipalityId) return res.status(400).json({ error: "Selecione um município para salvar o grupo." });
  const { id } = req.params;
  const { create, group } = req.body || {};
  if (typeof create !== "boolean" || !group || typeof group.name !== "string" || !group.name.trim() || !Array.isArray(group[WORKSPACE_ACTION_FIELD])) {
    return res.status(400).json({ error: "Informe o nome e as permissões do grupo." });
  }
  const { name, allowedMenuItems, allowedConfigItems } = group;
  const next = { id, name: name.trim(), active: group.active !== false, allowedMenuItems, allowedConfigItems,
    [WORKSPACE_ACTION_FIELD]: group[WORKSPACE_ACTION_FIELD], [ATTENDANCE_PERMISSION_FIELD]: group[ATTENDANCE_PERMISSION_FIELD] };
  const validationError = validatePermissionGroups([next]);
  if (validationError) return res.status(400).json({ error: validationError });
  next.allowedConfigItems = workspaceConfigSelection(allowedConfigItems).filter((item) => item !== ClinicalRecordPermission.WRITE);
  try {
    const value = await updateConfigValue(PERMISSION_GROUPS_KEY, municipalityId, (current = []) => {
      if (!Array.isArray(current)) throw httpError(409, "Não foi possível carregar os grupos atuais do município.");
      const existing = current.find((item) => item?.id === id);
      if (create) {
        if (existing) throw httpError(409, "Já existe um grupo com esse identificador.");
        return [...current, next];
      }
      if (!existing) throw httpError(404, "O grupo não está mais disponível neste município.");
      return current.map((item) => item?.id === id ? { ...item, ...next } : item);
    }, { audit: { ...auditCtx(req), action: AUDIT_ACTIONS.CONFIG_UPDATE, entityType: "config", entityId: PERMISSION_GROUPS_KEY,
      changes: { key: PERMISSION_GROUPS_KEY, municipalityId, groupId: id } } });
    res.json({ value });
  } catch (error) {
    res.status(error.status || 500).json({ error: error.status ? error.message : "Não foi possível salvar o grupo de permissão." });
  }
});

// ── PUT /:key ─────────────────────────────────────────────────────────────

router.put("/:key", auth, async (req, res) => {
  const key = req.params.key;
  if (!GLOBAL_ONLY_CONFIG_KEYS.has(key) && !MUNICIPAL_ONLY_CONFIG_KEYS.has(key)) {
    return res.status(403).json({ error: "Alteração de configuração não autorizada." });
  }

  // Chaves globais só podem ser salvas por usuários globais
  if (GLOBAL_ONLY_CONFIG_KEYS.has(key) && !isGlobalUser(req.user)) {
    return res.status(403).json({ error: "Configuração restrita à administração global." });
  }
  // Restricted-write keys: public read, but only municipal or global admins can save.
  if (MUNICIPAL_ADMIN_WRITE_CONFIG_KEYS.has(key) && !isGlobalUser(req.user) && !isMunicipalAdmin(req.user)) {
    return res.status(403).json({ error: "Configuração restrita à administração municipal." });
  }
  if (MASTER_WRITE_CONFIG_KEYS.has(key) && !isMasterUser(req.user)) {
    return res.status(403).json({ error: "Configuração restrita ao administrador da plataforma." });
  }
  if (key === "ai" && (String(req.body?.apiKey || "").trim() || req.body?.clearApiKey === true) && !isMasterUser(req.user)) {
    return res.status(403).json({ error: "A chave de IA é gerenciada pelo administrador da plataforma." });
  }

  const municipalityId = pickMunicipalityId(req);

  if (MUNICIPAL_ONLY_CONFIG_KEYS.has(key) && !municipalityId) {
    return res.status(400).json({ error: "Selecione um município para salvar esta configuração." });
  }
  const documentPolicyError = validateDocumentPolicies(key, req.body);
  if (documentPolicyError) return res.status(400).json({ error: documentPolicyError });

  // Valida estrutura para chaves críticas de permissão
  if (key === PERMISSION_GROUPS_KEY) {
    const validationError = validatePermissionGroups(req.body);
    if (validationError) return res.status(400).json({ error: validationError });
  }
  if (key === NEIGHBORHOODS_CONFIG_KEY) {
    const validationError = validateNeighborhoods(req.body);
    if (validationError) return res.status(400).json({ error: validationError });
  }
  if (key === TEAMS_CONFIG_KEY) {
    const validationError = validateTeams(req.body);
    if (validationError) return res.status(400).json({ error: validationError });
  }

  let client;
  let writeTransaction = false;
  try {
    const configItem = CONFIG_WRITE_ITEMS.get(key);
    if (configItem && !(await userHasConfigItem(req.user, configItem))) {
      return res.status(403).json({ error: "Sem permissão para esta configuração." });
    }
    client = await pool.connect();
    const locksConfigRow = key === PERMISSION_GROUPS_KEY || key === TEAMS_CONFIG_KEY;
    if (RESERVATION_CONFIG_KEYS.has(key) || locksConfigRow) {
      await client.query("BEGIN");
      writeTransaction = true;
    }
    if (RESERVATION_CONFIG_KEYS.has(key)) await lockMunicipalSchedule(client, municipalityId);
    if (locksConfigRow) await lockConfigValue(client, key, municipalityId);
    const value = await prepareConfigValue(key, req.body, municipalityId, client);
    if (key === SCHEDULE_RULES_KEY) {
      const visits = await loadFutureRuleVisits(client, { municipalityId });
      if (visits.length) {
        const { rows } = await client.query("SELECT value FROM config WHERE key=$1 AND municipality_id=$2", [key, municipalityId]);
        const previous = Array.isArray(rows[0]?.value) ? rows[0].value : [];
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
          return res.status(503).json({ error: "O armazenamento seguro da chave de IA está indisponível." });
        }
        const testResult = await testProviderKey(value.provider, { apiKey: nextApiKey, model: value.model });
        if (!testResult.valid) {
          return res.status(400).json({ error: testResult.error || "Chave de IA invalida para o provedor selecionado." });
        }
        value.keyValid = true;
        value.lastValidatedAt = new Date().toISOString();
      } else {
        value.keyValid = previous.keyValid ?? true;
        value.lastValidatedAt = previous.lastValidatedAt || "";
      }
    }

    const { rows } = await client.query(
      `INSERT INTO config (key, municipality_id, value, updated_at) VALUES ($1, $2, $3, NOW())
       ON CONFLICT (key, (COALESCE(municipality_id, '00000000-0000-0000-0000-000000000000'::uuid)))
       DO UPDATE SET value=$3, updated_at=NOW() RETURNING *`,
      [key, municipalityId, JSON.stringify(value)],
    );

    // Auditoria para chaves sensíveis/críticas — nunca inclui o valor de secrets
    if (AUDITED_CONFIG_KEYS.has(key) || MUNICIPAL_ONLY_CONFIG_KEYS.has(key)) {
      await logAudit(client, {
        ...auditCtx(req),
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
    res.json({ ...rows[0], value: publicConfigValue(key, rows[0].value, req.user) });
  } catch (err) {
    if (writeTransaction) await client.query("ROLLBACK").catch(() => {});
    res.status(err.status || 500).json({ error: err.status ? err.message : "Não foi possível salvar a configuração." });
  } finally {
    client?.release();
  }
});

// ── Helpers ───────────────────────────────────────────────────────────────

// What the audit keeps of a change, never the value of a secret. For WhatsApp, the name of the token variable when it changes.
function configAuditChanges(key, municipalityId, value) {
  if (key === "ai") return { key, municipalityId, provider: value.provider, model: value.model, active: Boolean(value.active) };
  const previousVariable = String(value?.__previous?.tokenVariable || "");
  if (key === "whatsapp" && value.tokenVariable !== previousVariable) {
    return { key, municipalityId, tokenVariable: { from: previousVariable, to: value.tokenVariable } };
  }
  return { key, municipalityId };
}

function publicConfigValue(key, value = {}, viewer = null) {
  if (["castragestao:document-types", "castragestao:request-types"].includes(key)) return normalizeDocumentPolicies(key, value);
  if (key === "whatsapp") {
    return publicWhatsappConfig(value, { internal: Boolean(viewer) && isInternalUser(viewer), master: Boolean(viewer) && isMasterUser(viewer) });
  }
  if (key !== "ai" || !value || typeof value !== "object") return value;
  const apiKey = String(value.apiKey || "").trim();
  return { ...value, apiKey: "", hasApiKey: Boolean(apiKey) };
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
  if (key === PERMISSION_GROUPS_KEY) return value.map((group) => ({ ...group, allowedConfigItems: workspaceConfigSelection(group.allowedConfigItems) }));
  if (["castragestao:document-types", "castragestao:request-types"].includes(key)) return normalizeDocumentPolicies(key, value);
  if (key === TEAMS_CONFIG_KEY) return mergeTeamSectors(value, municipalityId, client);
  if (!["ai", "whatsapp"].includes(key) || !value || typeof value !== "object") return value;
  const query = municipalityId
    ? { text: "SELECT value FROM config WHERE key=$1 AND municipality_id=$2", values: [key, municipalityId] }
    : { text: "SELECT value FROM config WHERE key=$1 AND municipality_id IS NULL", values: [key] };
  const db = client || pool;
  const { rows } = await db.query(query.text, query.values);
  const current = rows[0]?.value && typeof rows[0].value === "object" ? rows[0].value : {};
  if (key === "whatsapp") {
    const prepared = prepareWhatsappCredentials(current, value);
    await assertWhatsappNumberFree(db, municipalityId, prepared.phoneNumberId);
    await verifyStartFlowBinding(prepared, current);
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

export default router;
