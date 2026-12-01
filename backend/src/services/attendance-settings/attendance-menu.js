import { randomUUID } from "node:crypto";
import { pool } from "../../db/index.js";
import { readConfigValue, updateConfigValue } from "../../repositories/config-values.js";
import { AUDIT_ACTIONS } from "../audit.js";
import { TEAMS_CONFIG_KEY } from "../config-permission.js";
import { httpError } from "../http-error.js";
import {
  ATTENDANCE_SETTINGS_CONFIG_KEY, readAttendanceMenu, validateAttendanceMenu,
} from "../../../../shared/attendance-settings-contract.js";

const isObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const isBlankId = (id) => id === undefined || id === null || id === "";

// The START menu of a municipality: the saved one, or the default menu while nobody changed it.
export async function loadAttendanceMenu(municipalityId, database = pool) {
  return readAttendanceMenu(await readConfigValue(ATTENDANCE_SETTINGS_CONFIG_KEY, municipalityId, database));
}

// Saving the menu: a new option gets its id here, and a sector must be an active one of the municipality. The other settings of the
// row stay as they are.
export async function saveAttendanceMenu(municipalityId, value, { activeSectorIds, audit = null, database = pool }) {
  const options = Array.isArray(value)
    ? value.map((option) => (isObject(option) && isBlankId(option.id) ? { ...option, id: randomUUID() } : option))
    : value;
  const result = validateAttendanceMenu(options, { activeSectorIds });
  if (result.error) throw httpError(400, result.error);
  const stored = await updateConfigValue(
    ATTENDANCE_SETTINGS_CONFIG_KEY, municipalityId, (current) => ({ ...(isObject(current) ? current : {}), menu: result.menu }),
    {
      database,
      audit: audit && { ...audit, action: AUDIT_ACTIONS.CONFIG_UPDATE, entityType: "config", entityId: ATTENDANCE_SETTINGS_CONFIG_KEY, changes: { menu: result.menu } },
    },
  );
  return readAttendanceMenu(stored);
}

// Where a chosen option opens its attendance: its sector while that sector is active in the municipality, otherwise the triage
// queue (null).
export async function menuOptionDestination(database, municipalityId, option) {
  if (!option?.sectorId) return null;
  const teams = await readConfigValue(TEAMS_CONFIG_KEY, municipalityId, database);
  const sectors = Array.isArray(teams?.sectors) ? teams.sectors : [];
  return sectors.some((sector) => sector?.id === option.sectorId && sector.active !== false) ? option.sectorId : null;
}
