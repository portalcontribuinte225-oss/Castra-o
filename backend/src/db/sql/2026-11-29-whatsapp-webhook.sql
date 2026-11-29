BEGIN;

CREATE TABLE IF NOT EXISTS whatsapp_events (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  payload BYTEA NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMPTZ,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  unassociated_changes JSONB NOT NULL DEFAULT '[]'::jsonb,
  error TEXT
);
CREATE INDEX IF NOT EXISTS whatsapp_events_pending_idx
  ON whatsapp_events (next_attempt_at, id) WHERE processed_at IS NULL;

CREATE TABLE IF NOT EXISTS whatsapp_conversations (
  municipality_id UUID NOT NULL REFERENCES municipalities(id) ON DELETE CASCADE,
  phone TEXT NOT NULL,
  profile_name TEXT,
  last_inbound_at TIMESTAMPTZ,
  attendance_status TEXT,
  PRIMARY KEY (municipality_id, phone)
);

CREATE TABLE IF NOT EXISTS whatsapp_messages (
  wamid TEXT PRIMARY KEY,
  municipality_id UUID NOT NULL REFERENCES municipalities(id) ON DELETE CASCADE,
  phone TEXT,
  direction TEXT NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  message_type TEXT,
  profile_name TEXT,
  occurred_at TIMESTAMPTZ,
  content JSONB,
  text_body TEXT,
  media_id TEXT,
  mime_type TEXT,
  filename TEXT,
  request_id UUID REFERENCES requests(id) ON DELETE SET NULL,
  status TEXT,
  status_at TIMESTAMPTZ,
  FOREIGN KEY (municipality_id, phone) REFERENCES whatsapp_conversations (municipality_id, phone) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS whatsapp_messages_conversation_idx
  ON whatsapp_messages (municipality_id, phone, occurred_at DESC);
CREATE INDEX IF NOT EXISTS whatsapp_messages_request_idx ON whatsapp_messages (request_id) WHERE request_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS whatsapp_message_statuses (
  wamid TEXT NOT NULL,
  status TEXT NOT NULL,
  municipality_id UUID NOT NULL REFERENCES municipalities(id) ON DELETE CASCADE,
  occurred_at TIMESTAMPTZ,
  content JSONB NOT NULL,
  PRIMARY KEY (wamid, status)
);

COMMIT;
