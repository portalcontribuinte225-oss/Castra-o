import { pool } from "../db/index.js";
import { isGlobalUser, pickMunicipalityId } from "../tenant.js";
import { isUuid } from "../repositories/request-tracking.js";
import { readDashboardAdoption } from "../repositories/dashboard-adoption.js";
import { scheduleDate, scheduleLocalDate } from "../../../shared/schedule-contract.js";
import { httpError } from "./http-error.js";

function dashboardDate(value) {
  if (value === undefined) return null;
  if (typeof value !== "string" || !value || scheduleDate(value) !== value) {
    throw httpError(400, "Informe um período válido para o Dashboard.");
  }
  return value;
}

export function dashboardAdoption(req) {
  const municipalityId = pickMunicipalityId(req);
  if (municipalityId ? !isUuid(municipalityId) : !isGlobalUser(req.user)) {
    throw httpError(400, "Selecione um município válido.");
  }
  const { query } = req;
  const from = dashboardDate(query.from);
  const to = dashboardDate(query.to);
  const reservationsFrom = dashboardDate(query.reservationsFrom);
  const reservationsThrough = dashboardDate(query.reservationsThrough);
  if ((from && to && to < from) || (reservationsFrom && (!reservationsThrough || reservationsThrough < reservationsFrom))) {
    throw httpError(400, "Informe um período válido para o Dashboard.");
  }
  return readDashboardAdoption(pool, { municipalityId, from, to, reservationsFrom, reservationsThrough, today: scheduleLocalDate() });
}
