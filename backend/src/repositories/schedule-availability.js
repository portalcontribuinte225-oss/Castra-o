import { SCHEDULE_RULES_KEY, scheduleDate, displayScheduleDate } from "../../../shared/schedule-contract.js";
import { AdoptionVisitStatus } from "../../../shared/adoption-contract.js";

// Uses the established pg transaction, with an explicit municipality in every query.
export async function loadScheduleAvailability(database, { municipalityId, from, to, excludeId = null, excludeVisitId = null }) {
  const dates = [];
  for (let instant = Date.parse(`${from}T00:00:00Z`); instant <= Date.parse(`${to}T00:00:00Z`); instant += 86400000) {
    dates.push(new Date(instant).toISOString().slice(0, 10));
  }
  const calendar = await loadScheduleCalendar(database, municipalityId);
  return { ...calendar, requests: await loadScheduleReservations(database, { municipalityId, dates, excludeId, excludeVisitId }) };
}

export async function loadScheduleCalendar(database, municipalityId) {
  const { rows: days } = await database.query("SELECT * FROM schedule_days WHERE municipality_id = $1", [municipalityId]);
  const { rows: configuration } = await database.query("SELECT value FROM config WHERE key = $1 AND municipality_id = $2", [SCHEDULE_RULES_KEY, municipalityId]);
  return { days, rules: Array.isArray(configuration[0]?.value) ? configuration[0].value : [] };
}

export async function loadScheduleReservations(database, { municipalityId, dates, excludeId = null, excludeVisitId = null }) {
  const keys = [...new Set(dates.map(scheduleDate).filter(Boolean).flatMap((date) => [date, displayScheduleDate(date)]))];
  if (!keys.length) return [];
  const { rows: requests } = await database.query(
    `SELECT id, status, schedule_date, animals, workflow_data,
       NULL::text AS visit_occurrence_key, NULL::text AS visit_time FROM requests
     WHERE municipality_id = $1 AND (schedule_date = ANY($2::text[]) OR COALESCE(workflow_data->'procedureScheduleDates', '[]'::jsonb) ?| $2::text[])
       AND ($3::uuid IS NULL OR id <> $3::uuid)
     UNION ALL
     SELECT id, status, visit_date::text, NULL::jsonb, NULL::jsonb, occurrence_key, visit_time FROM adoption_visits
     WHERE municipality_id=$1 AND visit_date=ANY($4::date[]) AND status<>$5
       AND ($6::uuid IS NULL OR id<>$6)`,
    [municipalityId, keys, excludeId, dates.map(scheduleDate).filter(Boolean), AdoptionVisitStatus.CANCELLED, excludeVisitId],
  );
  return requests;
}
