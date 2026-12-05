import { randomUUID } from "node:crypto";
import { ATTENDANCE_PERMISSION_FIELD } from "../../../shared/whatsapp-attendance-contract.js";
import { WORKSPACE_ACTION_FIELD } from "../../../shared/config-permission-contract.js";
import { pool } from "../db/index.js";
import { DEFAULT_PERMISSION_GROUP_ID, buildDefaultPermissionGroup } from "../municipalityDefaults.js";
import { withAuthTransaction } from "../repositories/auth-users.js";
import { lockConfigValue, updateConfigValueInTransaction } from "../repositories/config-values.js";
import { MUNICIPALITY_ADMIN_ROLE } from "../tenant.js";
import { AUDIT_ACTIONS } from "./audit.js";
import { PERMISSION_GROUPS_CONFIG_KEY, TEAMS_CONFIG_KEY, readMunicipalityPermissions } from "./config-permission.js";

const permissionFields = ["allowedMenuItems", "allowedConfigItems", WORKSPACE_ACTION_FIELD, ATTENDANCE_PERMISSION_FIELD];

export function planDefaultAdminPermissions(user, { teams, groups }) {
  if (user?.is_default_admin !== true || user.role !== MUNICIPALITY_ADMIN_ROLE || !user.municipality_id) return null;
  if ((teams !== undefined && !Array.isArray(teams?.users)) || (groups !== undefined && !Array.isArray(groups))) {
    throw new Error("The municipality's team or permission groups have an invalid format.");
  }

  const members = teams?.users ?? [];
  const catalog = groups ?? [];
  const assignments = members.filter((member) => member?.id === user.id);
  if (assignments.length > 1) throw new Error("The default administrator has duplicate team entries.");
  const [member] = assignments;
  const assignedGroups = catalog.filter((group) => group?.id && group.id === member?.permissionGroupId);
  if (assignedGroups.length > 1) throw new Error("The default administrator has an ambiguous permission group.");
  const [original] = assignedGroups;
  const defaults = buildDefaultPermissionGroup();
  const expectedGrants = (group) => permissionFields.every((field) =>
    Array.isArray(group[field]) && defaults[field].every((permission) => group[field].includes(permission)));
  if (original && original.active !== false && expectedGrants(original)) return null;

  const isUsedByOthers = (id) => members.some((entry) => entry?.id !== user.id && entry?.permissionGroupId === id);
  const canUpdate = original?.id === DEFAULT_PERMISSION_GROUP_ID && !isUsedByOthers(original.id);
  const canCreateDefault = !isUsedByOthers(DEFAULT_PERMISSION_GROUP_ID) && !catalog.some((group) => group?.id === DEFAULT_PERMISSION_GROUP_ID);
  const groupId = canUpdate || canCreateDefault ? DEFAULT_PERMISSION_GROUP_ID : `grupo_${randomUUID()}`;
  const group = { ...(canUpdate ? original : {}), ...defaults, id: groupId };
  const nextGroups = canUpdate ? catalog.map((entry) => entry === original ? group : entry) : [...catalog, group];
  if (member?.permissionGroupId === groupId) return { groups: nextGroups, groupId };

  const nextMember = member ? { ...member, permissionGroupId: groupId } : {
    id: user.id, municipalityId: user.municipality_id, name: user.name || "Administrador municipal", email: user.email,
    role: user.role, active: user.active, defaultMunicipalityUser: true, permissionGroupId: groupId,
  };
  const users = member ? members.map((entry) => entry === member ? nextMember : entry) : [...members, nextMember];
  return { groups: nextGroups, teams: { sectors: [], ...teams, users }, groupId };
}

export async function completeDefaultAdminPermissions(municipalityId, { apply = false, database = pool } = {}) {
  return withAuthTransaction(async (client) => {
    const { rows } = await client.query(
      `SELECT id, name, email, active, role, municipality_id, is_default_admin FROM users
        WHERE municipality_id = $1 AND role = $2 AND is_default_admin IS TRUE${apply ? " FOR UPDATE" : ""}`,
      [municipalityId, MUNICIPALITY_ADMIN_ROLE],
    );
    if (rows.length > 1) throw new Error("The municipality has more than one default administrator.");
    if (!rows.length) return { municipalityId, status: "no-default-admin" };

    if (apply) {
      await lockConfigValue(client, TEAMS_CONFIG_KEY, municipalityId);
      await lockConfigValue(client, PERMISSION_GROUPS_CONFIG_KEY, municipalityId);
    }
    const plan = planDefaultAdminPermissions(rows[0], await readMunicipalityPermissions(municipalityId, client));
    if (!plan) return { municipalityId, status: "unchanged" };
    if (!apply) return { municipalityId, status: "pending" };

    const audit = { action: AUDIT_ACTIONS.CONFIG_UPDATE, entityType: "config", required: true,
      changes: { defaultAdminId: rows[0].id, groupId: plan.groupId } };
    await updateConfigValueInTransaction(client, PERMISSION_GROUPS_CONFIG_KEY, municipalityId, () => plan.groups,
      { ...audit, entityId: PERMISSION_GROUPS_CONFIG_KEY });
    if (plan.teams) await updateConfigValueInTransaction(client, TEAMS_CONFIG_KEY, municipalityId, () => plan.teams,
      { ...audit, entityId: TEAMS_CONFIG_KEY });
    return { municipalityId, status: "updated" };
  }, database);
}
