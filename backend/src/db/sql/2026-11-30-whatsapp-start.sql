BEGIN;

-- Only the START creates Flow sessions: the creator column of the earlier test sessions goes away.
ALTER TABLE whatsapp_flow_sessions DROP COLUMN IF EXISTS created_by;
CREATE INDEX IF NOT EXISTS whatsapp_flow_sessions_contact_idx
  ON whatsapp_flow_sessions (municipality_id, phone, expires_at) WHERE request_id IS NULL;

CREATE TABLE IF NOT EXISTS whatsapp_start_replies (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  municipality_id UUID NOT NULL,
  phone TEXT NOT NULL,
  phone_number_id TEXT NOT NULL,
  source_message_id UUID NOT NULL REFERENCES whatsapp_messages(id) ON DELETE CASCADE,
  outbound_message_id UUID REFERENCES whatsapp_messages(id) ON DELETE SET NULL,
  kind TEXT NOT NULL CHECK (kind IN ('menu', 'request_procedures', 'track_request', 'consult_microchip', 'see_adoptions')),
  state TEXT NOT NULL CHECK (state IN ('pending', 'sending', 'sent', 'failed', 'skipped', 'uncertain')),
  consumed_at TIMESTAMPTZ,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (municipality_id, phone) REFERENCES whatsapp_conversations (municipality_id, phone) ON DELETE CASCADE,
  UNIQUE (municipality_id, source_message_id)
);

CREATE INDEX IF NOT EXISTS whatsapp_start_replies_pending_idx ON whatsapp_start_replies (state, id)
  WHERE state IN ('pending', 'sending');
CREATE INDEX IF NOT EXISTS whatsapp_start_replies_menu_idx ON whatsapp_start_replies (municipality_id, phone, id DESC)
  WHERE kind = 'menu' AND consumed_at IS NULL;

COMMIT;
