-- The START also confirms the handoff to the team and tells the contacts of an inactive municipality that the service is
-- unavailable. The constraint is replaced only while it lacks the new kinds, so the boot does not lock the table every time.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'whatsapp_start_replies'::regclass AND conname = 'whatsapp_start_replies_kind_check'
       AND pg_get_constraintdef(oid) LIKE '%service_unavailable%'
  ) THEN
    ALTER TABLE whatsapp_start_replies DROP CONSTRAINT IF EXISTS whatsapp_start_replies_kind_check;
    ALTER TABLE whatsapp_start_replies ADD CONSTRAINT whatsapp_start_replies_kind_check CHECK (kind IN (
      'menu', 'request_procedures', 'track_request', 'consult_microchip', 'see_adoptions',
      'attendant_confirmation', 'service_unavailable'
    ));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS whatsapp_start_replies_unavailable_idx ON whatsapp_start_replies (municipality_id, phone, created_at DESC)
  WHERE kind = 'service_unavailable';
