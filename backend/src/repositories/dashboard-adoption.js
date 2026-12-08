import { ACTIVE_ADOPTION_VISITS, AdoptionStatus, AdoptionVisitStatus } from "../../../shared/adoption-contract.js";

export async function readDashboardAdoption(database, { municipalityId, from, to, reservationsFrom, reservationsThrough, today }) {
  // One statement keeps the counts and the slots on the same snapshot during a visit change.
  const { rows } = await database.query(`
    WITH stock AS (
      SELECT COUNT(*) FILTER (WHERE status = $6)::int AS available,
        COUNT(*) FILTER (WHERE status = $7)::int AS "inProgress",
        COALESCE(SUM(CASE WHEN jsonb_typeof(interests) = 'array'
          THEN jsonb_array_length(interests) ELSE 0 END), 0)::int AS interests,
        (SELECT COUNT(*)::int FROM adoption_visits
          WHERE ($1::uuid IS NULL OR municipality_id = $1)
            AND visit_date >= $5::date AND visit_at >= NOW() AND status = ANY($9::text[])
            AND ($2::date IS NULL OR visit_date >= $2::date)
            AND ($3::date IS NULL OR visit_date <= $3::date)) AS "upcomingVisits"
      FROM adoptions
      WHERE ($1::uuid IS NULL OR municipality_id = $1) AND status IN ($6, $7)
    ), adoption_counts AS (
      SELECT adopted_day::text AS date, COUNT(*)::int AS count,
        COALESCE(SUM(adopted_day - created_day) FILTER (WHERE created_day <= adopted_day), 0)::int AS "waitingDays",
        COUNT(*) FILTER (WHERE created_day <= adopted_day)::int AS "timedCount"
      FROM (
        SELECT (adopted_at AT TIME ZONE 'America/Sao_Paulo')::date AS adopted_day,
          (created_at AT TIME ZONE 'America/Sao_Paulo')::date AS created_day
        FROM adoptions
        WHERE ($1::uuid IS NULL OR municipality_id = $1) AND status = $8
          AND ($2::date IS NULL OR adopted_at >= ($2::date::timestamp AT TIME ZONE 'America/Sao_Paulo'))
          AND adopted_at < ((LEAST($3::date, $5::date) + 1)::timestamp AT TIME ZONE 'America/Sao_Paulo')
      ) dated
      GROUP BY adopted_day
    ), visit_counts AS (
      SELECT status, COUNT(*)::int AS count FROM adoption_visits
      WHERE ($1::uuid IS NULL OR municipality_id = $1)
        AND ($2::date IS NULL OR visit_date >= $2::date)
        AND ($3::date IS NULL OR visit_date <= $3::date) AND status <> $10
      GROUP BY status
    ), reservation_counts AS (
      SELECT municipality_id AS "municipalityId", visit_date::text AS date,
        occurrence_key AS "occurrenceKey", visit_time AS time, COUNT(*)::int AS count
      FROM adoption_visits
      WHERE ($1::uuid IS NULL OR municipality_id = $1)
        AND visit_date <= $4::date
        AND ($11::date IS NULL OR visit_date >= $11::date)
        AND ($2::date IS NULL OR visit_date >= $2::date)
        AND ($3::date IS NULL OR visit_date <= $3::date) AND status <> $10
      GROUP BY municipality_id, visit_date, occurrence_key, visit_time
    )
    SELECT stock.*, COALESCE((SELECT jsonb_agg(day ORDER BY day.date) FROM adoption_counts day), '[]') AS adoptions,
      COALESCE((SELECT jsonb_agg(visit) FROM visit_counts visit), '[]') AS visits,
      COALESCE((SELECT jsonb_agg(reservation) FROM reservation_counts reservation), '[]') AS reservations
    FROM stock
  `, [municipalityId, from, to, reservationsThrough, today, AdoptionStatus.AVAILABLE,
    AdoptionStatus.IN_PROGRESS, AdoptionStatus.ADOPTED, ACTIVE_ADOPTION_VISITS, AdoptionVisitStatus.CANCELLED, reservationsFrom]);
  return rows[0];
}
