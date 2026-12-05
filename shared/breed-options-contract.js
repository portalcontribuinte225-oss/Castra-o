export const SPECIES_CONFIG_KEY = "castragestao:species";

// The breeds a request may choose: the same rule on the public form, the staff's form and the WhatsApp Flow.
export const DEFINED_BREED_TYPE = "Definida";
export const UNDEFINED_BREED_TYPE = "Indefinida";

/** @returns {boolean} */
export function isUsableBreed(breed) {
  return breed?.active !== false && typeof breed?.name === "string" && breed.name.trim() !== "";
}

/** @returns {number} */
export function compareByName(left, right) {
  return (left?.name ?? "").localeCompare(right?.name ?? "", "pt-BR", { sensitivity: "base" });
}

/**
 * Active breeds of the species, optionally limited to the linked IDs (an empty list of linked IDs offers none).
 * @template T
 * @param {T[] | null | undefined} breeds
 * @param {{ breedIds?: string[], speciesId?: string }} filter
 * @returns {T[]}
 */
export function getBreedOptions(breeds, filter) {
  const { breedIds, speciesId } = filter;
  if (!Array.isArray(breeds) || breedIds?.length === 0 || !speciesId) return [];
  const linkedIds = breedIds && new Set(breedIds);
  return breeds
    .filter((breed) => isUsableBreed(breed) && breed.speciesId === speciesId && typeof breed.id === "string" && (!linkedIds || linkedIds.has(breed.id)))
    .sort(compareByName);
}

/** @returns {string | undefined} */
export function findSpeciesIdByName(speciesOptions, speciesName) {
  if (!Array.isArray(speciesOptions) || !speciesName) return undefined;
  return speciesOptions.find((species) => species?.active !== false && species?.name === speciesName)?.id;
}

/**
 * @typedef {{ requestTypes: any[], breeds: any[], speciesOptions: any[] }} BreedContext
 */

/**
 * The breeds the animal's chosen procedures link for its species (none when they link none).
 * @param {{ requestTypeIds?: string[], species?: string }} animal
 * @param {BreedContext} context
 * @returns {any[]}
 */
export function linkedBreedOptions(animal, { requestTypes, breeds, speciesOptions }) {
  const chosen = Array.isArray(animal?.requestTypeIds) ? animal.requestTypeIds : [];
  const breedIds = [...new Set(requestTypes.filter((type) => chosen.includes(type.id)).flatMap((type) => (Array.isArray(type.breedIds) ? type.breedIds : [])))];
  return getBreedOptions(breeds, { breedIds, speciesId: findSpeciesIdByName(speciesOptions, animal?.species) });
}

/**
 * The breeds offered to an animal: those its procedures link for its species, otherwise the species' catalog.
 * @param {{ requestTypeIds?: string[], species?: string }} animal
 * @param {BreedContext} context
 * @returns {any[]}
 */
export function breedOptionsForAnimal(animal, context) {
  const linked = linkedBreedOptions(animal, context);
  return linked.length ? linked : getBreedOptions(context.breeds, { speciesId: findSpeciesIdByName(context.speciesOptions, animal?.species) });
}

/**
 * The animal without a defined breed its procedures no longer link; only an explicit list of linked breeds limits the choice.
 * @template T
 * @param {T & { breedType?: string, breedDescription?: string, requestTypeIds?: string[], species?: string }} animal
 * @param {BreedContext} context
 * @returns {T}
 */
export function withoutStaleBreed(animal, context) {
  const options = linkedBreedOptions(animal, context);
  const stale = animal.breedType === DEFINED_BREED_TYPE && options.length > 0 && !options.some((breed) => breed.name === animal.breedDescription);
  return stale ? { ...animal, breedDescription: "" } : animal;
}
