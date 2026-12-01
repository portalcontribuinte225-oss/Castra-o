-- The tags of an attendance: the name of the START option that opened it, plus the ones the team adds or removes.
-- The START menu now comes from the settings of each municipality. The three portal answers that left it ("Acompanhar
-- solicitação", "Consultar microchip", "Animais para adoção") lose their kind, and their past replies go with it. The constraint
-- is replaced only while it still has the old kinds, so the boot does not lock the table every time.
BEGIN;

ALTER TABLE whatsapp_attendances ADD COLUMN IF NOT EXISTS tags TEXT[] NOT NULL DEFAULT '{}';

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'whatsapp_start_replies'::regclass AND conname = 'whatsapp_start_replies_kind_check'
       AND pg_get_constraintdef(oid) LIKE '%see_adoptions%'
  ) THEN
    DELETE FROM whatsapp_start_replies WHERE kind IN ('track_request', 'consult_microchip', 'see_adoptions');
    ALTER TABLE whatsapp_start_replies DROP CONSTRAINT whatsapp_start_replies_kind_check;
    ALTER TABLE whatsapp_start_replies ADD CONSTRAINT whatsapp_start_replies_kind_check CHECK (kind IN (
      'menu', 'request_procedures', 'attendant_confirmation', 'service_unavailable'
    ));
  END IF;
END $$;

COMMIT;
