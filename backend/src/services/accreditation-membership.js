import { PERMISSION_GROUPS_CONFIG_KEY } from "../../../shared/config-keys.js";
import { AccessRequesterDetails } from "../../../shared/access-request-contract.js";
import { WORKSPACE_ACTION_FIELD } from "../../../shared/config-permission-contract.js";
import { ATTENDANCE_PERMISSION_FIELD } from "../../../shared/whatsapp-attendance-contract.js";
import { updateConfigValueInTransaction } from "../repositories/config-values.js";
import { TEAMS_CONFIG_KEY } from "./config-permission.js";
import { saveTeamUser } from "./auth/internal-user-team.js";
import { httpError } from "./http-error.js";

const GROUP_ID = "grupo_credenciado";
const GROUP_NAME = "Credenciado";
const comparable = (value) => String(value || "").trim().toLowerCase();

export async function ensureAccreditationSector(client, municipalityId, requesterType, assignedId) {
  const kind = AccessRequesterDetails[requesterType];
  const id = `setor_credenciamento_${kind.role}`;
  let sector;
  await updateConfigValueInTransaction(client, TEAMS_CONFIG_KEY, municipalityId, (current) => {
    const sectors = Array.isArray(current?.sectors) ? current.sectors : [];
    sector = sectors.find((item) => item.id === assignedId && item.active !== false)
      || sectors.find((item) => item.active !== false && (item.id === id || comparable(item.name) === comparable(kind.sector)));
    if (sector) return undefined;
    if (sectors.some((item) => item.id === id)) throw httpError(409, `Ative o setor ${kind.sector} para continuar.`);
    sector = { id, name: kind.sector, active: true };
    return { ...current, users: current?.users || [], sectors: [...sectors, sector] };
  });
  return sector;
}

export async function saveAccreditedMembership(client, { user, accreditationId, sector }) {
  let group;
  await updateConfigValueInTransaction(client, PERMISSION_GROUPS_CONFIG_KEY, user.municipality_id, (current) => {
    const groups = Array.isArray(current) ? current : [];
    const existing = groups.find((item) => item.id === GROUP_ID || comparable(item.name) === comparable(GROUP_NAME));
    if (existing?.active === false) throw httpError(409, "Ative o grupo Credenciado para continuar.");
    group = { ...(existing || { id: GROUP_ID, name: GROUP_NAME, active: true }), allowedMenuItems: [], allowedConfigItems: [],
      [WORKSPACE_ACTION_FIELD]: [], [ATTENDANCE_PERMISSION_FIELD]: [] };
    return existing ? groups.map((item) => item === existing ? group : item) : [...groups, group];
  });
  await saveTeamUser(client, user, { sectorId: sector.id, sectorIds: [sector.id], permissionGroupId: group.id, accreditationId, matricula: "", cargo: "" });
}
