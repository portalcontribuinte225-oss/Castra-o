import { pool } from "../../db/index.js";
import { isGlobalUser, isInternalUser, isMunicipalAdmin } from "../../tenant.js";
import { findUserPermissionGroup, readMunicipalityPermissions } from "../config-permission.js";
import { isUuid } from "../../repositories/request-tracking.js";
import {
  ATTENDANCE_PERMISSIONS, ATTENDANCE_PERMISSION_FIELD, AttendancePermission, AttendanceStatus, effectiveAttendancePermissions,
} from "../../../../shared/whatsapp-attendance-contract.js";
import { readSectorColor } from "../../../../shared/sector-color-contract.js";

const asList = (value) => (Array.isArray(value) ? value : []);
const sectorIdsOf = (teamUser) => [...new Set([...asList(teamUser?.sectorIds), teamUser?.sectorId].filter((id) => typeof id === "string" && id))];

// What a team account may do in the desk, by the same rule as the configuration items: the global administration may everything;
// an account with an active group has the group's permissions; without a group, only the manager of the municipality.
function permissionsOf(user, teamUser, group) {
  if (isGlobalUser(user)) return [...ATTENDANCE_PERMISSIONS];
  if (group) return effectiveAttendancePermissions(group[ATTENDANCE_PERMISSION_FIELD]);
  return isMunicipalAdmin({ ...user, role: user.role || teamUser?.role }) ? [...ATTENDANCE_PERMISSIONS] : [];
}

function sectorsOf(teams) {
  return asList(teams?.sectors).filter((sector) => sector && typeof sector.id === "string").map((sector) => ({
    id: sector.id, name: String(sector.name || ""), color: readSectorColor(sector.color).color, active: sector.active !== false,
  }));
}

// The people of the municipality who may take attendances: the candidates for the "Responsável" filter and for a transfer. Only
// active accounts that really belong to the municipality count, whatever the team list says.
async function assigneesOf(teams, groups, municipalityId, database) {
  const candidates = asList(teams?.users).filter((entry) => isUuid(String(entry?.id || "")) && entry.active !== false).flatMap((entry) => {
    const person = { id: String(entry.id), role: entry.role, municipalityId };
    const { group } = findUserPermissionGroup(person, { teams, groups });
    if (!permissionsOf(person, entry, group).includes(AttendancePermission.ASSIGN)) return [];
    return [{ id: person.id, name: String(entry.name || ""), sectorIds: sectorIdsOf(entry) }];
  });
  if (!candidates.length) return [];
  const { rows } = await database.query(
    "SELECT id FROM users WHERE id = ANY($1::uuid[]) AND municipality_id = $2 AND active = TRUE",
    [candidates.map(({ id }) => id), municipalityId],
  );
  const accounts = new Set(rows.map(({ id }) => String(id)));
  return candidates.filter(({ id }) => accounts.has(id));
}

// The person acting in the desk of a municipality, with everything the rules below need.
export async function loadAttendanceActor(user, municipalityId, { database = pool } = {}) {
  if (!user || !isInternalUser(user) || !municipalityId) return null;
  const global = isGlobalUser(user);
  if (!global && String(user.municipalityId || user.municipality_id || "") !== String(municipalityId)) return null;
  const { teams, groups } = await readMunicipalityPermissions(municipalityId, database);
  const { teamUser, group } = findUserPermissionGroup(user, { teams, groups });
  const permissions = new Set(permissionsOf(user, teamUser, group));
  return {
    userId: String(user.id),
    municipalityId: String(municipalityId),
    permissions,
    sectorIds: sectorIdsOf(teamUser),
    sectors: sectorsOf(teams),
    assignees: await assigneesOf(teams, groups, municipalityId, database),
  };
}

// The active sectors of a municipality with how many people may take attendances in each: a START option sent to a sector that
// nobody attends would leave its conversations waiting.
export async function loadAttendanceSectors(municipalityId, { database = pool } = {}) {
  const { teams, groups } = await readMunicipalityPermissions(municipalityId, database);
  const assignees = await assigneesOf(teams, groups, municipalityId, database);
  return sectorsOf(teams).filter(({ active }) => active).map(({ id, name, color }) => ({
    id, name, color, attendants: assignees.filter(({ sectorIds }) => sectorIds.includes(id)).length,
  }));
}

export const canUseDesk = (actor) => Boolean(actor?.permissions.has(AttendancePermission.ACCESS));

// Which attendances the person sees: the triage queue and their sectors (or all, with the permission), the ones nobody took and
// their own (or everyone's, with the permission).
export function visibilityScope(actor) {
  return {
    userId: actor.userId,
    sectorIds: actor.permissions.has(AttendancePermission.VIEW_ALL_SECTORS) ? null : actor.sectorIds,
    viewOthers: actor.permissions.has(AttendancePermission.VIEW_OTHERS),
  };
}

// What the person may do with one attendance they see. The server answers this for every card, so the screen never repeats the rule.
export function attendanceAbilities(actor, attendance) {
  const has = (permission) => actor.permissions.has(permission);
  const mine = Boolean(attendance.assignee_id) && String(attendance.assignee_id) === actor.userId;
  const nobody = !attendance.assignee_id;
  const reachable = mine || nobody || has(AttendancePermission.MANAGE_OTHERS);
  const open = attendance.status !== AttendanceStatus.CLOSED;
  const inProgressMine = mine && attendance.status === AttendanceStatus.IN_PROGRESS;
  return {
    assign: has(AttendancePermission.ASSIGN) && open && !mine && (nobody || has(AttendancePermission.MANAGE_OTHERS)),
    transfer: has(AttendancePermission.TRANSFER) && open && reachable,
    close: has(AttendancePermission.CLOSE_REOPEN) && open && reachable,
    reopen: has(AttendancePermission.CLOSE_REOPEN) && !open && reachable,
    tag: open && reachable,
    reply: inProgressMine,
    sendTemplate: inProgressMine && has(AttendancePermission.SEND_TEMPLATE),
    viewRequests: has(AttendancePermission.VIEW_REQUESTS),
  };
}

// Where a transfer may go: an active sector of the municipality or the triage queue (null), and optionally a person who may take
// attendances and belongs to that sector (anyone who may take them, for the triage queue).
export function transferTarget(actor, { sectorId, assigneeId }) {
  const sector = sectorId === null ? null : actor.sectors.find((item) => item.id === sectorId && item.active);
  if (sectorId !== null && !sector) return { error: "Escolha um setor ativo do município." };
  if (assigneeId === null) return { sectorId, assigneeId: null };
  const person = actor.assignees.find((item) => item.id === assigneeId);
  if (!person || (sector && !person.sectorIds.includes(sector.id))) return { error: "Escolha uma pessoa do setor que possa assumir atendimentos." };
  return { sectorId, assigneeId };
}
