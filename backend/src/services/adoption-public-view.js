import { isGlobalUser, normalizeRole } from "../tenant.js";
import { ADOPTION_OPERATOR_ROLES, ADOPTION_SETTINGS_KEY, AdoptionStatus } from "../../../shared/adoption-contract.js";
import { UNDEFINED_BREED_TYPE } from "../../../shared/breed-options-contract.js";
import { readConfigValue } from "../repositories/config-values.js";

export function canManageAdoptions(user) {
  return Boolean(user && (isGlobalUser(user) || ADOPTION_OPERATOR_ROLES.includes(normalizeRole(user.role))));
}

const publicHealthAnswers = new Map([["sim", true], ["não", false], ["nao", false]]);

export function publicAdoption(adoption) {
  const fields = ["id", "animal_name", "species", "sex", "age", "age_months", "description", "health", "photo_url", "photos",
    "main_photo_index", "status", "municipality_id", "adopted_at", "created_at"];
  const breed = adoption.public_breed_type === UNDEFINED_BREED_TYPE ? "Sem raça definida" : adoption.public_breed?.trim();
  const vaccinated = publicHealthAnswers.get(adoption.public_vaccinated?.trim().toLowerCase());
  const dewormed = publicHealthAnswers.get(adoption.public_dewormed?.trim().toLowerCase());
  return {
    ...Object.fromEntries(fields.filter((key) => Object.hasOwn(adoption, key)).map((key) => [key, adoption[key]])),
    ...(breed && { breed }),
    ...(vaccinated !== undefined && { vaccinated }),
    ...(dewormed !== undefined && { dewormed }),
    interestCount: Array.isArray(adoption.interests) ? adoption.interests.length : 0,
  };
}

export async function adoptionGallerySettings(municipalityId, database) {
  const value = await readConfigValue(ADOPTION_SETTINGS_KEY, municipalityId, database);
  return { showInProgress: value?.showInProgress !== false };
}

export function adoptionVisibleInGallery(adoption, { showInProgress }) {
  return !adoption.status || adoption.status === AdoptionStatus.AVAILABLE
    || (showInProgress && adoption.status === AdoptionStatus.IN_PROGRESS);
}
