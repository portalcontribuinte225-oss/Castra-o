import { pool } from "../db/index.js";
import { ADOPTION_SETTINGS_KEY, AdoptionStatus } from "../../../shared/adoption-contract.js";

// The interests are used only to compute the public count.
const PUBLIC_COLUMNS = `a.id, a.animal_name, a.species, a.sex, a.age, a.age_months, a.description, a.health, a.photo_url, a.photos,
  a.main_photo_index, a.status, a.municipality_id, a.adopted_at, a.created_at, a.interests`;
const PUBLIC_PROFILE_COLUMNS = `
  COALESCE(NULLIF(BTRIM(an.breed), ''), an.metadata->'registration'->>'breedDescription') AS public_breed,
  an.metadata->'registration'->>'breedType' AS public_breed_type,
  an.metadata->'registration'->>'vaccinated' AS public_vaccinated,
  an.metadata->'registration'->>'dewormed' AS public_dewormed`;
const PUBLIC_PROFILE_JOIN = `LEFT JOIN animals an ON an.id = a.animal_id AND EXISTS (
  SELECT 1 FROM animal_records ar WHERE ar.animal_id = an.id AND ar.municipality_id = a.municipality_id
)`;

// An animal for adoption of an active municipality, by id; null when there is none.
export async function loadPublicAdoption(id, database = pool) {
  const { rows } = await database.query(
    `SELECT ${PUBLIC_COLUMNS}, ${PUBLIC_PROFILE_COLUMNS}
       FROM adoptions a
       JOIN municipalities m ON m.id = a.municipality_id AND m.active = TRUE
       LEFT JOIN config c ON c.municipality_id = a.municipality_id AND c.key = $2
       ${PUBLIC_PROFILE_JOIN}
      WHERE a.id = $1 AND (a.status IS DISTINCT FROM $3 OR c.value->'showInProgress' IS DISTINCT FROM 'false'::jsonb)`,
    [id, ADOPTION_SETTINGS_KEY, AdoptionStatus.IN_PROGRESS],
  );
  return rows[0] || null;
}

export async function pagePublicAdoptions({ municipalityId, species, sex, age, page, pageSize }, database = pool) {
  const { rows: [result] } = await database.query(`
    WITH filtered AS (
      SELECT a.id, a.created_at
      FROM adoptions a
      JOIN municipalities m ON m.id = a.municipality_id AND m.active
      LEFT JOIN config c ON c.municipality_id = m.id AND c.key = $2
      WHERE a.municipality_id = $1
        AND (coalesce(nullif(a.status, ''), $3) = $3 OR
          (a.status = $4 AND c.value->'showInProgress' IS DISTINCT FROM 'false'::jsonb))
        AND ($5 = '' OR lower(trim(a.species)) = $5)
        AND ($6 = '' OR translate(lower(trim(a.sex)), 'êé', 'ee') = $6)
        AND ($7 = '' OR CASE WHEN a.age_months IS NULL THEN 'unknown' WHEN a.age_months <= 12 THEN 'young'
          WHEN a.age_months <= 84 THEN 'adult' ELSE 'senior' END = $7)
    ), page_ids AS (
      SELECT id FROM filtered ORDER BY created_at ASC NULLS LAST, id DESC LIMIT $8 OFFSET $9
    ), items AS (
      SELECT ${PUBLIC_COLUMNS}, ${PUBLIC_PROFILE_COLUMNS}
      FROM adoptions a JOIN page_ids p ON p.id = a.id
      ${PUBLIC_PROFILE_JOIN}
    )
    SELECT (SELECT count(*)::int FROM filtered) AS total,
      coalesce((SELECT jsonb_agg(items ORDER BY created_at ASC NULLS LAST, id DESC) FROM items), '[]') AS items`,
  [municipalityId, ADOPTION_SETTINGS_KEY, AdoptionStatus.AVAILABLE, AdoptionStatus.IN_PROGRESS, species, sex, age, pageSize, (page - 1) * pageSize]);
  return { ...result, page, pageSize };
}
