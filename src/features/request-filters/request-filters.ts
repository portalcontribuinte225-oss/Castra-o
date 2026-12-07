import type { AnyRecord } from "../../types";
import { isRequestOnScheduleDate, requestTypeLabels } from "../../domain";
import { RequestStage, getRequestStage, requestStageOptions, requestStageOrder } from "./request-stage";
import { ScheduleKind } from "../../../shared/schedule-contract.js";

export const ACCESS_REQUEST_SOURCE = "access_request";
export const UNASSIGNED_ASSIGNEE_KEY = "__unassigned__";

const UNASSIGNED_ASSIGNEE_LABEL = "Sem responsável";
const UNKNOWN_ASSIGNEE_LABEL = "Responsável não identificado";
const MAX_PILL_VALUES = 2;
const SHORT_ID_LENGTH = 6;

export enum RequestFilterDimension {
  STAGES = "stages",
  TYPES = "types",
  ASSIGNEES = "assignees",
  ARRIVAL = "arrival",
  SCHEDULE_KIND = "scheduleKinds",
  SCHEDULE_LOCATION = "scheduleLocations",
}

export const requestFilterDimensionLabels: Record<RequestFilterDimension, string> = {
  [RequestFilterDimension.STAGES]: "Etapa",
  [RequestFilterDimension.TYPES]: "Tipo",
  [RequestFilterDimension.ASSIGNEES]: "Responsável",
  [RequestFilterDimension.ARRIVAL]: "Recepção",
  [RequestFilterDimension.SCHEDULE_KIND]: "Tipo de agenda",
  [RequestFilterDimension.SCHEDULE_LOCATION]: "Local/Bairro da parada",
};
export const scheduleKindOptions = [{ value: ScheduleKind.REGULAR, label: "Normal" }, { value: ScheduleKind.CAMPAIGN, label: "Buscão" }];

export const confirmArrivalOption = { value: RequestFilterDimension.ARRIVAL, label: "Confirmar chegada" };

export interface RequestListFilters {
  stages: RequestStage[];
  types: string[];
  assignees: string[];
  todayOnly: boolean;
  arrivalPending: boolean;
  scheduleKinds?: string[];
  scheduleLocations?: string[];
}

export interface RequestFilterContext {
  today: string;
  pendingArrivalIds?: ReadonlySet<string>;
  appointments?: ReadonlyMap<string, { kind: string; locationName: string }>;
}

export interface RequestFilterOption {
  value: string;
  label: string;
}

export interface RequestFacetCounts {
  stages: Record<RequestStage, number>;
  today: number;
  arrivalPending: number;
  types: Record<string, number>;
  assignees: Record<string, number>;
  scheduleKinds?: Record<string, number>;
  scheduleLocations?: Record<string, number>;
}

export interface ActiveFilterPill<Dimension extends string = RequestFilterDimension> {
  dimension: Dimension;
  label: string;
}

// Every group empty means "show everything".
export const initialRequestFilters: RequestListFilters = {
  stages: [],
  types: [],
  assignees: [],
  todayOnly: false,
  arrivalPending: false,
};

interface ItemFacets {
  isAccessRequest: boolean;
  stage: RequestStage;
  // One key per procedure of the request: a request with two procedures shows up under each of them.
  typeKeys: string[];
  assigneeKey: string;
  isToday: boolean;
  arrivalPending: boolean;
  scheduleKind: string;
  scheduleLocation: string;
}

interface OmittedFilters {
  stages?: boolean;
  types?: boolean;
  assignees?: boolean;
  today?: boolean;
  arrival?: boolean;
  scheduleKind?: boolean;
  scheduleLocation?: boolean;
}

function isAccessRequestItem(item: AnyRecord): boolean {
  return item.__source === ACCESS_REQUEST_SOURCE;
}

export function requestAssigneeKey(item: AnyRecord): string {
  return item.assignedUserId || UNASSIGNED_ASSIGNEE_KEY;
}

function describeItem(item: AnyRecord, { today, pendingArrivalIds, appointments }: RequestFilterContext): ItemFacets {
  const isAccessRequest = isAccessRequestItem(item);
  const appointment = !isAccessRequest && appointments?.get(item.id);
  return {
    isAccessRequest,
    stage: getRequestStage(item),
    typeKeys: isAccessRequest ? [] : requestTypeLabels(item),
    assigneeKey: requestAssigneeKey(item),
    isToday: !isAccessRequest && isRequestOnScheduleDate(item, today),
    arrivalPending: !isAccessRequest && pendingArrivalIds?.has(item.id) === true,
    scheduleKind: appointment ? appointment.kind : "",
    scheduleLocation: appointment ? appointment.locationName : "",
  };
}

// Access requests only take part in the "inbox" stage, and only when it is explicitly selected.
function matchesStages(facets: ItemFacets, stages: RequestStage[]): boolean {
  if (facets.isAccessRequest) return facets.stage === RequestStage.INBOX && stages.includes(RequestStage.INBOX);
  return stages.length === 0 || stages.includes(facets.stage);
}

function matchesTypes(facets: ItemFacets, types: string[]): boolean {
  return types.length === 0 || (!facets.isAccessRequest && facets.typeKeys.some((key) => types.includes(key)));
}

function matchesAssignees(facets: ItemFacets, assignees: string[]): boolean {
  return assignees.length === 0 || (!facets.isAccessRequest && assignees.includes(facets.assigneeKey));
}

function matchesToday(facets: ItemFacets, todayOnly: boolean): boolean {
  return !todayOnly || facets.isToday;
}

function matchesFilters(facets: ItemFacets, filters: RequestListFilters, omit: OmittedFilters = {}): boolean {
  return (
    (omit.stages || matchesStages(facets, filters.stages))
    && (omit.types || matchesTypes(facets, filters.types))
    && (omit.assignees || matchesAssignees(facets, filters.assignees))
    && (omit.today || matchesToday(facets, filters.todayOnly))
    && (omit.arrival || !filters.arrivalPending || facets.arrivalPending)
    && (omit.scheduleKind || !filters.scheduleKinds?.length || filters.scheduleKinds.includes(facets.scheduleKind))
    && (omit.scheduleLocation || !filters.scheduleLocations?.length || filters.scheduleLocations.includes(facets.scheduleLocation))
  );
}

export function filterRequestItems(
  items: AnyRecord[],
  filters: RequestListFilters,
  context: RequestFilterContext,
): AnyRecord[] {
  return items.filter((item) => matchesFilters(describeItem(item, context), filters));
}

function countBy<K extends string>(keys: readonly K[], count: (key: K) => number): Record<K, number> {
  const result = {} as Record<K, number>;
  keys.forEach((key) => {
    result[key] = count(key);
  });
  return result;
}

// Each count answers "how many items would the list show if this option were applied":
// every other active filter is considered and the option's own filter group is ignored.
export function buildRequestFacetCounts(
  items: AnyRecord[],
  filters: RequestListFilters,
  context: RequestFilterContext,
): RequestFacetCounts {
  const facetsList = items.map((item) => describeItem(item, context));
  const count = (predicate: (facets: ItemFacets) => boolean) => facetsList.filter(predicate).length;

  const types: Record<string, number> = {};
  const assignees: Record<string, number> = {};
  const scheduleKinds: Record<string, number> = {};
  const scheduleLocations: Record<string, number> = {};
  facetsList.forEach((facets) => {
    if (facets.isAccessRequest) return;
    if (matchesFilters(facets, filters, { types: true })) facets.typeKeys.forEach((key) => { types[key] = (types[key] || 0) + 1; });
    if (matchesFilters(facets, filters, { assignees: true })) {
      assignees[facets.assigneeKey] = (assignees[facets.assigneeKey] || 0) + 1;
    }
    if (facets.scheduleKind && matchesFilters(facets, filters, { scheduleKind: true })) scheduleKinds[facets.scheduleKind] = (scheduleKinds[facets.scheduleKind] || 0) + 1;
    if (facets.scheduleLocation && matchesFilters(facets, filters, { scheduleLocation: true })) scheduleLocations[facets.scheduleLocation] = (scheduleLocations[facets.scheduleLocation] || 0) + 1;
  });

  return {
    stages: countBy(requestStageOrder, (stage) => count(
      (facets) => matchesStages(facets, [stage]) && matchesFilters(facets, filters, { stages: true }),
    )),
    today: count((facets) => facets.isToday && matchesFilters(facets, filters, { today: true })),
    arrivalPending: count((facets) => facets.arrivalPending && matchesFilters(facets, filters, { arrival: true })),
    types,
    assignees,
    ...(context.appointments && { scheduleKinds, scheduleLocations }),
  };
}

function compareLabels(first: string, second: string): number {
  return first.localeCompare(second, "pt-BR");
}

// Two users can share a name; append the e-mail (or a short id) so their options stay distinguishable.
function disambiguateDuplicateLabels(
  options: RequestFilterOption[],
  detailByValue: Map<string, string>,
): RequestFilterOption[] {
  const occurrences = new Map<string, number>();
  options.forEach((option) => occurrences.set(option.label, (occurrences.get(option.label) ?? 0) + 1));
  return options.map((option) => {
    if ((occurrences.get(option.label) ?? 0) < 2) return option;
    const detail = detailByValue.get(option.value) || option.value.slice(0, SHORT_ID_LENGTH);
    return { ...option, label: `${option.label} (${detail})` };
  });
}

// Selected values are always kept as options so a filter that vanished from the data can still be removed.
export function buildTypeOptions(items: AnyRecord[], selected: string[] = []): RequestFilterOption[] {
  const labels = new Set<string>(selected);
  items.forEach((item) => {
    if (!isAccessRequestItem(item)) requestTypeLabels(item).forEach((label) => labels.add(label));
  });
  return [...labels].sort(compareLabels).map((label) => ({ value: label, label }));
}

export function buildAssigneeOptions(
  items: AnyRecord[],
  users: AnyRecord[] = [],
  selected: string[] = [],
): RequestFilterOption[] {
  const userNameById = new Map<string, string>();
  const userEmailById = new Map<string, string>();
  (Array.isArray(users) ? users : []).forEach((user) => {
    if (!user?.id) return;
    if (user.name) userNameById.set(user.id, user.name);
    if (user.email) userEmailById.set(user.id, user.email);
  });

  const responsibleById = new Map<string, string>();
  let hasUnassigned = selected.includes(UNASSIGNED_ASSIGNEE_KEY);
  items.forEach((item) => {
    if (isAccessRequestItem(item)) return;
    if (!item.assignedUserId) {
      hasUnassigned = true;
      return;
    }
    if (!responsibleById.get(item.assignedUserId)) responsibleById.set(item.assignedUserId, item.responsible || "");
  });
  selected.forEach((key) => {
    if (key !== UNASSIGNED_ASSIGNEE_KEY && !responsibleById.has(key)) responsibleById.set(key, "");
  });

  const assigned = disambiguateDuplicateLabels(
    [...responsibleById.entries()].map(([value, responsible]) => ({
      value,
      label: userNameById.get(value) || responsible || UNKNOWN_ASSIGNEE_LABEL,
    })),
    userEmailById,
  ).sort((first, second) => compareLabels(first.label, second.label));

  return hasUnassigned
    ? [{ value: UNASSIGNED_ASSIGNEE_KEY, label: UNASSIGNED_ASSIGNEE_LABEL }, ...assigned]
    : assigned;
}

export function isRequestFiltersEmpty(filters: RequestListFilters): boolean {
  return filters.stages.length === 0
    && filters.types.length === 0
    && filters.assignees.length === 0
    && !filters.todayOnly
    && !filters.arrivalPending
    && !filters.scheduleKinds?.length
    && !filters.scheduleLocations?.length;
}

export function summarizeLabels(labels: string[]): string {
  const visible = labels.slice(0, MAX_PILL_VALUES).join(", ");
  const hidden = labels.length - MAX_PILL_VALUES;
  return hidden > 0 ? `${visible} +${hidden}` : visible;
}

function buildOptionPill(
  dimension: RequestFilterDimension,
  options: RequestFilterOption[],
  selected: string[],
): ActiveFilterPill | null {
  const labels = options.filter((option) => selected.includes(option.value)).map((option) => option.label);
  if (labels.length === 0) return null;
  return { dimension, label: `${requestFilterDimensionLabels[dimension]}: ${summarizeLabels(labels)}` };
}

// The "today" toggle has its own button state, so it never gets a pill.
export function buildActiveFilterPills(
  filters: RequestListFilters,
  options: { types: RequestFilterOption[]; assignees: RequestFilterOption[]; locations?: RequestFilterOption[] },
): ActiveFilterPill[] {
  return [
    buildOptionPill(RequestFilterDimension.STAGES, requestStageOptions, filters.stages),
    buildOptionPill(RequestFilterDimension.TYPES, options.types, filters.types),
    buildOptionPill(RequestFilterDimension.ASSIGNEES, options.assignees, filters.assignees),
    filters.arrivalPending ? { dimension: confirmArrivalOption.value, label: confirmArrivalOption.label } : null,
    buildOptionPill(RequestFilterDimension.SCHEDULE_KIND, scheduleKindOptions, filters.scheduleKinds || []),
    buildOptionPill(RequestFilterDimension.SCHEDULE_LOCATION, options.locations || [], filters.scheduleLocations || []),
  ].filter((pill): pill is ActiveFilterPill => pill !== null);
}

export function formatRequestCount(count: number): string {
  return `${count} ${count === 1 ? "solicitação" : "solicitações"}`;
}
