import { REQUEST_TYPES_CONFIG_KEY } from "../../../../shared/config-keys.js";
import { pool } from "../../db/index.js";
import { isUuid } from "../../repositories/request-tracking.js";
import { readConfigValue, updateConfigValue } from "../../repositories/config-values.js";
import { AUDIT_ACTIONS } from "../audit.js";
import { userHasWorkspaceAction } from "../config-permission.js";
import { WorkspaceAction } from "../../../../shared/config-permission-contract.js";
import { httpError } from "../http-error.js";
import { activeInMunicipality } from "../request-procedures.js";
import { SPECIES_CONFIG_KEY, compareByName } from "../../../../shared/breed-options-contract.js";
import { ConcentrationUnit, DosePerKgUnit, DoseUnit, DosageMethod, MEDICATION_SETTINGS_CONFIG_KEY, hasWeightRange } from "../../../../shared/medication-settings-contract.js";
import { exclusiveEndOfInclusiveRange } from "../../../../shared/quick-attendance-contract.js";
import { validateMedication } from "./medication-validation.js";

export async function loadMedicationOptions(municipalityId, database) {
  const [speciesValue, proceduresValue] = await Promise.all([
    readConfigValue(SPECIES_CONFIG_KEY, municipalityId, database),
    readConfigValue(REQUEST_TYPES_CONFIG_KEY, municipalityId, database),
  ]);
  const active = (value) => (Array.isArray(value) ? value : []).filter((item) =>
    activeInMunicipality(item, municipalityId) && typeof item.id === "string" && item.id && typeof item.name === "string" && item.name.trim(),
  );
  const species = active(speciesValue).map(({ id, name }) => ({ id, name })).sort(compareByName);
  const procedures = active(proceduresValue).map(({ id, name }) => ({ id, name })).sort(compareByName);
  return { species, procedures };
}

function medicationRuleView(rule) {
  const { id, speciesIds, sexes, method = DosageMethod.PROPORTIONAL, minimumWeightKg = "", volumeMl = "" } = rule;
  const fixed = method === DosageMethod.FIXED;
  const previousFormat = !Object.hasOwn(rule, "doseUnit");
  const maximumWeightKg = previousFormat ? exclusiveEndOfInclusiveRange(rule.maximumWeightKg) : rule.maximumWeightKg;
  const doseUnit = fixed ? "" : previousFormat ? DosePerKgUnit.MASS : rule.doseUnit;
  const dosePerKg = fixed ? "" : previousFormat ? rule.doseMgKg || "" : rule.dosePerKg;
  const current = { id, speciesIds, sexes, method, minimumWeightKg, maximumWeightKg, volumeMl, dosePerKg, doseUnit };
  if (hasWeightRange(current)) return current;

  const { referenceQuantity, referenceWeightKg, unit } = rule;
  const priorVolume = [referenceQuantity, unit].filter(Boolean).join(" ");
  const priorDose = priorVolume && referenceWeightKg ? `${priorVolume} para ${referenceWeightKg} kg` : priorVolume;
  return { ...current, volumeMl: fixed && unit === DoseUnit.VOLUME ? referenceQuantity : current.volumeMl, priorDose,
    scopeReviewRequired: true };
}

export function medicationView({ id, name, version, concentration, concentrationUnit = ConcentrationUnit.MASS, procedureIds = [], rules }) {
  return { id, name, version, concentration, concentrationUnit, procedureIds, rules: rules.map(medicationRuleView) };
}

export async function loadMedicationCatalog(municipalityId, user, database = pool) {
  const [medications, options, canEditDosages] = await Promise.all([
    readConfigValue(MEDICATION_SETTINGS_CONFIG_KEY, municipalityId, database),
    loadMedicationOptions(municipalityId, database),
    userHasWorkspaceAction(user, municipalityId, WorkspaceAction.APPROVE_DOSAGES, database),
  ]);
  return { medications: (medications ?? []).map(medicationView), ...options, canEditDosages };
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

export async function saveMedication(municipalityId, id, input, { audit, user, database = pool }) {
  if (!(await userHasWorkspaceAction(user, municipalityId, WorkspaceAction.APPROVE_DOSAGES, database))) {
    throw httpError(403, "Sem permissão para configurar dosagens.");
  }
  const next = validateMedication(input, await loadMedicationOptions(municipalityId, database));
  return updateMedication(municipalityId, id, input.version, () => next, { audit, database }, { operation: "save", configuration: next });
}
