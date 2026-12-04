import { pool } from "../../db/index.js";
import { isUuid } from "../../repositories/request-tracking.js";
import { readConfigValue, updateConfigValue } from "../../repositories/config-values.js";
import { BREEDS_CONFIG_KEY } from "../breed-defaults.js";
import { REQUEST_TYPES_CONFIG_KEY } from "../request-type-defaults.js";
import { AUDIT_ACTIONS } from "../audit.js";
import { clinicalRecordAccess } from "../config-permission.js";
import { httpError } from "../http-error.js";
import { activeInMunicipality } from "../request-procedures.js";
import { SPECIES_CONFIG_KEY, compareByName } from "../../../../shared/breed-options-contract.js";
import { DosageMethod, MAX_MEDICATION_RULES, MEDICATION_SETTINGS_CONFIG_KEY } from "../../../../shared/medication-settings-contract.js";
import { validateMedication } from "./medication-validation.js";

export async function loadMedicationOptions(municipalityId, database) {
  const [speciesValue, breedValue, proceduresValue] = await Promise.all([
    readConfigValue(SPECIES_CONFIG_KEY, municipalityId, database),
    readConfigValue(BREEDS_CONFIG_KEY, municipalityId, database),
    readConfigValue(REQUEST_TYPES_CONFIG_KEY, municipalityId, database),
  ]);
  const active = (value) => (Array.isArray(value) ? value : []).filter((item) =>
    activeInMunicipality(item, municipalityId) && typeof item.id === "string" && item.id && typeof item.name === "string" && item.name.trim(),
  );
  const species = active(speciesValue).map(({ id, name }) => ({ id, name })).sort(compareByName);
  const speciesIds = new Set(species.map(({ id }) => id));
  const breeds = active(breedValue).filter(({ speciesId }) => speciesIds.has(speciesId))
    .map(({ id, name, speciesId }) => ({ id, name, speciesId })).sort(compareByName);
  const procedures = active(proceduresValue).map(({ id, name }) => ({ id, name })).sort(compareByName);
  return { species, breeds, procedures };
}

async function approverRegistry(municipalityId, { user, registry }, database) {
  const value = typeof registry === "string" ? registry.trim() : "";
  if (!value) return "";
  const { write } = await clinicalRecordAccess(user, municipalityId, database);
  return write ? value : "";
}

export async function loadMedicationCatalog(municipalityId, professional, database = pool) {
  const [medications, options, registry] = await Promise.all([
    readConfigValue(MEDICATION_SETTINGS_CONFIG_KEY, municipalityId, database),
    loadMedicationOptions(municipalityId, database),
    approverRegistry(municipalityId, professional, database),
  ]);
  return { medications: medications ?? [], ...options, canApprove: Boolean(registry) };
}

async function updateMedication(municipalityId, id, version, update, { database, audit }, changes) {
  const validVersion = version === null || (Number.isSafeInteger(version) && version >= 1);
  if (!isUuid(id) || !validVersion) throw httpError(400, "Identificador ou versão do medicamento inválidos.");
  const nextVersion = (version ?? 0) + 1;
  let saved;
  await updateConfigValue(MEDICATION_SETTINGS_CONFIG_KEY, municipalityId, (current = []) => {
    const previous = current.find((item) => item.id === id);
    if (!previous && version !== null) throw httpError(404, "Medicamento não encontrado neste município.");
    if ((previous?.version ?? null) !== version) {
      throw httpError(409, "O medicamento foi atualizado em outra sessão. Feche e reabra a ficha para ver a versão atual.");
    }
    saved = { ...update(previous), id, version: nextVersion };
    return previous ? current.map((item) => item.id === id ? saved : item) : [...current, saved];
  }, {
    database,
    audit: { ...audit, required: true, action: AUDIT_ACTIONS.CONFIG_UPDATE, entityType: "medication", entityId: id,
      changes: { ...changes, version: nextVersion } },
  });
  return saved;
}

export async function saveMedication(municipalityId, id, input, { audit, database = pool }) {
  const next = validateMedication(input, await loadMedicationOptions(municipalityId, database));
  return updateMedication(municipalityId, id, input.version, (previous) => {
    const parametersChanged = previous?.concentration !== next.concentration
      || previous?.limits.minimum !== next.limits.minimum
      || previous?.limits.maximum !== next.limits.maximum
      || previous?.limits.unit !== next.limits.unit
      || !sameSelection(previous?.procedureIds ?? [], next.procedureIds);
    const previousRules = new Map(previous?.rules.map((rule) => [rule.id, rule]));
    const rules = next.rules.map((rule) => {
      const stored = previousRules.get(rule.id);
      const unchanged = !parametersChanged && stored
        && stored.referenceQuantity === rule.referenceQuantity
        && stored.referenceWeightKg === rule.referenceWeightKg && stored.unit === rule.unit
        && (stored.method ?? DosageMethod.PROPORTIONAL) === rule.method
        && sameSelection(stored.speciesIds, rule.speciesIds) && sameSelection(stored.breedIds, rule.breedIds)
        && sameSelection(stored.sexes, rule.sexes);
      return { ...rule, approval: unchanged ? stored.approval : null };
    });
    return { ...next, rules };
  }, { audit, database }, { operation: "save", ruleIds: next.rules.map(({ id: ruleId }) => ruleId) });
}

function sameSelection(left, right) {
  return left.length === right.length && left.every((id, index) => id === right[index]);
}

export async function approveMedicationRules(municipalityId, id, input, professional, { audit, database = pool }) {
  const registry = await approverRegistry(municipalityId, professional, database);
  if (!registry) throw httpError(403, "A aprovação exige permissão de registro clínico e CRMV cadastrado.");
  const ruleIds = input?.ruleIds;
  if (!Array.isArray(ruleIds) || !ruleIds.length || ruleIds.length > MAX_MEDICATION_RULES
    || ruleIds.some((ruleId) => !isUuid(ruleId)) || new Set(ruleIds).size !== ruleIds.length || input.version === null) {
    throw httpError(400, "Selecione as regras salvas que deseja aprovar.");
  }
  const selected = new Set(ruleIds);
  const options = await loadMedicationOptions(municipalityId, database);
  return updateMedication(municipalityId, id, input.version, (previous) => {
    validateMedication(previous, options);
    const draftIds = new Set(previous.rules.filter(({ approval }) => !approval).map(({ id: ruleId }) => ruleId));
    if (ruleIds.some((ruleId) => !draftIds.has(ruleId))) throw httpError(400, "Selecione apenas regras em rascunho deste medicamento.");
    const approval = { userId: professional.user.id, registry, at: new Date().toISOString() };
    const rules = previous.rules.map((rule) => selected.has(rule.id) ? { ...rule, approval } : rule);
    return { ...previous, rules };
  }, { audit, database }, { operation: "approve", ruleIds });
}
