import { loadRequestSettings } from "../../repositories/request-settings.js";
import { readConfigValue } from "../../repositories/config-values.js";
import { loadMunicipalityIdentity } from "../../repositories/municipality-identity.js";
import { BREEDS_CONFIG_KEY } from "../breed-defaults.js";
import { activeInMunicipality } from "../request-procedures.js";
import { activeNeighborhoods, normalizeNeighborhoodName } from "../neighborhood-defaults.js";
import { canReachByPhone } from "../follow-up-phone.js";
import { breedOptionsForAnimal } from "../../../../shared/breed-options-contract.js";
import { sizeWeightLabel } from "../../../../shared/animal-size-contract.js";
import { isRequestTypeCharged } from "../../../../shared/request-types-contract.js";
import { RequestKind } from "../../../../shared/request-contract.js";
import { MAX_FLOW_CHOICES, MAX_FLOW_DROPDOWN_OPTIONS, MAX_OPTION_TITLE } from "./flow-contract.js";

const SPECIES_CONFIG_KEY = "castragestao:species";
const SIZES_CONFIG_KEY = "castragestao:sizes";
// A list the Flow shows must have one item even when it is hidden.
const EMPTY_OPTION = Object.freeze({ id: "_", title: "-", description: "" });

const list = (value) => (Array.isArray(value) ? value : []);
const clip = (text, max) => { const value = String(text ?? "").trim(); return value.length > max ? `${value.slice(0, max - 1)}…` : value; };

// Options as the Flow's lists take them; never empty.
export function flowOptions(items) {
  return items.length ? items.map(({ id, title, description = "" }) => ({ id, title: clip(title, MAX_OPTION_TITLE), description })) : [{ ...EMPTY_OPTION }];
}

// Everything the municipality configured that the Flow offers, read once per request of the Flow. An inactive municipality throws
// (the screens answer INDISPONIVEL).
export async function loadFlowCatalog(client, municipalityId) {
  const settings = await loadRequestSettings(municipalityId, client);
  const species = list(await readConfigValue(SPECIES_CONFIG_KEY, municipalityId, client));
  const sizes = list(await readConfigValue(SIZES_CONFIG_KEY, municipalityId, client));
  const breeds = list(await readConfigValue(BREEDS_CONFIG_KEY, municipalityId, client));
  const identity = await loadMunicipalityIdentity(municipalityId, client);
  // The procedures the public form offers: active, of the municipality, named, never the retired complaint, each name once.
  const requestTypes = settings.requestTypes
    .filter((type) => activeInMunicipality(type, municipalityId) && typeof type.id === "string" && String(type.name || "").trim()
      && String(type.name).trim() !== RequestKind.COMPLAINT)
    .filter((type, index, items) => items.findIndex((item) => item.name === type.name) === index)
    .slice(0, MAX_FLOW_CHOICES);
  const activeSpecies = species.filter((item) => item?.active !== false && String(item?.name || "").trim());
  const activeSizes = sizes.filter((item) => item?.active !== false && String(item?.name || "").trim());
  const neighborhoodNames = activeNeighborhoods(settings.neighborhoods, municipalityId).map((item) => item.name.trim());
  return {
    municipalityId,
    settings,
    requestTypes,
    species: activeSpecies,
    sizes: activeSizes,
    breeds,
    neighborhoodNames,
    phoneEnabled: canReachByPhone(settings),
    municipality: { name: identity?.name || "", contact: [identity?.contact, identity?.email].filter(Boolean).join(" · ") },
  };
}

export const procedureOptions = (catalog) => flowOptions(catalog.requestTypes.map((type) => ({
  id: type.id, title: type.name, description: isRequestTypeCharged(type) ? "Com taxa municipal" : "Gratuito",
})));

export const speciesOptions = (catalog) => flowOptions(catalog.species.map((item) => ({ id: item.name, title: item.name })))
  .map(({ id, title }) => ({ id, title }));

export const sizeOptions = (catalog) => flowOptions(catalog.sizes.map((item) => ({ id: item.name, title: item.name, description: sizeWeightLabel(item) })));

export function breedChoices(animal, catalog) {
  return breedOptionsForAnimal(animal, { requestTypes: catalog.requestTypes, breeds: catalog.breeds, speciesOptions: catalog.species });
}

// The neighborhoods as a list when the Dropdown holds them all; otherwise (none, or more than it holds) a text checked on save.
export function neighborhoodField(catalog) {
  const listed = catalog.neighborhoodNames.length > 0 && catalog.neighborhoodNames.length <= MAX_FLOW_DROPDOWN_OPTIONS;
  return { listed, options: flowOptions(listed ? catalog.neighborhoodNames.map((name) => ({ id: name, title: name })) : []) };
}

// The registered name a typed neighborhood matches, ignoring case and accents.
export function matchNeighborhood(catalog, value) {
  const key = normalizeNeighborhoodName(value);
  return key ? catalog.neighborhoodNames.find((name) => normalizeNeighborhoodName(name) === key) || "" : "";
}
