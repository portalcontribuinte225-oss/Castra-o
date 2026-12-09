import { PERMISSION_GROUPS_CONFIG_KEY } from "../../../shared/config-keys.js";
import { pool } from "../db/index.js";
import { readConfigValue } from "../repositories/config-values.js";
import { isGlobalUser, isInternalUser, isMasterUser, isMunicipalAdmin } from "../tenant.js";
import { hasWorkspaceAction, hasWorkspaceConfig, hasWorkspaceMenu, WorkspaceAction, WorkspaceMenu } from "../../../shared/config-permission-contract.js";

export const TEAMS_CONFIG_KEY = "castragestao:teams";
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
  if (isGlobalUser(user) || isMunicipalAdmin(user)) return true;
  const group = activePermissionGroup(teamUserOf(user, teams), groups);
  return !group || hasWorkspaceMenu(group, WorkspaceMenu.REQUESTS);
}

export async function userHasWorkspaceMenu(user, municipalityId, menu, database = pool) {
  if (!user || !isInternalUser(user)) return false;
  if (isGlobalUser(user)) return true;
  if (!municipalityId || (user.municipalityId || user.municipality_id) !== municipalityId) return false;
  if (isMunicipalAdmin(user)) return true;
  const { group } = findUserPermissionGroup(user, await readMunicipalityPermissions(municipalityId, database));
  const menus = Array.isArray(menu) ? menu : [menu];
  return menus.some((item) => {
    if (group) return hasWorkspaceMenu(group, item);
    return item !== WorkspaceMenu.ANIMALS && item !== WorkspaceMenu.SETTINGS;
  });
}

export async function userHasWorkspaceAction(user, municipalityId, action, database = pool) {
  if (!user || !isInternalUser(user) || !Object.values(WorkspaceAction).includes(action)) return false;
  const requiresGrant = action === WorkspaceAction.QUICK_ATTENDANCE || action === WorkspaceAction.APPROVE_DOSAGES;
  if (isMasterUser(user)) return true;
  if (isGlobalUser(user)) return !requiresGrant;
  if (!municipalityId || (user.municipalityId || user.municipality_id) !== municipalityId) return false;
  if (isMunicipalAdmin(user)) return true;
  const { group } = findUserPermissionGroup(user, await readMunicipalityPermissions(municipalityId, database));
  return group ? hasWorkspaceAction(group, action) : !requiresGrant;
}

// Administrators have configuration access. Other staff need a grant in the active permission group of their own municipality.
export async function userHasConfigItem(user, item, { database = pool } = {}) {
  if (!user || !isInternalUser(user)) return false;
  if (isGlobalUser(user)) return true;
  const municipalityId = user.municipalityId || user.municipality_id;
  if (!municipalityId) return false;
  if (isMunicipalAdmin(user)) return true;
  const { teams, groups } = await readMunicipalityPermissions(municipalityId, database);
  return hasWorkspaceConfig(activePermissionGroup(teamUserOf(user, teams), groups), item);
}
