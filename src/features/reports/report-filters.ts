import { isValidCpf, normalizeSearchKey, normalizeText, onlyDigits } from "../../utils";
import { ProcedureStatus } from "../../../shared/request-procedure-contract.js";
import { isValidMicrochip, normalizeChip } from "../../../shared/animal-contract.js";
import { requestStageOptions } from "../request-filters/request-stage";
import { neighborhoodKey, neighborhoodNames } from "../neighborhoods/neighborhoods";
import { campaign, charged, chipLabels, columns, dates, displayDate, emptyReportQuery, facets, free, identifiers, maskCpf,
  noTutor, outcomeLabels, regular, safeText, unavailable, withTutor, type Facet, type Identity, type ReportItem, type ReportQuery } from "./report-model";
import type { AnyRecord } from "../../types";

export const groups = [
  { title: "Período", fields: [] },
  { title: "Identificação", fields: [] },
  { title: "Animal", fields: ["species", "sex", "breed", "size", "weightBand", "ownership"] },
  { title: "Microchipagem", fields: ["chipState"] },
  { title: "Localização", fields: ["tutorArea", "animalArea"] },
  { title: "Procedimento", fields: ["type", "outcome", "result"] },
  { title: "Etapa da solicitação", fields: ["stage"] },
  { title: "Agenda", fields: ["agenda", "location"] },
  { title: "Responsável", fields: ["assignee", "team"] },
  { title: "Financeiro", fields: ["fee"] },
] satisfies { title: string; fields: Facet[] }[];

export function reportError(q: ReportQuery) {
  if (q.start && q.end && q.start > q.end) return { group: 0, message: "A data inicial deve ser anterior ou igual à final." };
  if (q.cpf && !isValidCpf(q.cpf)) return { group: 1, message: "Informe um CPF válido com 11 dígitos." };
  if (q.chip && !isValidMicrochip(normalizeChip(q.chip))) return { group: 1, message: "Use de 4 a 32 letras ou números no microchip." };
  return null;
}

export function reportPeriod(q: ReportQuery) {
  const start = displayDate(q.start), end = displayDate(q.end);
  const range = start && end ? `${start} a ${end}` : start ? `Desde ${start}` : end ? `Até ${end}` : "Todo o período";
  return `${dates[q.reference]} · ${range}`;
}
export type Dimension = "period" | Identity | Facet;
export const identityKeys = Object.keys(identifiers) as Identity[];
export function filterTags(q: ReportQuery) {
  const tags: { dimension: Dimension; label: string }[] = [];
  if (q.reference !== "created" || q.start || q.end) tags.push({ dimension: "period", label: reportPeriod(q) });
  for (const key of identityKeys) {
    if (!q[key].trim()) continue;
    const value = key === "cpf" ? maskCpf(onlyDigits(q.cpf)) : key === "chip" ? normalizeChip(q.chip) : safeText(q[key]);
    tags.push({ dimension: key, label: `${identifiers[key]} · ${value}` });
  }
  for (const key of facets) {
    const selected = q.picks[key];
    if (selected?.length) tags.push({ dimension: key, label: `${columns[key]} · ${selected.join(", ")}` });
  }
  return tags;
}

export function clearFilter(q: ReportQuery, key: Dimension): ReportQuery {
  if (key === "period") return { ...q, start: "", end: "", reference: emptyReportQuery.reference };
  if (key in identifiers) return { ...q, [key]: "" };
  return { ...q, picks: { ...q.picks, [key]: [], ...(key === "species" ? { breed: [] } : {}) } };
}

export function filterItems(items: ReportItem[], q: ReportQuery) {
  const search = normalizeSearchKey(q.search);
  const protocol = normalizeSearchKey(q.protocol);
  const tutor = normalizeText(q.tutor);
  const cpf = onlyDigits(q.cpf);
  const chip = normalizeChip(q.chip);
  const keys = facets.filter((key) => q.picks[key]?.length);
  const choices = keys.map((key) => ({ key, values: new Set(q.picks[key]!.map(neighborhoodKey)) }));
  const missing = new Set<string>();
  const matches = items.filter((item) => {
    const v = item.values;
    if (search && !item.search.includes(search)) return false;
    if (cpf && cpf !== item.cpf || chip && chip !== v.chip) return false;
    if (protocol && !normalizeSearchKey(v.protocol).includes(protocol) || tutor && !normalizeText(v.tutor).includes(tutor)) return false;
    if (choices.some(({ key, values }) => !values.has(neighborhoodKey(v[key])))) return false;
    const date = v[q.reference];
    if (!date && (q.start || q.end || q.reference !== "created")) {
      if (q.reference !== "performed" || item.status === ProcedureStatus.DONE) missing.add(item.request);
      return false;
    }
    return (!q.start || date >= q.start) && (!q.end || date <= q.end);
  });
  return { matches, missing: missing.size };
}

export function filterOptions(items: ReportItem[], { requestTypes = [], neighborhoods = [], breeds = [], speciesOptions = [] }: AnyRecord) {
  const areas = [...neighborhoodNames(neighborhoods), unavailable];
  const seeds: Partial<Record<Facet, string[]>> = {
    stage: requestStageOptions.map((s) => s.label), fee: [charged, free, unavailable], chipState: Object.values(chipLabels),
    ownership: [withTutor, noTutor], agenda: [regular, campaign], outcome: Object.values(outcomeLabels),
    type: requestTypes.filter((t) => t.active !== false).map((t) => t.name), tutorArea: areas, animalArea: areas,
    species: speciesOptions.map((s) => typeof s === "string" ? s : s.name),
  };
  const options = {} as Record<Facet, string[]>;
  const breedSpecies = new Map<string, Set<string>>();
  function recordBreed(name: string, species: string) {
    if (!name || !species) return;
    const key = neighborhoodKey(name);
    if (!breedSpecies.has(key)) breedSpecies.set(key, new Set());
    breedSpecies.get(key)!.add(neighborhoodKey(species));
  }
  for (const breed of breeds.filter((b) => b.active !== false)) {
    recordBreed(breed.name, speciesOptions.find((s) => s.id === breed.speciesId)?.name);
  }
  seeds.breed = breeds.filter((b) => b.active !== false).map((b) => b.name);
  for (const item of items) recordBreed(item.values.breed, item.values.species);
  for (const key of facets) {
    const unique = new Map<string, string>();
    for (const value of [...(seeds[key] || []), ...items.map((i) => i.values[key])]) {
      if (value && !unique.has(neighborhoodKey(value))) unique.set(neighborhoodKey(value), value);
    }
    options[key] = [...unique.values()];
    if (!["stage", "outcome", "fee", "chipState"].includes(key)) options[key].sort((a, b) => a.localeCompare(b, "pt-BR"));
  }
  return { options, breedSpecies };
}
