import { httpError } from "./http-error.js";
import { activeNeighborhoods, normalizeNeighborhoodName } from "./neighborhood-defaults.js";

const MAX_NEIGHBORHOOD_LENGTH = 120;

// Every new animal of a request says in which neighborhood it lives. When the municipality has registered its neighborhoods the
// answer must be one of them, and it is stored with the name as registered; otherwise it is free text. Animals that already
// exist (they carry an id) keep the neighborhood of their own record. Returns the animals with the neighborhood normalized.
export function prepareAnimalNeighborhoods({ animals, municipalityId, settings }) {
  const list = Array.isArray(animals) ? animals : [];
  const options = activeNeighborhoods(settings?.neighborhoods, municipalityId);
  return list.map((animal, index) => {
    if (!animal || typeof animal !== "object" || Array.isArray(animal) || animal.id) return animal;
    const label = list.length > 1 ? ` do animal ${index + 1}` : " do animal";
    const sent = typeof animal.neighborhood === "string" ? animal.neighborhood.trim() : "";
    if (!sent) throw httpError(400, `Informe o bairro${label}.`);
    if (!options.length) {
      if (sent.length > MAX_NEIGHBORHOOD_LENGTH) throw httpError(400, `Bairro${label} muito longo.`);
      return { ...animal, neighborhood: sent };
    }
    const match = options.find((item) => normalizeNeighborhoodName(item.name) === normalizeNeighborhoodName(sent));
    if (!match) throw httpError(400, `Escolha um bairro da lista${label}.`);
    return { ...animal, neighborhood: match.name.trim() };
  });
}
