import { pool } from "../db/index.js";
import { isGlobalUser, pickMunicipalityId } from "../tenant.js";
import { isUuid } from "../repositories/request-tracking.js";
import { readDashboardAdoption } from "../repositories/dashboard-adoption.js";
import { scheduleDate, scheduleLocalDate } from "../../../shared/schedule-contract.js";
import { httpError } from "./http-error.js";

export function dashboardAdoption(req) {
  const municipalityId = pickMunicipalityId(req);
  if (municipalityId ? !isUuid(municipalityId) : !isGlobalUser(req.user)) {
    throw httpError(400, "Selecione um município válido.");
  }
  const { from: rawFrom, to: rawTo, reservationsThrough: rawThrough } = req.query;
  const from = typeof rawFrom === "string" && scheduleDate(rawFrom);
  const to = typeof rawTo === "string" && scheduleDate(rawTo);
  const reservationsThrough = typeof rawThrough === "string" && scheduleDate(rawThrough);
  const today = scheduleLocalDate();
  if (!from || !to || !reservationsThrough || to < from || reservationsThrough < (from < today ? from : today)) {
    throw httpError(400, "Informe um período válido para o Dashboard.");
  }
  return readDashboardAdoption(pool, { municipalityId, from, to, reservationsThrough, today });
}
