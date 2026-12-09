import { DOCUMENT_TYPES_CONFIG_KEY, REQUEST_TYPES_CONFIG_KEY } from "../../../shared/config-keys.js";
import { SPECIES_CONFIG_KEY } from "../../../shared/breed-options-contract.js";
import { WorkspaceConfig } from "../../../shared/config-permission-contract.js";
import { withTransaction } from "../db/index.js";
import { updateConfigValueInTransaction } from "../repositories/config-values.js";
import { AUDIT_ACTIONS } from "./audit.js";
import { normalizeDocumentPolicies, validateDocumentPolicies } from "./config-document-policies.js";
import { httpError } from "./http-error.js";
import { lockMunicipalSchedule } from "./schedule/schedule-lock.js";

export const CONFIG_CATALOG_PERMISSIONS = new Map([
  [REQUEST_TYPES_CONFIG_KEY, WorkspaceConfig.REQUEST_SETTINGS],
  [DOCUMENT_TYPES_CONFIG_KEY, WorkspaceConfig.REQUEST_SETTINGS],
  [SPECIES_CONFIG_KEY, WorkspaceConfig.ANIMAL_CLASSIFICATION],
]);

export async function saveConfigCatalogItem({ key, id, municipalityId, input, audit }) {
  const { item, editing } = input || {};
  if (!id.trim() || id.length > 128 || typeof item?.name !== "string" || !item.name.trim() || typeof editing !== "boolean") {
    throw httpError(400, "Informe um item válido para o catálogo.");
  }

  const auditFor = (entityId) => ({
    ...audit,
    action: AUDIT_ACTIONS.CONFIG_UPDATE,
    entityType: "config",
    entityId,
    changes: { key: entityId, municipalityId, itemId: id },
  });

  return withTransaction(async (client) => {
    if (key !== SPECIES_CONFIG_KEY) await lockMunicipalSchedule(client, municipalityId);
    let savedDocument;
    const value = await updateConfigValueInTransaction(client, key, municipalityId, (stored) => {
      if (stored != null && !Array.isArray(stored)) throw httpError(409, "Não foi possível carregar o catálogo atual.");
      const current = stored ?? [];
      const previous = current.find((entry) => entry?.id === id);
      if (editing && !previous) throw httpError(404, "O item não está mais disponível.");
      if (!editing && previous) return undefined;

      const updated = {
        ...previous, ...item, id, name: item.name.trim(), municipalityId,
        ...(item.analysisRules && { analysisRules: { ...previous?.analysisRules, ...item.analysisRules } }),
      };
      if (key === DOCUMENT_TYPES_CONFIG_KEY && updated.analysisRules) {
        delete updated.analysisRules.manualReviewCriteria;
        delete updated.analysisRules.allowAutomaticApproval;
        delete updated.analysisRules.allowAutomaticRejection;
      }
      const error = validateDocumentPolicies(key, [updated]);
      if (error) throw httpError(400, error);
      const [normalized] = normalizeDocumentPolicies(key, [updated]);
      if (key === DOCUMENT_TYPES_CONFIG_KEY && editing) savedDocument = normalized;
      return previous ? current.map((entry) => entry?.id === id ? normalized : entry) : [...current, normalized];
    }, auditFor(key));

    if (!savedDocument) return { value };
    const requestTypes = await updateConfigValueInTransaction(client, REQUEST_TYPES_CONFIG_KEY, municipalityId, (stored) => {
      if (!Array.isArray(stored) || !stored.some((type) => type?.documents?.some?.((document) => document?.id === id))) return undefined;
      return stored.map((type) => Array.isArray(type?.documents) ? {
        ...type,
        documents: type.documents.map((document) => document?.id === id ? { ...document, ...savedDocument } : document),
      } : type);
    }, auditFor(REQUEST_TYPES_CONFIG_KEY));
    return { value, requestTypes };
  });
}
