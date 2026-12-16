import { pool } from "../../db/index.js";
import { ATTENDANCE_MENU_MAX_OPTIONS, ATTENDANCE_MENU_NAME_MAX_LENGTH } from "../../../../shared/attendance-settings-contract.js";
import {
  ATTENDANCE_MESSAGE_PAGE_SIZE, ATTENDANCE_PAGE_SIZE, ATTENDANCE_RESUME_TEMPLATE_USE, ATTENDANCE_SEARCH_MAX_LENGTH, ATTENDANCE_STATUSES,
  AttendanceAssigneeFilter, AttendancePermission,
} from "../../../../shared/whatsapp-attendance-contract.js";
import { isUuid } from "../../repositories/request-tracking.js";
import { listAttendanceEvents } from "../../repositories/whatsapp-attendance-events.js";
import {
  countAttendanceGroups, findAttendance, findOpenAttendanceId, isAttendanceVisible, listAttendances, listLinkedRequests,
} from "../../repositories/whatsapp-attendances.js";
import { listContactMessages } from "../../repositories/whatsapp-messages.js";
import { getMunicipalityWhatsappConfig, getRuntimeConfig } from "../whatsapp.js";
import { isWhatsappReady } from "../whatsapp-credentials.js";
import { resolveActiveTemplate } from "../whatsapp-active-templates.js";
import { loadSettings } from "../attendance-settings/attendance-settings.js";
import { loadAttendanceMenu } from "../attendance-settings/attendance-menu.js";
import { visibilityScope } from "./attendance-access.js";
import { cardView, decodeCursor, encodeCursor, eventView, messageView, requestView, serviceWindow } from "./attendance-views.js";

export function notFound() {
  return Object.assign(new Error("Atendimento não encontrado."), { status: 404 });
}

const listOf = (value) => (Array.isArray(value) ? value : typeof value === "string" && value ? value.split(",") : []).map(String);

// The tags of the filter come as a JSON list, because a tag is a free name and may hold a comma.
function readTagFilter(value) {
  if (typeof value !== "string" || !value || value.length > 2_000) return [];
  try {
    const list = JSON.parse(value);
    if (!Array.isArray(list)) return [];
    const tags = list.filter((tag) => typeof tag === "string").map((tag) => tag.trim()).filter((tag) => tag && tag.length <= ATTENDANCE_MENU_NAME_MAX_LENGTH);
    return [...new Set(tags)].slice(0, ATTENDANCE_MENU_MAX_OPTIONS * 2);
  } catch {
    return [];
  }
}

// The query of the queue: situations, people, tags, "only unread" and the search. Unknown values are dropped, never trusted.
export function readDeskFilters(actor, query = {}) {
  const people = listOf(query.assignee);
  return {
    userId: actor.userId,
    statuses: [...new Set(listOf(query.status).filter((status) => ATTENDANCE_STATUSES.includes(status)))],
    mine: people.includes(AttendanceAssigneeFilter.MINE),
    unassigned: people.includes(AttendanceAssigneeFilter.NONE),
    assigneeIds: actor.permissions.has(AttendancePermission.VIEW_OTHERS) ? [...new Set(people.filter(isUuid))] : [],
    tags: readTagFilter(query.tags),
    unread: query.unread === "1" || query.unread === "true",
    text: String(query.q || "").trim().slice(0, ATTENDANCE_SEARCH_MAX_LENGTH),
  };
}

// How many attendances each option would show, keeping the other filters: options of one filter add up, filters combine.
export function countDeskOptions(groups, filters) {
  const statusMatches = (row) => !filters.statuses.length || filters.statuses.includes(row.status);
  const unreadMatches = (row) => !filters.unread || row.unread;
  const tagMatches = (row) => !filters.tags.length || row.tags.some((tag) => filters.tags.includes(tag));
  const person = (row) => (row.assignee_id ? String(row.assignee_id) : null);
  const personMatches = (row) => {
    if (!filters.mine && !filters.unassigned && !filters.assigneeIds.length) return true;
    const id = person(row);
    return (filters.mine && id === filters.userId) || (filters.unassigned && !id) || filters.assigneeIds.includes(id);
  };
  const counts = {
    status: Object.fromEntries(ATTENDANCE_STATUSES.map((status) => [status, 0])), unread: 0, assignee: { mine: 0, none: 0, people: {} }, tag: {},
  };
  for (const row of groups) {
    if (personMatches(row) && unreadMatches(row) && tagMatches(row)) counts.status[row.status] += row.total;
    if (personMatches(row) && statusMatches(row) && tagMatches(row) && row.unread) counts.unread += row.total;
    if (personMatches(row) && statusMatches(row) && unreadMatches(row)) {
      for (const tag of row.tags) counts.tag[tag] = (counts.tag[tag] || 0) + row.total;
    }
    if (statusMatches(row) && unreadMatches(row) && tagMatches(row)) {
      const id = person(row);
      if (!id) counts.assignee.none += row.total;
      else counts.assignee.people[id] = (counts.assignee.people[id] || 0) + row.total;
      if (id === filters.userId) counts.assignee.mine += row.total;
    }
  }
  return counts;
}

async function whatsappReady(municipalityId, database) {
  return isWhatsappReady(getRuntimeConfig(await getMunicipalityWhatsappConfig(municipalityId, database)));
}

export async function listDesk(actor, query, { database = pool } = {}) {
  const filters = readDeskFilters(actor, query);
  const scope = visibilityScope(actor);
  const search = { text: filters.text, requests: actor.permissions.has(AttendancePermission.VIEW_REQUESTS) };
  const cursor = decodeCursor(query.cursor);
  const [rows, groups, ready, menu] = await Promise.all([
    listAttendances(database, {
      municipalityId: actor.municipalityId, scope, search, filters, limit: ATTENDANCE_PAGE_SIZE,
      cursor: cursor && { lastMessageAt: cursor.time, id: cursor.id },
    }),
    countAttendanceGroups(database, { municipalityId: actor.municipalityId, scope, search }),
    whatsappReady(actor.municipalityId, database),
    loadAttendanceMenu(actor.municipalityId, database),
  ]);
  const last = rows.length === ATTENDANCE_PAGE_SIZE ? rows[rows.length - 1] : null;
  return {
    items: rows.map((row) => cardView(actor, row)),
    nextCursor: last ? encodeCursor(last.last_message_at, last.id) : null,
    counts: countDeskOptions(groups, filters),
    // Other people appear in the "Responsável" filter only for who may see their attendances.
    assignees: scope.viewOthers ? actor.assignees.filter(({ id }) => id !== actor.userId).map(({ id, name }) => ({ id, name })) : [],
    sectors: actor.sectors.filter(({ active }) => active).map(({ id, name, color }) => ({ id, name, color })),
    transferAssignees: actor.assignees.map(({ id, name, sectorIds }) => ({ id, name, sectorIds })),
    // The tags the filter offers: the names of the current START options.
    tagOptions: menu.map(({ name }) => name),
    whatsappReady: ready,
  };
}

// The attendance the person sees, or a 404 that says nothing about attendances they cannot see.
export async function loadVisibleAttendance(actor, id, database = pool) {
  if (!isUuid(id)) throw notFound();
  const [row, visible] = await Promise.all([
    findAttendance(database, { municipalityId: actor.municipalityId, id }),
    isAttendanceVisible(database, { municipalityId: actor.municipalityId, id, scope: visibilityScope(actor) }),
  ]);
  if (!row || !visible) throw notFound();
  return row;
}

export async function getAttendanceCard(actor, id, { database = pool } = {}) {
  return cardView(actor, await loadVisibleAttendance(actor, id, database));
}

export async function getAttendanceDetails(actor, id, { database = pool } = {}) {
  const row = await loadVisibleAttendance(actor, id, database);
  const card = cardView(actor, row);
  const [events, requests, openId, template, settings] = await Promise.all([
    listAttendanceEvents(database, { attendanceId: row.id, municipalityId: actor.municipalityId }),
    card.can.viewRequests ? listLinkedRequests(database, { municipalityId: actor.municipalityId, phone: row.phone }) : [],
    findOpenAttendanceId(database, actor.municipalityId, row.phone),
    card.can.sendTemplate ? resolveActiveTemplate(actor.municipalityId, ATTENDANCE_RESUME_TEMPLATE_USE, database) : { ok: false },
    loadSettings(actor.municipalityId, database),
  ]);
  return {
    ...card,
    wait: {
      enabled: settings.inactivity.enabled,
      paused: Boolean(row.wait_cycle?.paused),
      allowPause: settings.inactivity.allowPause,
      cycleId: row.wait_cycle?.id ?? null,
    },
    window: serviceWindow(row.last_inbound_at),
    openedAt: row.opened_at ? new Date(row.opened_at).toISOString() : null,
    closedAt: row.closed_at ? new Date(row.closed_at).toISOString() : null,
    otherOpenAttendance: Boolean(openId && openId !== row.id),
    resumeTemplateReady: Boolean(template.ok),
    // The tags the team may add: the names of the current START options.
    tagOptions: settings.menu.map(({ name }) => name),
    events: events.map((event) => eventView(actor, event)),
    requests: card.can.viewRequests ? requests.map(requestView) : null,
  };
}

// The history of the contact of an attendance, newest page first; the screen asks for older pages as the person scrolls up.
export async function listAttendanceMessages(actor, id, query, { database = pool } = {}) {
  const row = await loadVisibleAttendance(actor, id, database);
  const before = decodeCursor(query.before);
  const rows = await listContactMessages(database, {
    municipalityId: actor.municipalityId, phone: row.phone, limit: ATTENDANCE_MESSAGE_PAGE_SIZE,
    before: before && { occurredAt: before.time, id: before.id },
  });
  const oldest = rows.length === ATTENDANCE_MESSAGE_PAGE_SIZE ? rows[rows.length - 1] : null;
  return {
    items: rows.reverse().map(messageView),
    olderCursor: oldest ? encodeCursor(oldest.occurred_at, oldest.id) : null,
    window: serviceWindow(row.last_inbound_at),
  };
}
