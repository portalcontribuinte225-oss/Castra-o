BEGIN;

SELECT pg_advisory_xact_lock(hashtext('animal-clinical-records-2026-12-03'));

ALTER TABLE users ADD COLUMN IF NOT EXISTS professional_registry TEXT;
ALTER TABLE animal_tutors ADD COLUMN IF NOT EXISTS municipality_id UUID REFERENCES municipalities(id);

UPDATE animal_tutors AS t
SET municipality_id = u.municipality_id
FROM users AS u
WHERE t.municipality_id IS NULL AND t.user_id = u.id AND u.municipality_id IS NOT NULL;

WITH proven AS (
  SELECT t.id, array_agg(DISTINCT r.municipality_id) AS municipalities
  FROM animal_tutors t
  JOIN animal_records r ON r.animal_id = t.animal_id AND (
    r.data->>'tutorRelationshipId' = t.id::text
    OR (r.record_type = 'ADOCAO' AND r.occurred_at = t.started_at
      AND nullif(t.cpf, '') IS NOT NULL AND r.data->'tutor'->>'cpf' = t.cpf)
  )
  WHERE t.municipality_id IS NULL AND t.user_id IS NULL AND r.municipality_id IS NOT NULL
  GROUP BY t.id
)
UPDATE animal_tutors t SET municipality_id = p.municipalities[1]
FROM proven p WHERE t.id = p.id AND cardinality(p.municipalities) = 1;

CREATE INDEX IF NOT EXISTS animal_tutors_municipality_active_idx
  ON animal_tutors (municipality_id, animal_id, started_at DESC) WHERE active;
CREATE INDEX IF NOT EXISTS animal_records_history_cursor_idx
  ON animal_records (municipality_id, animal_id, occurred_at DESC, id DESC);

-- Recover existing links only from records identifying the adoption and its municipality.
WITH candidates AS (
  SELECT d.id AS adoption_id, array_agg(DISTINCT a.id) AS animal_ids
  FROM adoptions d
  JOIN animal_records r ON r.municipality_id = d.municipality_id
    AND r.record_type IN ('ADOCAO', 'CADASTRO_ADOCAO') AND r.data->>'adoption_id' = d.id::text
  JOIN animals a ON a.id = r.animal_id
  WHERE d.animal_id IS NULL
  GROUP BY d.id
)
UPDATE adoptions d SET animal_id = c.animal_ids[1]
FROM candidates c WHERE d.id = c.adoption_id AND cardinality(c.animal_ids) = 1;

-- A standalone unchipped adoption has its own stable source identity.
-- Use the adoption ID only for a new identity and record the provenance in the same transaction.
INSERT INTO animals (id, name, species, sex, size, metadata)
SELECT d.id, d.animal_name, d.species, d.sex, d.size,
  jsonb_build_object('source', 'adoption', 'adoption_id', d.id,
    'registration', jsonb_build_object('age', COALESCE(d.age, '')))
FROM adoptions d
WHERE d.animal_id IS NULL AND d.municipality_id IS NOT NULL
  AND nullif(trim(d.animal_microchip), '') IS NULL
  AND d.status IN ('disponivel', 'em_processo')
  AND NOT EXISTS (SELECT 1 FROM animal_records r
    WHERE r.record_type IN ('ADOCAO', 'CADASTRO_ADOCAO') AND r.data->>'adoption_id' = d.id::text)
ON CONFLICT (id) DO NOTHING;

UPDATE adoptions d SET animal_id = a.id
FROM animals a WHERE d.animal_id IS NULL AND a.id = d.id
  AND a.metadata->>'source' = 'adoption' AND a.metadata->>'adoption_id' = d.id::text;

INSERT INTO animal_records (animal_id, municipality_id, record_type, title, data, occurred_at, created_by)
SELECT d.animal_id, d.municipality_id, 'CADASTRO_ADOCAO', 'Cadastro para adoção',
  jsonb_build_object('adoption_id', d.id), d.created_at, d.created_by
FROM adoptions d JOIN animals a ON a.id=d.animal_id
WHERE d.municipality_id IS NOT NULL
  AND ((a.id=d.id AND a.metadata->>'adoption_id'=d.id::text)
    OR EXISTS (SELECT 1 FROM animal_records scope WHERE scope.animal_id=a.id AND scope.municipality_id=d.municipality_id))
  AND NOT EXISTS (SELECT 1 FROM animal_records r WHERE r.animal_id = d.animal_id
    AND r.municipality_id = d.municipality_id AND r.record_type IN ('CADASTRO_ADOCAO', 'ADOCAO')
    AND r.data->>'adoption_id' = d.id::text);

-- Only use explicit animal records at the same municipality and slot.
WITH candidates AS (
  SELECT r.id AS request_id, r.municipality_id, x.ord,
    array_agg(DISTINCT e.animal_id) AS animal_ids
  FROM requests r
  CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(r.animals)='array' THEN r.animals ELSE '[]'::jsonb END) WITH ORDINALITY x(item,ord)
  JOIN animal_records e ON e.request_id=r.id AND e.municipality_id=r.municipality_id
    AND (e.data->>'sourceAnimalIndex' = (x.ord - 1)::text OR (x.ord = 1 AND e.animal_id = r.animal_id))
  WHERE jsonb_typeof(x.item) = 'object' AND COALESCE(x.item->>'id','') = ''
  GROUP BY r.id,r.municipality_id,x.ord
), proven AS (
  SELECT request_id,municipality_id,ord,animal_ids[1] AS animal_id
  FROM candidates WHERE cardinality(animal_ids) = 1
), reconciled AS (
  SELECT r.id,r.municipality_id,jsonb_agg(
    CASE WHEN p.animal_id IS NULL THEN x.item ELSE jsonb_set(x.item,'{id}',to_jsonb(p.animal_id)) END ORDER BY x.ord) AS animals
  FROM requests r
  CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(r.animals)='array' THEN r.animals ELSE '[]'::jsonb END) WITH ORDINALITY x(item,ord)
  LEFT JOIN proven p ON p.request_id=r.id AND p.municipality_id=r.municipality_id AND p.ord=x.ord
  WHERE EXISTS (SELECT 1 FROM proven y WHERE y.request_id=r.id AND y.municipality_id=r.municipality_id)
  GROUP BY r.id,r.municipality_id
)
UPDATE requests r SET animals=c.animals FROM reconciled c WHERE r.id=c.id AND r.municipality_id=c.municipality_id;

COMMIT;
