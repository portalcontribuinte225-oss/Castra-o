BEGIN;

ALTER TABLE whatsapp_attendances ADD COLUMN IF NOT EXISTS wait_cycle JSONB;
ALTER TABLE whatsapp_attendances ADD COLUMN IF NOT EXISTS next_wait_check TIMESTAMPTZ;
ALTER TABLE whatsapp_conversations ADD COLUMN IF NOT EXISTS notice_consent BOOLEAN;
ALTER TABLE whatsapp_conversations ADD COLUMN IF NOT EXISTS consent_at TIMESTAMPTZ;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'whatsapp_attendances'::regclass
    AND conname = 'whatsapp_attendances_status_check' AND pg_get_constraintdef(oid) NOT LIKE '%awaiting_citizen%') THEN
    ALTER TABLE whatsapp_attendances DROP CONSTRAINT whatsapp_attendances_status_check;
    ALTER TABLE whatsapp_attendances ADD CONSTRAINT whatsapp_attendances_status_check
      CHECK (status IN ('waiting', 'in_progress', 'awaiting_citizen', 'closed'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS whatsapp_wait_due_idx ON whatsapp_attendances(next_wait_check, municipality_id)
  WHERE next_wait_check IS NOT NULL;

-- One durable occurrence per event. A refusal to enter a closed queue has no attendance yet.
CREATE TABLE IF NOT EXISTS whatsapp_attendance_notices (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  municipality_id UUID NOT NULL REFERENCES municipalities(id) ON DELETE CASCADE,
  phone TEXT NOT NULL,
  attendance_id UUID REFERENCES whatsapp_attendances(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  occurrence TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  claimed_at TIMESTAMPTZ,
  FOREIGN KEY (municipality_id, phone) REFERENCES whatsapp_conversations(municipality_id, phone) ON DELETE CASCADE,
  UNIQUE (municipality_id, phone, kind, occurrence)
);
CREATE INDEX IF NOT EXISTS whatsapp_attendance_notice_pending_idx ON whatsapp_attendance_notices(id) WHERE claimed_at IS NULL;
CREATE INDEX IF NOT EXISTS whatsapp_attendance_notice_contact_idx ON whatsapp_attendance_notices(municipality_id, phone, kind, created_at DESC);

COMMIT;
