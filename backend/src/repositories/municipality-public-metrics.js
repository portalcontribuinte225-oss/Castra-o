import { pool } from "../db/index.js";
import { AdoptionStatus } from "../../../shared/adoption-contract.js";
import { RequestStatus } from "../../../shared/request-contract.js";
import { ProcedureStatus, resolveRequestProcedures } from "../../../shared/request-procedure-contract.js";

export async function loadMunicipalityPublicMetrics(municipalityId, database = pool) {
  const hasCompletedProcedure = JSON.stringify([{ procedures: [{ status: ProcedureStatus.DONE }] }]);
  const [adoptions, requests] = await Promise.all([
    database.query(
      "SELECT COUNT(*) AS total FROM adoptions WHERE municipality_id = $1 AND status = $2",
      [municipalityId, AdoptionStatus.ADOPTED],
    ),
    database.query(
      `SELECT request_type, status, animals FROM requests
       WHERE municipality_id = $1 AND (status = $2 OR animals @> $3::jsonb)`,
      [municipalityId, RequestStatus.COMPLETED, hasCompletedProcedure],
    ),
  ]);

  let completedProcedureCount = 0;
  for (const request of requests.rows) {
    for (const animal of resolveRequestProcedures(request)) {
      completedProcedureCount += animal.procedures.filter((procedure) => procedure.status === ProcedureStatus.DONE).length;
    }
  }

  return { adoptedCount: Number(adoptions.rows[0].total), completedProcedureCount };
}
