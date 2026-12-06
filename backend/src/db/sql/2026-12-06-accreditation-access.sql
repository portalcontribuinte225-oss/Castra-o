BEGIN;

LOCK TABLE document_counters IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE access_requests IN ACCESS EXCLUSIVE MODE;

ALTER TABLE access_requests
  ADD COLUMN IF NOT EXISTS protocol TEXT,
  ADD COLUMN IF NOT EXISTS assigned_sector_id TEXT;

ALTER TABLE users ADD COLUMN IF NOT EXISTS accreditation_activation_pending BOOLEAN NOT NULL DEFAULT FALSE;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM access_requests WHERE municipality_id IS NULL) THEN
    RAISE EXCEPTION 'Assign a municipality to every accreditation before applying this migration';
  END IF;
END;
$$;

WITH missing AS (
  SELECT id, municipality_id, EXTRACT(YEAR FROM COALESCE(created_at, now()) AT TIME ZONE 'America/Sao_Paulo')::integer AS year,
         row_number() OVER (
           PARTITION BY municipality_id, EXTRACT(YEAR FROM COALESCE(created_at, now()) AT TIME ZONE 'America/Sao_Paulo')
           ORDER BY created_at NULLS LAST, id
         )::integer AS position
  FROM access_requests
  WHERE nullif(btrim(protocol), '') IS NULL
), existing_protocols AS (
  SELECT municipality_id, protocol FROM requests
  UNION ALL
  SELECT municipality_id, protocol FROM access_requests
), issued AS (
  SELECT municipality_id, split_part(protocol, '/', 2)::integer AS year,
         max(split_part(protocol, '/', 1)::integer) AS highest
  FROM existing_protocols
  WHERE protocol ~ '^[0-9]{1,9}/[0-9]{4}$' AND municipality_id IS NOT NULL
  GROUP BY 1, 2
), ranges AS (
  SELECT municipality_id, year, count(*)::integer AS needed FROM missing GROUP BY 1, 2
), allocations AS (
  SELECT municipality_id, year, coalesce(ranges.needed, 0) AS needed, coalesce(issued.highest, 0) AS highest
  FROM ranges FULL JOIN issued USING (municipality_id, year)
), bumped AS (
  INSERT INTO document_counters (municipality_id, sequence, year, next_seq)
  SELECT a.municipality_id, 'protocol', a.year, greatest(a.highest + 1, coalesce(c.next_seq, 1)) + a.needed
  FROM allocations a LEFT JOIN document_counters c ON c.municipality_id = a.municipality_id AND c.sequence = 'protocol' AND c.year = a.year
  ON CONFLICT (municipality_id, sequence, year) DO UPDATE SET next_seq = excluded.next_seq
  RETURNING municipality_id, year, next_seq
), assigned AS (
  SELECT missing.id, bumped.next_seq - ranges.needed + missing.position - 1 AS number, missing.year
  FROM missing JOIN bumped USING (municipality_id, year) JOIN ranges USING (municipality_id, year)
)
UPDATE access_requests AS request
SET protocol = repeat('0', greatest(0, 6 - length(assigned.number::text))) || assigned.number || '/' || assigned.year
FROM assigned WHERE request.id = assigned.id;

ALTER TABLE access_requests ALTER COLUMN protocol SET NOT NULL, ALTER COLUMN municipality_id SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS access_requests_municipality_id_protocol_key ON access_requests (municipality_id, protocol);

-- Uniqueness failures expose conflicts for resolution without deleting submissions.
CREATE UNIQUE INDEX IF NOT EXISTS access_requests_pending_email_key
  ON access_requests (municipality_id, lower(btrim(email))) WHERE status = 'PENDENTE' AND btrim(email) <> '';
CREATE UNIQUE INDEX IF NOT EXISTS access_requests_pending_cpf_key
  ON access_requests (municipality_id, regexp_replace(responsible_cpf, '[^0-9]', '', 'g'))
  WHERE status = 'PENDENTE' AND regexp_replace(responsible_cpf, '[^0-9]', '', 'g') <> '';
CREATE UNIQUE INDEX IF NOT EXISTS access_requests_pending_cnpj_key
  ON access_requests (municipality_id, upper(regexp_replace(organization_cnpj, '[^A-Za-z0-9]', '', 'g')))
  WHERE status = 'PENDENTE' AND regexp_replace(organization_cnpj, '[^A-Za-z0-9]', '', 'g') <> '';
CREATE INDEX IF NOT EXISTS access_requests_municipality_created_idx
  ON access_requests (municipality_id, created_at DESC, id DESC);

ALTER TABLE auth_challenges DROP CONSTRAINT auth_challenges_purpose_check;
ALTER TABLE auth_challenges ADD CONSTRAINT auth_challenges_purpose_check
  CHECK (purpose IN ('password_reset', 'verify_email', 'verify_phone', 'accredited_first_access'));

ALTER TABLE access_requests DROP COLUMN IF EXISTS temporary_password;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM access_requests WHERE nullif(btrim(to_jsonb(access_requests)->>'intended_use'), '') IS NOT NULL) THEN
    ALTER TABLE access_requests DROP COLUMN IF EXISTS intended_use;
  END IF;
END;
$$;

COMMIT;
