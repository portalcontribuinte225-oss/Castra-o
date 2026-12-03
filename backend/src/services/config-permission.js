import { pool } from "../db/index.js";
import { readConfigValue } from "../repositories/config-values.js";
import { isGlobalUser, isInternalUser, isMunicipalAdmin } from "../tenant.js";
import { REQUESTS_MENU_ITEM } from "../../../shared/staff-notifications-contract.js";
import { ClinicalRecordPermission } from "../../../shared/animal-history-contract.js";

export const TEAMS_CONFIG_KEY = "castragestao:teams";
const PERMISSION_GROUPS_CONFIG_KEY = "permission_groups";

export async function readMunicipalityPermissions(municipalityId, database = pool) {
  const [teams, groups] = await Promise.all([
    readConfigValue(TEAMS_CONFIG_KEY, municipalityId, database),
    readConfigValue(PERMISSION_GROUPS_CONFIG_KEY, municipalityId, database),
  ]);
  return { teams, groups };
}

// The team entry of an account: the server writes each entry with the account id.
function teamUserOf(user, teams) {
  const users = Array.isArray(teams?.users) ? teams.users : [];
  return users.find((entry) => entry && typeof entry === "object" && entry.id && String(entry.id) === String(user.id)) || null;
}

function activePermissionGroup(teamUser, groups) {
  return teamUser && (Array.isArray(groups) ? groups : []).find((entry) => entry && entry.id === teamUser.permissionGroupId && entry.active !== false);
}

// The team entry of an account and its active permission group (null when it has none).
export function findUserPermissionGroup(user, { teams, groups }) {
  const teamUser = teamUserOf(user, teams);
  return { teamUser, group: activePermissionGroup(teamUser, groups) || null };
}

export function requestsMenuAllowed(user, { teams, groups }) {
  if (!user || !isInternalUser(user)) return false;
  if (isGlobalUser(user)) return true;
  const group = activePermissionGroup(teamUserOf(user, teams), groups);
  return !group || (Array.isArray(group.allowedMenuItems) && group.allowedMenuItems.includes(REQUESTS_MENU_ITEM));
}

// Whether a staff user may work on a configuration item. The global administration always may. Everyone else is judged by the
// permission group the municipality gave them (found by the account id among its team users, as the screen does); a user with no
// active group falls back to their role, so only the manager of the municipality passes. The municipality is always the user's own.
export async function userHasConfigItem(user, item, { database = pool } = {}) {
  if (!user || !isInternalUser(user)) return false;
  if (isGlobalUser(user)) return true;
  const municipalityId = user.municipalityId || user.municipality_id;
  if (!municipalityId) return false;
  const { teams, groups } = await readMunicipalityPermissions(municipalityId, database);
  const group = activePermissionGroup(teamUserOf(user, teams), groups);
  if (group) return Array.isArray(group.allowedConfigItems) && group.allowedConfigItems.includes(item);
  return isMunicipalAdmin(user);
}

export async function clinicalRecordAccess(user, municipalityId, database = pool) {
  if (!user || !municipalityId || !isInternalUser(user)) return { read: false, write: false };
  if (isGlobalUser(user)) return { read: true, write: false };
  if ((user.municipalityId || user.municipality_id) !== municipalityId) return { read: false, write: false };
  const { group } = findUserPermissionGroup(user, await readMunicipalityPermissions(municipalityId, database));
  const read = group
    ? Array.isArray(group.allowedMenuItems) && group.allowedMenuItems.includes(ClinicalRecordPermission.READ)
    : isMunicipalAdmin(user);
  return { read, write: read && Array.isArray(group?.allowedConfigItems) && group.allowedConfigItems.includes(ClinicalRecordPermission.WRITE) };
}
