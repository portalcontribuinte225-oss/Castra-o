import { pool } from "../db/index.js";

const base = `SELECT r.*, reviewer.name AS reviewer_name, account.name AS created_user_name, account.email AS created_user_email
  FROM access_requests r
  LEFT JOIN users reviewer ON reviewer.id = r.reviewed_by
  LEFT JOIN users account ON account.id = r.created_user_id AND account.municipality_id = r.municipality_id`;

export async function findAccessRequest(id, municipalityId) {
  const { rows } = await pool.query(`${base} WHERE r.id = $1 AND ($2::uuid IS NULL OR r.municipality_id = $2)`, [id, municipalityId]);
  return rows[0];
}

export async function listAccessRequests(municipalityId) {
  const { rows } = await pool.query(`${base} WHERE ($1::uuid IS NULL OR r.municipality_id = $1) ORDER BY r.created_at DESC, r.id DESC`, [municipalityId]);
  return rows;
}

export async function pageAccessRequests({ municipalityId, query, status, type, sector, page, pageSize }) {
  const search = query.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/^#/, "");
  const document = /^[\p{L}\d.\-/\s]+$/u.test(search) && /\d/.test(search) ? search.replace(/[^a-z0-9]/g, "") : "";
  const { rows: [result] } = await pool.query(`WITH matches AS (
    SELECT *, cardinality($4::text[]) = 0 OR status = ANY($4) AS match_status,
      cardinality($5::text[]) = 0 OR requester_type = ANY($5) AS match_type,
      cardinality($6::text[]) = 0 OR coalesce(assigned_sector, '') = ANY($6) AS match_sector
    FROM access_requests
    WHERE ($1::uuid IS NULL OR municipality_id = $1)
      AND ($2 = '' OR strpos(translate(lower(concat_ws(' ', protocol, responsible_name, organization_name, email)),
        'áàâãäéêëíïóôõöúüçñ', 'aaaaaeeeiioooouucn'), $2) > 0 OR ($3 <> '' AND (
          strpos(regexp_replace(coalesce(responsible_cpf, ''), '[^0-9]', '', 'g'), $3) > 0 OR
          strpos(regexp_replace(lower(coalesce(organization_cnpj, '')), '[^a-z0-9]', '', 'g'), $3) > 0)))
  ), filtered AS (
    SELECT id, created_at FROM matches WHERE match_status AND match_type AND match_sector
  ), bounds AS (
    SELECT count(*)::int AS total, least($7::int, greatest(1, ceil(count(*)::numeric / $8)::int)) AS page FROM filtered
  ), page_ids AS (
    SELECT id FROM filtered ORDER BY created_at DESC, id DESC
    LIMIT $8 OFFSET (SELECT (page - 1) * $8 FROM bounds)
  ), counts AS (
    SELECT 'status' AS dimension, status AS value, count(*)::int AS count FROM matches WHERE match_type AND match_sector GROUP BY status
    UNION ALL
    SELECT 'type', requester_type, count(*)::int FROM matches WHERE match_status AND match_sector GROUP BY requester_type
    UNION ALL
    SELECT 'sector', assigned_sector, count(*) FILTER (WHERE match_status AND match_type)::int
    FROM matches WHERE assigned_sector IS NOT NULL AND assigned_sector <> '' GROUP BY assigned_sector
  ), items AS (${base} JOIN page_ids ON page_ids.id = r.id)
  SELECT bounds.*, coalesce((SELECT jsonb_agg(items ORDER BY items.created_at DESC, items.id DESC) FROM items), '[]') AS items,
    coalesce((SELECT jsonb_agg(counts) FROM counts), '[]') AS counts FROM bounds`,
  [municipalityId, search, document || "", status, type, sector, page, pageSize]);
  return { ...result, pageSize };
}
