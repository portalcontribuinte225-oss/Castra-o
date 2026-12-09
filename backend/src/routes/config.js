import { DOCUMENT_TYPES_CONFIG_KEY, PERMISSION_GROUPS_CONFIG_KEY, REQUEST_TYPES_CONFIG_KEY } from "../../../shared/config-keys.js";
import { Router } from "express";
import { auth, optionalAuth, requireConfigItem, requireRole } from "../middleware/auth.js";
import { isGlobalUser, isMasterUser, isMunicipalAdmin, isInternalUser, MUNICIPALITY_ADMIN_ROLE, pickMunicipalityId } from "../tenant.js";
import { auditCtx, AUDIT_ACTIONS } from "../services/audit.js";
import { publicWhatsappConfig } from "../services/whatsapp-credentials.js";
import { BREEDS_CONFIG_KEY } from "../services/breed-defaults.js";
import { NEIGHBORHOODS_CONFIG_KEY, buildDefaultNeighborhoods, normalizeNeighborhoodName } from "../services/neighborhood-defaults.js";
import { TEAMS_CONFIG_KEY, userHasConfigItem } from "../services/config-permission.js";
import { LEGACY_ENVIRONMENT_CONFIG_ITEM, WORKSPACE_ACTION_FIELD, WorkspaceAction, WorkspaceConfig, WorkspaceMenu, workspaceConfigSelection } from "../../../shared/config-permission-contract.js";
import { ClinicalRecordPermission } from "../../../shared/animal-history-contract.js";
import { SPECIES_CONFIG_KEY } from "../../../shared/breed-options-contract.js";
import { SCHEDULE_RULES_KEY } from "../../../shared/schedule-contract.js";
import { ATTENDANCE_PERMISSION_FIELD, isAttendancePermission } from "../../../shared/whatsapp-attendance-contract.js";
import { readSectorColor } from "../../../shared/sector-color-contract.js";
import { readConfigValue, updateConfigValue } from "../repositories/config-values.js";
import { httpError } from "../services/http-error.js";

import { isUuid } from "../repositories/request-tracking.js";
import { CONFIG_CATALOG_PERMISSIONS, saveConfigCatalogItem } from "../services/config-catalog.js";
import { normalizeDocumentPolicies, validateDocumentPolicies } from "../services/config-document-policies.js";
import { saveConfig } from "../services/config-write.js";

const router = Router();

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
  PERMISSION_GROUPS_CONFIG_KEY,
]);

// Keys de configuração restritas a usuários globais (configurações de plataforma)
const GLOBAL_ONLY_CONFIG_KEYS = new Set([
  "platform",
]);

// Config keys that are publicly readable after publicConfigValue sanitization,
// but writable only by municipal or global admins. Each municipality stores its
// own row through municipality_id; operational roles cannot write here.
const MUNICIPAL_ADMIN_WRITE_CONFIG_KEYS = new Set([
  "ai",
  REQUEST_TYPES_CONFIG_KEY,
  "whatsapp",
  DOCUMENT_TYPES_CONFIG_KEY,
  SPECIES_CONFIG_KEY,
  BREEDS_CONFIG_KEY,
  NEIGHBORHOODS_CONFIG_KEY,
  TEAMS_CONFIG_KEY,
  SCHEDULE_RULES_KEY,
  PERMISSION_GROUPS_CONFIG_KEY,
]);

const MUNICIPAL_ONLY_CONFIG_KEYS = new Set(MUNICIPAL_ADMIN_WRITE_CONFIG_KEYS);

// Integration credentials stay in each municipality's row, but only the platform's administrator writes them.
const MASTER_WRITE_CONFIG_KEYS = new Set(["whatsapp"]);

const CONFIG_WRITE_ITEMS = new Map([
  ["ai", WorkspaceConfig.AI],
  ["whatsapp", WorkspaceConfig.WHATSAPP],
  [TEAMS_CONFIG_KEY, WorkspaceConfig.SECTORS],
  [PERMISSION_GROUPS_CONFIG_KEY, WorkspaceConfig.PERMISSIONS],
  ...CONFIG_CATALOG_PERMISSIONS,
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

  try {
    const value = await readConfigValue(key, municipalityId);
    if (value === undefined) {
      const buildDefault = DEFAULT_CONFIG_VALUE_BUILDERS[key];
      return res.json(buildDefault ? publicConfigValue(key, buildDefault(), req.user) : null);
    }
    res.json(publicConfigValue(key, value, req.user));
  } catch {
    res.status(500).json({ error: "Não foi possível consultar a configuração." });
  }
});

router.patch(`/${PERMISSION_GROUPS_CONFIG_KEY}/:id`, auth, requireRole(MUNICIPALITY_ADMIN_ROLE), requireConfigItem(WorkspaceConfig.PERMISSIONS), async (req, res) => {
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
    const value = await updateConfigValue(PERMISSION_GROUPS_CONFIG_KEY, municipalityId, (current = []) => {
      if (!Array.isArray(current)) throw httpError(409, "Não foi possível carregar os grupos atuais do município.");
      const existing = current.find((item) => item?.id === id);
      if (create) {
        if (existing) throw httpError(409, "Já existe um grupo com esse identificador.");
        return [...current, next];
      }
      if (!existing) throw httpError(404, "O grupo não está mais disponível neste município.");
      return current.map((item) => item?.id === id ? { ...item, ...next } : item);
    }, { audit: { ...auditCtx(req), action: AUDIT_ACTIONS.CONFIG_UPDATE, entityType: "config", entityId: PERMISSION_GROUPS_CONFIG_KEY,
      changes: { key: PERMISSION_GROUPS_CONFIG_KEY, municipalityId, groupId: id } } });
    res.json({ value });
  } catch (error) {
    res.status(error.status || 500).json({ error: error.status ? error.message : "Não foi possível salvar o grupo de permissão." });
  }
});

// ── PUT /:key ─────────────────────────────────────────────────────────────

router.put("/:key/items/:id", auth, requireRole(MUNICIPALITY_ADMIN_ROLE), async (req, res) => {
  const { key, id } = req.params;
  const permission = CONFIG_CATALOG_PERMISSIONS.get(key);
  if (!permission) return res.status(404).json({ error: "Catálogo indisponível." });
  const municipalityId = pickMunicipalityId(req);
  if (!isUuid(municipalityId)) return res.status(400).json({ error: "Selecione um município válido." });
  try {
    if (!(await userHasConfigItem(req.user, permission))) {
      return res.status(403).json({ error: "Sem permissão para esta configuração." });
    }
    res.json(await saveConfigCatalogItem({ key, id, municipalityId, input: req.body, audit: auditCtx(req) }));
  } catch (error) {
    res.status(error.status || 500).json({ error: error.status ? error.message : "Não foi possível salvar o catálogo." });
  }
});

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
  if (key === PERMISSION_GROUPS_CONFIG_KEY) {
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

  try {
    const configItem = CONFIG_WRITE_ITEMS.get(key);
    if (configItem && !(await userHasConfigItem(req.user, configItem))) {
      return res.status(403).json({ error: "Sem permissão para esta configuração." });
    }
    const row = await saveConfig({ key, input: req.body, municipalityId, audit: auditCtx(req) });
    res.json({ ...row, value: publicConfigValue(key, row.value, req.user) });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.status ? err.message : "Não foi possível salvar a configuração." });
  }
});

// ── Helpers ───────────────────────────────────────────────────────────────

function publicConfigValue(key, value = {}, viewer = null) {
  if ([DOCUMENT_TYPES_CONFIG_KEY, REQUEST_TYPES_CONFIG_KEY].includes(key)) return normalizeDocumentPolicies(key, value);
  if (key === "whatsapp") {
    return publicWhatsappConfig(value, { internal: Boolean(viewer) && isInternalUser(viewer), master: Boolean(viewer) && isMasterUser(viewer) });
  }
  if (key !== "ai" || !value || typeof value !== "object") return value;
  const apiKey = String(value.apiKey || "").trim();
  return { ...value, apiKey: "", hasApiKey: Boolean(apiKey) };
}

export default router;
