import { AdoptionStatus, parseAdoptionAgeMonths } from "../../../shared/adoption-contract.js";
import type { AnyRecord } from "../../types";
import { normalizeText } from "../../utils";
import { getAdoptionDaysInProgram } from "./adoption-model";
import { getAdoptionInterestCount } from "./adoption-interest-count";

const option = (value: string, label: string) => ({ value, label });
export const adoptionFilterGroups = {
  status: { title: "Status", options: [option(AdoptionStatus.AVAILABLE, "Disponível"), option(AdoptionStatus.IN_PROGRESS, "Em adoção"), option(AdoptionStatus.ADOPTED, "Adotado")] },
  interest: { title: "Interesse", options: [option("with", "Com interessados"), option("without", "Sem interessados")] },
  species: { title: "Espécie", options: [option("canino", "Canino"), option("felino", "Felino")] },
  sex: { title: "Sexo", options: [option("femea", "Fêmea"), option("macho", "Macho")] },
  age: { title: "Idade", options: [option("young", "Filhote (até 1 ano)"), option("adult", "Adulto (mais de 1 até 7 anos)"),
    option("senior", "Idoso (mais de 7 anos)"), option("unknown", "Não informada")] },
  time: { title: "Tempo no programa", options: [option("recent", "Até 30 dias"), option("medium", "31 a 90 dias"), option("long", "Mais de 90 dias")] },
};

export type AdoptionFilterGroup = keyof typeof adoptionFilterGroups;
export type AdoptionFilters = Record<AdoptionFilterGroup, string[]>;
export const adoptionFilterKeys = Object.keys(adoptionFilterGroups) as AdoptionFilterGroup[];
export const emptyAdoptionFilters: AdoptionFilters = { status: [], interest: [], species: [], sex: [], age: [], time: [] };
export const defaultAdoptionFilters: AdoptionFilters = { ...emptyAdoptionFilters, status: [AdoptionStatus.AVAILABLE, AdoptionStatus.IN_PROGRESS] };
export const adoptionSortOptions = [option("recent", "Mais recentes"), option("interests", "Mais interessados"),
  option("latestInterest", "Interesse mais recente"), option("oldest", "Mais tempo no programa")];

function criteria(animal: AnyRecord) {
  const months = animal.age_months ?? parseAdoptionAgeMonths(animal.age);
  const days = getAdoptionDaysInProgram(animal);
  return {
    status: animal.status || AdoptionStatus.AVAILABLE,
    interest: getAdoptionInterestCount(animal) > 0 ? "with" : "without",
    species: normalizeText(animal.species ?? ""),
    sex: normalizeText(animal.sex ?? ""),
    age: months === null ? "unknown" : months <= 12 ? "young" : months <= 84 ? "adult" : "senior",
    time: days === null ? "" : days <= 30 ? "recent" : days <= 90 ? "medium" : "long",
  };
}

export function adoptionFilterResults(animals: AnyRecord[], filters: AdoptionFilters) {
  const counts = Object.fromEntries(adoptionFilterKeys.map((key) => [key, {} as Record<string, number>])) as Record<AdoptionFilterGroup, Record<string, number>>;
  const matching = animals.filter((animal) => {
    const values = criteria(animal);
    const misses = adoptionFilterKeys.filter((key) => filters[key].length && !filters[key].includes(values[key]));
    if (misses.length <= 1) for (const key of misses.length ? misses : adoptionFilterKeys) {
      counts[key][values[key]] = (counts[key][values[key]] || 0) + 1;
    }
    return !misses.length;
  });
  return { matching, counts };
}

const timestamp = (value: string) => Date.parse(value) || 0;
function latestInterest(animal: AnyRecord) {
  return Math.max(0, ...(Array.isArray(animal.interests) ? animal.interests.map(({ created_at }) => timestamp(created_at)) : []));
}

export function sortAdoptionResults(animals: AnyRecord[], order: string) {
  const ranked = {
    recent: (a, b) => timestamp(b.created_at) - timestamp(a.created_at),
    interests: (a, b) => getAdoptionInterestCount(b) - getAdoptionInterestCount(a),
    latestInterest: (a, b) => latestInterest(b) - latestInterest(a),
    oldest: (a, b) => (getAdoptionDaysInProgram(b) ?? -1) - (getAdoptionDaysInProgram(a) ?? -1),
  };
  const rank = ranked[order] ?? ranked.recent;
  return [...animals].sort((a, b) => rank(a, b) || ranked.recent(a, b) || String(b.id).localeCompare(String(a.id)));
}
