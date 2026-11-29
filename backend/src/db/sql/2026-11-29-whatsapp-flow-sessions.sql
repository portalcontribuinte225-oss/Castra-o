-- The sessions of the WhatsApp Flow of the procedure request: one per Flow sent, found by the hash of its token.
BEGIN;
CREATE TABLE IF NOT EXISTS whatsapp_flow_sessions (
  token_hash TEXT PRIMARY KEY,
  municipality_id UUID NOT NULL REFERENCES municipalities(id) ON DELETE CASCADE,
  phone TEXT NOT NULL,
  progress JSONB NOT NULL DEFAULT '{}'::jsonb,
  screen TEXT,
  request_id UUID REFERENCES requests(id) ON DELETE SET NULL,
  protocol TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS whatsapp_flow_sessions_expiry_idx ON whatsapp_flow_sessions (expires_at);
COMMIT;
