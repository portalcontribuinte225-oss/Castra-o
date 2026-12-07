import type { AnyRecord } from "../../types";
import { countBy, getRequestClosingActor } from "../../analytics";
import { getItemMunicipalityId } from "../../domain";
import type { ChartItem } from "./dashboard-data";
import type { PeriodRange } from "./dashboard-period";
import { percent } from "./metric-math";
import { arrivedInRange, closedInRange, isOpenRequest } from "./request-outcome";

export interface PersonLoad {
  label: string;
  assigned: number;
  closed: number;
}

export interface LoadConcentration {
  name: string;
  count: number;
  total: number;
  share: number | null;
}

export interface TeamSummary {
  activeUsers: number;
  activeSectors: number;
  peopleWithQueue: number;
  queuePerPerson: number | null;
  closedPerPerson: number | null;
}

const NO_SECTOR_LABEL = "Sem setor";
const NO_RESPONSIBLE_LABEL = "Sem responsável";

interface TeamPerson {
  key: string;
  name: string;
}

function teamUsers(teams: AnyRecord, currentUser: AnyRecord | null): AnyRecord[] {
  const users: AnyRecord[] = teams.users || [];
  return currentUser && !users.some((user) => user.id === currentUser.id) ? [...users, currentUser] : users;
}

function resolvePerson(reference: string, request: AnyRecord, users: AnyRecord[], assignedId = false): TeamPerson | null {
  if (!reference || (!assignedId && (reference === NO_RESPONSIBLE_LABEL || reference === request.assignedSectorName))) return null;
  const municipalityId = getItemMunicipalityId(request);
  let user = users.find((item) => String(item.id || "") === reference);
  if (!user) {
    const matches = users.filter((item) => {
      const ownerId = getItemMunicipalityId(item);
      const sameMunicipality = !municipalityId || !ownerId || ownerId === municipalityId;
      return sameMunicipality && (item.email === reference || (!assignedId && item.name === reference));
    });
    if (matches.length === 1) user = matches[0];
  }
  const technicalId = /^[a-f0-9-]{6,}$/i.test(reference);
  const id = user?.id || user?.email || (assignedId || technicalId ? reference : "");
  const assignedName = assignedId ? request.assignedUserName || request.responsible : "";
  return {
    key: id ? `user:${id}` : `name:${municipalityId}:${reference}`,
    name: user?.name || assignedName || (technicalId ? "Usuário não identificado" : reference),
  };
}

function personOf(request: AnyRecord, users: AnyRecord[]): TeamPerson | null {
  const id = String(request.assignedUserId || "").trim();
  const name = String(request.assignedUserName || request.responsible || "").trim();
  return resolvePerson(id || name, request, users, Boolean(id));
}

function closerOf(request: AnyRecord, users: AnyRecord[]): TeamPerson | null {
  const actor = getRequestClosingActor(request);
  return actor ? resolvePerson(actor, request, users) : personOf(request, users);
}

// The mean with one decimal, for small averages such as requests per person; null when there is no one to divide by.
function perPerson(total: number, people: number): number | null {
  return people > 0 ? Math.round((total / people) * 10) / 10 : null;
}

// The team as registered (active users and sectors) and as it works: who holds today's queue, how much each holds and how
// much each person who closed requests in the period closed.
export function teamSummary(requests: AnyRecord[], range: PeriodRange, teams: AnyRecord, currentUser: AnyRecord | null): TeamSummary {
  const users = teamUsers(teams, currentUser);
  const assigned = requests.filter(isOpenRequest).map((request) => personOf(request, users)).filter(Boolean);
  const closers = closedInRange(requests, range).map((request) => closerOf(request, users)).filter(Boolean);
  const peopleWithQueue = new Set(assigned.map((person) => person.key)).size;
  return {
    activeUsers: (teams.users || []).filter((user: AnyRecord) => user.active !== false).length,
    activeSectors: (teams.sectors || []).filter((sector: AnyRecord) => sector.active !== false).length,
    peopleWithQueue,
    queuePerPerson: perPerson(assigned.length, peopleWithQueue),
    closedPerPerson: perPerson(closers.length, new Set(closers.map((person) => person.key)).size),
  };
}

// What each person received (the requests that arrived in the period under their name) against what they closed in it.
export function personLoads(requests: AnyRecord[], range: PeriodRange, teams: AnyRecord, currentUser: AnyRecord | null): PersonLoad[] {
  const loads = new Map<string, PersonLoad>();
  const users = teamUsers(teams, currentUser);
  for (const user of teams.users || []) {
    const label = String(user.name || user.email || "").trim();
    if (user.active === false || !label) continue;
    const identity = user.id || user.email;
    const key = identity ? `user:${identity}` : `name:${getItemMunicipalityId(user)}:${label}`;
    loads.set(key, { label, assigned: 0, closed: 0 });
  }
  const add = (person: TeamPerson | null, field: "assigned" | "closed") => {
    if (!person) return;
    const load = loads.get(person.key) || { label: person.name, assigned: 0, closed: 0 };
    load[field] += 1;
    loads.set(person.key, load);
  };
  arrivedInRange(requests, range).forEach((request) => add(personOf(request, users), "assigned"));
  closedInRange(requests, range).forEach((request) => add(closerOf(request, users), "closed"));
  return [...loads.values()]
    .sort((left, right) => right.assigned + right.closed - (left.assigned + left.closed) || left.label.localeCompare(right.label, "pt-BR"));
}

// Where today's queue is waiting, by sector.
export function queueBySector(requests: AnyRecord[], teams: AnyRecord, municipalities: AnyRecord[] = []): ChartItem[] {
  const sectors: AnyRecord[] = teams.sectors || [];
  const totals = new Map<string, ChartItem & { municipalityId: string }>();
  const sectorKey = (sector: AnyRecord) => JSON.stringify([getItemMunicipalityId(sector), sector.id || sector.name]);
  for (const sector of sectors) {
    if (sector.active !== false && sector.name) totals.set(sectorKey(sector), {
      label: sector.name, value: 0, municipalityId: getItemMunicipalityId(sector),
    });
  }
  for (const request of requests.filter(isOpenRequest)) {
    const municipalityId = getItemMunicipalityId(request);
    const candidates = sectors.filter((sector) => !municipalityId || !getItemMunicipalityId(sector) || getItemMunicipalityId(sector) === municipalityId);
    const sector = candidates.find(({ id }) => id && id === request.assignedSectorId)
      || candidates.find(({ name }) => name && name === request.assignedSectorName);
    const label = sector?.name || request.assignedSectorName || NO_SECTOR_LABEL;
    const key = sector ? sectorKey(sector) : label === NO_SECTOR_LABEL ? label : JSON.stringify([municipalityId, label]);
    const total = totals.get(key) || { label, value: 0, municipalityId: sector ? getItemMunicipalityId(sector) : municipalityId };
    total.value++;
    totals.set(key, total);
  }
  const entries = [...totals.values()];
  const labelCounts = new Map<string, number>();
  for (const { label } of entries) labelCounts.set(label, (labelCounts.get(label) || 0) + 1);
  const municipalityNames = new Map(municipalities.map(({ id, name }) => [id, name]));
  return entries.map(({ label, value, municipalityId }) => ({
    label: (labelCounts.get(label) || 0) > 1 && municipalityNames.has(municipalityId)
      ? `${label} · ${municipalityNames.get(municipalityId)}` : label,
    value,
  })).sort((left, right) => right.value - left.value || left.label.localeCompare(right.label, "pt-BR"));
}

// How much of today's queue assigned to people sits with the person who holds the most.
export function loadConcentration(requests: AnyRecord[], teams: AnyRecord, currentUser: AnyRecord | null): LoadConcentration | null {
  const users = teamUsers(teams, currentUser);
  const people = requests.filter(isOpenRequest).map((request) => personOf(request, users)).filter(Boolean);
  const [top] = countBy(people, (person) => person.key);
  if (!top) return null;
  const person = people.find(({ key }) => key === top.label);
  return { name: person.name, count: top.value, total: people.length, share: percent(top.value, people.length) };
}
