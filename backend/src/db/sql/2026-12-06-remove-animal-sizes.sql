BEGIN;

SELECT pg_advisory_xact_lock(hashtext('animal-clinical-records-2026-12-03'));

DO $$
BEGIN
  IF to_regclass('animal_records_history_cursor_idx') IS NULL
     OR to_regclass('animal_tutors_municipality_active_idx') IS NULL THEN
    RAISE EXCEPTION 'Apply the animal clinical records backfill before removing size columns';
  END IF;
END;
$$;

UPDATE requests AS request
SET animals = (
  SELECT jsonb_agg(CASE WHEN jsonb_typeof(item) = 'object' THEN item - 'size' ELSE item END ORDER BY position)
  FROM jsonb_array_elements(request.animals) WITH ORDINALITY AS animal(item, position)
)
WHERE EXISTS (
  SELECT 1
  FROM jsonb_array_elements(CASE WHEN jsonb_typeof(request.animals) = 'array' THEN request.animals ELSE '[]'::jsonb END) AS animal(item)
  WHERE jsonb_typeof(item) = 'object' AND item ? 'size'
);

UPDATE animals
SET metadata = metadata #- '{registration,size}'
WHERE jsonb_typeof(metadata->'registration') = 'object' AND metadata->'registration' ? 'size';

UPDATE config AS catalog
SET value = (
  SELECT jsonb_agg(CASE WHEN jsonb_typeof(item) = 'object' THEN item - 'anesthesia' ELSE item END ORDER BY position)
  FROM jsonb_array_elements(catalog.value) WITH ORDINALITY AS medication(item, position)
)
WHERE catalog.key = 'castragestao:medications' AND EXISTS (
  SELECT 1
  FROM jsonb_array_elements(CASE WHEN jsonb_typeof(catalog.value) = 'array' THEN catalog.value ELSE '[]'::jsonb END) AS medication(item)
  WHERE jsonb_typeof(item) = 'object' AND item ? 'anesthesia'
);

DELETE FROM config WHERE key = 'castragestao:sizes';
ALTER TABLE adoptions DROP COLUMN IF EXISTS size;
ALTER TABLE requests DROP COLUMN IF EXISTS size;
ALTER TABLE animals DROP COLUMN IF EXISTS size;

COMMIT;
