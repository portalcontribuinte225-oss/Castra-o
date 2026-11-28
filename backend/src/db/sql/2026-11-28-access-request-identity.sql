BEGIN;

ALTER TABLE access_requests
  ADD COLUMN IF NOT EXISTS responsible_cpf TEXT,
  ADD COLUMN IF NOT EXISTS organization_cnpj TEXT;

COMMIT;
