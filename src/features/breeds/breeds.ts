import { compareByName, isUsableBreed } from "../../../shared/breed-options-contract.js";
import { normalizeText } from "../../utils";

export interface Breed {
  id: string;
  name: string;
  speciesId: string;
  active?: boolean;
  municipalityId?: string;
}

type BreedLike = Partial<Breed>;

interface SpeciesLike {
  id?: string;
  name?: string;
  active?: boolean;
}

export interface BreedGroup<TBreed, TSpecies> {
  species: TSpecies;
  breeds: TBreed[];
}

// Active species that have at least one active breed, each with its breeds; both in alphabetical order.
export function groupBreedsBySpecies<TBreed extends BreedLike, TSpecies extends SpeciesLike>(
  breeds: TBreed[] | null | undefined,
  species: TSpecies[] | null | undefined,
): BreedGroup<TBreed, TSpecies>[] {
  if (!Array.isArray(breeds) || !Array.isArray(species)) return [];
  return species
    .filter((item) => item?.active !== false && typeof item?.name === "string" && item.name.trim() !== "" && Boolean(item.id))
    .map((item) => ({
      species: item,
      breeds: breeds.filter((breed) => isUsableBreed(breed) && breed.speciesId === item.id).sort(compareByName),
    }))
    .filter((group) => group.breeds.length > 0)
    .sort((left, right) => compareByName(left.species, right.species));
}

// A breed name already used by another breed of the same species, ignoring case, accents and the item being edited.
export function hasDuplicateBreedName(items: BreedLike[], name: string, speciesId: string, ignoreId?: string): boolean {
  const key = normalizeText(name);
  if (!key) return false;
  return items.some((item) => item.speciesId === speciesId && item.id !== ignoreId && normalizeText(item.name ?? "") === key);
}
