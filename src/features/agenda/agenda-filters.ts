import { RequestStatus } from "../../../shared/request-contract.js";
import type { AgendaVisit } from "./agenda-data";
import { summarizeLabels } from "../request-filters/request-filters";
import type { ActiveFilterPill, RequestFilterOption } from "../request-filters/request-filters";
import { toggleValue } from "../request-filters/use-request-filters";

export enum AgendaFilterDimension {
  TYPES = "types",
  STATUSES = "statuses",
}

export const agendaFilterDimensionLabels: Record<AgendaFilterDimension, string> = {
  [AgendaFilterDimension.TYPES]: "Tipo de atendimento",
  [AgendaFilterDimension.STATUSES]: "Status",
};

export interface AgendaFilters {
  types: string[];
  statuses: string[];
}

export interface AgendaFacetCounts {
  types: Record<string, number>;
  statuses: Record<string, number>;
}

// Every group empty means "show everything".
export const initialAgendaFilters: AgendaFilters = { types: [], statuses: [] };

export const agendaStatusOptions: RequestFilterOption[] = [
  { value: RequestStatus.NEW, label: "Nova" },
  { value: RequestStatus.SCHEDULED, label: "Agendada" },
  { value: RequestStatus.COMPLETED, label: "Realizada" },
  { value: RequestStatus.CANCELLED, label: "Cancelada" },
  { value: RequestStatus.REJECTED, label: "Indeferida" },
];

type FilterableVisit = Pick<AgendaVisit, "typeLabels" | "status">;

function matchesTypes(visit: FilterableVisit, types: string[]): boolean {
  return types.length === 0 || visit.typeLabels.some((label) => types.includes(label));
}

function matchesStatuses(visit: FilterableVisit, statuses: string[]): boolean {
  return statuses.length === 0 || statuses.includes(visit.status);
}

export function isAgendaFiltersEmpty(filters: AgendaFilters): boolean {
  return filters.types.length === 0 && filters.statuses.length === 0;
}

export function filterAgendaVisits<T extends FilterableVisit>(visits: T[], filters: AgendaFilters): T[] {
  return visits.filter((visit) => matchesTypes(visit, filters.types) && matchesStatuses(visit, filters.statuses));
}

// Each option counts what it would show while keeping the selection of the other group.
export function buildAgendaFacetCounts(visits: FilterableVisit[], filters: AgendaFilters): AgendaFacetCounts {
  const counts: AgendaFacetCounts = { types: {}, statuses: {} };
  for (const visit of visits) {
    if (matchesStatuses(visit, filters.statuses)) {
      visit.typeLabels.forEach((label) => { counts.types[label] = (counts.types[label] || 0) + 1; });
    }
    if (matchesTypes(visit, filters.types)) counts.statuses[visit.status] = (counts.statuses[visit.status] || 0) + 1;
  }
  return counts;
}

export function toggleAgendaFilter(filters: AgendaFilters, dimension: AgendaFilterDimension, value: string): AgendaFilters {
  return { ...filters, [dimension]: toggleValue(filters[dimension], value) };
}

export function clearAgendaFilter(filters: AgendaFilters, dimension: AgendaFilterDimension): AgendaFilters {
  return { ...filters, [dimension]: [] };
}

function optionPill(
  dimension: AgendaFilterDimension,
  options: RequestFilterOption[],
  selected: string[],
): ActiveFilterPill<AgendaFilterDimension> | null {
  const labels = options.filter((option) => selected.includes(option.value)).map((option) => option.label);
  if (labels.length === 0) return null;
  return { dimension, label: `${agendaFilterDimensionLabels[dimension]}: ${summarizeLabels(labels)}` };
}

export function buildAgendaFilterPills(
  filters: AgendaFilters,
  typeOptions: RequestFilterOption[],
): ActiveFilterPill<AgendaFilterDimension>[] {
  return [
    optionPill(AgendaFilterDimension.TYPES, typeOptions, filters.types),
    optionPill(AgendaFilterDimension.STATUSES, agendaStatusOptions, filters.statuses),
  ].filter((pill): pill is ActiveFilterPill<AgendaFilterDimension> => pill !== null);
}
