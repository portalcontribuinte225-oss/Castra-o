-- Complaints left the system: the requests of that kind are removed with what depends on them, and the column that kept a request
-- confidential goes with them.
BEGIN;

DELETE FROM requests WHERE request_type = 'DENUNCIA';
ALTER TABLE requests DROP COLUMN IF EXISTS is_confidential;

COMMIT;
