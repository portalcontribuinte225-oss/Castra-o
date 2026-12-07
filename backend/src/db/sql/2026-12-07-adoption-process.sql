BEGIN;

ALTER TABLE adoptions
  ADD COLUMN IF NOT EXISTS age_months SMALLINT CHECK (age_months BETWEEN 0 AND 1200),
  ADD COLUMN IF NOT EXISTS selected_interest_id UUID,
  ADD COLUMN IF NOT EXISTS process_history JSONB NOT NULL DEFAULT '[]';

UPDATE adoptions SET status = 'disponivel' WHERE status = 'em_processo';

WITH parsed_age AS (
  SELECT id, regexp_match(trim(age), '^(\d{1,4})\s*(m[eê]s(es)?|anos?)$', 'i') AS parts
  FROM adoptions WHERE age_months IS NULL
), months AS (
  SELECT id, parts[1]::integer * CASE WHEN lower(parts[2]) LIKE 'ano%' THEN 12 ELSE 1 END AS value
  FROM parsed_age WHERE parts IS NOT NULL
)
UPDATE adoptions a SET age_months = months.value
FROM months WHERE a.id = months.id AND months.value BETWEEN 0 AND 1200;

COMMIT;
