import type { AnyRecord } from "../../types";
import { getRequestTypeNames } from "../../analytics";
import { getItemMunicipalityId } from "../../domain";
import { isUsableNeighborhood, neighborhoodKey } from "../neighborhoods/neighborhoods";
import { tutorNeighborhoodOf } from "../neighborhoods/neighborhood-report";
import { NOT_INFORMED_LABEL } from "./dashboard-data";
import { isInRange, type PeriodRange } from "./dashboard-period";
import { percent } from "./metric-math";
import { createdDateOf, isCancelledRequest, isCompletedRequest, isOpenRequest, outcomeDateOf, performedProceduresOf, servedAnimalsOf } from "./request-outcome";

export enum NeighborhoodColumn {
  NAME = "name",
  REQUESTED = "requested",
  ANIMALS_SERVED = "animalsServed",
  OPEN = "open",
  COMPLETED = "completed",
  CANCELLED = "cancelled",
  COMPLETION_RATE = "completionRate",
  TOP_TYPE = "topType",
  LAST_SERVED = "lastServedAt",
}

export interface NeighborhoodRow {
  key: string;
  municipalityId: string;
  name: string;
  registered: boolean;
  requested: number;
  animalsServed: number;
  proceduresPerformed: number;
  open: number;
  completed: number;
  cancelled: number;
  completionRate: number | null;
  topType: string;
  lastServedAt: Date | null;
  typeCounts: Record<string, number>;
}

export interface NeighborhoodReport {
  rows: NeighborhoodRow[];
  registeredCount: number;
  servedCount: number;
  neverServedCount: number;
  coverage: number | null;
  // The neighborhood with the most requests in the period and the one with the longest queue today, when there is any.
  topDemand: NeighborhoodRow | null;
  topQueue: NeighborhoodRow | null;
}

function animalNeighborhood(request: AnyRecord, animal: AnyRecord): string {
  return String(animal?.neighborhood || "").trim() || tutorNeighborhoodOf(request);
}

// Each neighborhood counts a request once. Animals without a neighborhood use the tutor's.
export function requestNeighborhoods(request: AnyRecord): { key: string; name: string }[] {
  const animals = Array.isArray(request.animals) && request.animals.length ? request.animals : [{}];
  const places = new Map<string, string>();
  for (const animal of animals) {
    const name = animalNeighborhood(request, animal);
    const key = neighborhoodKey(name);
    if (!places.has(key)) places.set(key, name || NOT_INFORMED_LABEL);
  }
  return [...places].map(([key, name]) => ({ key, name }));
}

function scopedNeighborhoodKey(municipalityId: string, key: string): string {
  return key && municipalityId ? `${municipalityId}:${key}` : key;
}

function emptyRow(key: string, municipalityId: string, name: string, registered: boolean): NeighborhoodRow {
  return { key, municipalityId, name, registered, requested: 0, animalsServed: 0, proceduresPerformed: 0, open: 0, completed: 0, cancelled: 0, completionRate: null, topType: "", lastServedAt: null, typeCounts: {} };
}

function topTypeOf(typeCounts: Record<string, number>): string {
  return Object.entries(typeCounts).sort(([leftName, left], [rightName, right]) => right - left || leftName.localeCompare(rightName, "pt-BR"))[0]?.[0] || "";
}

// Where the work happened: every registered neighborhood (even with nothing yet) plus any other the requests name. The
// counts follow the period; the queue is today's; the last visit looks at the whole history.
export function neighborhoodReport(requests: AnyRecord[], registered: AnyRecord[], requestTypes: AnyRecord[], range: PeriodRange, municipalities: AnyRecord[] = []): NeighborhoodReport {
  const rows = new Map<string, NeighborhoodRow>();
  const typesByMunicipality = new Map<string, AnyRecord[]>();
  for (const type of requestTypes) {
    const id = getItemMunicipalityId(type);
    const catalog = typesByMunicipality.get(id) || [];
    catalog.push(type);
    typesByMunicipality.set(id, catalog);
  }
  for (const neighborhood of registered.filter(isUsableNeighborhood)) {
    const municipalityId = getItemMunicipalityId(neighborhood);
    const name = neighborhood.name.trim();
    const key = scopedNeighborhoodKey(municipalityId, neighborhoodKey(name));
    if (!rows.has(key)) rows.set(key, emptyRow(key, municipalityId, name, true));
  }
  requests.forEach((request) => {
    const municipalityId = getItemMunicipalityId(request);
    const arrived = isInRange(createdDateOf(request), range);
    const open = isOpenRequest(request);
    const closedInPeriod = !open && isInRange(outcomeDateOf(request), range);
    const types = arrived ? getRequestTypeNames(request, requestTypes) : [];
    requestNeighborhoods(request).forEach((place) => {
      const key = scopedNeighborhoodKey(municipalityId, place.key);
      const row = rows.get(key) || emptyRow(key, municipalityId, place.name, false);
      rows.set(key, row);
      if (arrived) {
        row.requested += 1;
        types.forEach((type) => { row.typeCounts[type] = (row.typeCounts[type] || 0) + 1; });
      }
      if (open) row.open += 1;
      if (closedInPeriod && isCompletedRequest(request)) row.completed += 1;
      if (closedInPeriod && isCancelledRequest(request)) row.cancelled += 1;
    });
    servedAnimalsOf(request).forEach(({ animal, dates }) => {
      const key = scopedNeighborhoodKey(municipalityId, neighborhoodKey(animalNeighborhood(request, animal)));
      const row = rows.get(key);
      if (!row) return;
      if (dates.some((date) => isInRange(date, range))) row.animalsServed += 1;
      for (const date of dates) if (!row.lastServedAt || date > row.lastServedAt) row.lastServedAt = date;
    });
    const catalog = typesByMunicipality.get(municipalityId) || typesByMunicipality.get("") || [];
    for (const { animal, dates } of performedProceduresOf(request, catalog)) {
      const name = animalNeighborhood(request, animal);
      const key = scopedNeighborhoodKey(municipalityId, neighborhoodKey(name));
      const row = rows.get(key);
      if (row) row.proceduresPerformed += dates.filter((date) => isInRange(date, range)).length;
    }
  });
  const nameCounts = new Map<string, number>();
  for (const row of rows.values()) {
    const name = neighborhoodKey(row.name);
    nameCounts.set(name, (nameCounts.get(name) || 0) + 1);
  }
  const municipalityNames = new Map(municipalities.map(({ id, name }) => [id, name]));
  const finished = [...rows.values()].map((row) => ({
    ...row,
    name: (nameCounts.get(neighborhoodKey(row.name)) || 0) > 1
      ? `${row.name} · ${municipalityNames.get(row.municipalityId) || "Município não informado"}`
      : row.name,
    completionRate: percent(row.completed, row.completed + row.open),
    topType: topTypeOf(row.typeCounts),
  }));
  const registeredRows = finished.filter((row) => row.registered);
  const servedCount = registeredRows.filter((row) => row.lastServedAt).length;
  const named = finished.filter((row) => row.key);
  const [byDemand] = sortNeighborhoodRows(named, NeighborhoodColumn.REQUESTED, true);
  const [byQueue] = sortNeighborhoodRows(named, NeighborhoodColumn.OPEN, true);
  return {
    rows: sortNeighborhoodRows(finished, NeighborhoodColumn.REQUESTED, true),
    registeredCount: registeredRows.length,
    servedCount,
    neverServedCount: registeredRows.length - servedCount,
    coverage: percent(servedCount, registeredRows.length),
    topDemand: byDemand?.requested ? byDemand : null,
    topQueue: byQueue?.open ? byQueue : null,
  };
}

const SORT_VALUES: Record<NeighborhoodColumn, (row: NeighborhoodRow) => string | number | null> = {
  [NeighborhoodColumn.NAME]: (row) => row.name,
  [NeighborhoodColumn.REQUESTED]: (row) => row.requested,
  [NeighborhoodColumn.ANIMALS_SERVED]: (row) => row.animalsServed,
  [NeighborhoodColumn.OPEN]: (row) => row.open,
  [NeighborhoodColumn.COMPLETED]: (row) => row.completed,
  [NeighborhoodColumn.CANCELLED]: (row) => row.cancelled,
  [NeighborhoodColumn.COMPLETION_RATE]: (row) => row.completionRate,
  [NeighborhoodColumn.TOP_TYPE]: (row) => row.topType || null,
  [NeighborhoodColumn.LAST_SERVED]: (row) => (row.lastServedAt ? row.lastServedAt.getTime() : null),
};

// Orders the rows by a column; rows without a value go last either way, and ties fall back to the name.
export function sortNeighborhoodRows(rows: NeighborhoodRow[], column: NeighborhoodColumn, descending: boolean): NeighborhoodRow[] {
  const valueOf = SORT_VALUES[column];
  return [...rows].sort((left, right) => {
    const a = valueOf(left);
    const b = valueOf(right);
    if (a === null || b === null) {
      if (a !== b) return a === null ? 1 : -1;
    } else if (a !== b) {
      const order = typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), "pt-BR");
      return descending ? -order : order;
    }
    return left.name.localeCompare(right.name, "pt-BR");
  });
}

export function neighborhoodProcedureRanking(rows: NeighborhoodRow[]) {
  return rows.filter((row) => row.proceduresPerformed > 0)
    .map(({ name, proceduresPerformed }) => ({ label: name, value: proceduresPerformed }))
    .sort((left, right) => right.value - left.value || left.label.localeCompare(right.label, "pt-BR"));
}
