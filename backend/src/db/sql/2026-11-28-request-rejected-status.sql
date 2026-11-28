BEGIN;

ALTER TABLE requests
  DROP CONSTRAINT IF EXISTS requests_status_check,
  ADD CONSTRAINT requests_status_check
    CHECK (status IN ('NOVA', 'AGENDADA', 'REALIZADA', 'CANCELADA', 'INDEFERIDA'));

COMMIT;
