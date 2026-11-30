BEGIN;

-- One attendance of the WhatsApp service desk. A contact (phone) may have many over time, but only one open. With no sector it
-- waits in the triage queue; the sector id is the one of `castragestao:teams`, so its name and color always come from there.
CREATE TABLE IF NOT EXISTS whatsapp_attendances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  municipality_id UUID NOT NULL REFERENCES municipalities(id) ON DELETE CASCADE,
  phone TEXT NOT NULL,
  protocol TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'in_progress', 'closed')),
  sector_id TEXT,
  assignee_id UUID REFERENCES users(id) ON DELETE SET NULL,
  unread_count INTEGER NOT NULL DEFAULT 0 CHECK (unread_count >= 0),
  last_message_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  closed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  FOREIGN KEY (municipality_id, phone) REFERENCES whatsapp_conversations (municipality_id, phone) ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS whatsapp_attendances_protocol_idx ON whatsapp_attendances (municipality_id, protocol);
CREATE UNIQUE INDEX IF NOT EXISTS whatsapp_attendances_open_idx ON whatsapp_attendances (municipality_id, phone) WHERE status <> 'closed';
CREATE INDEX IF NOT EXISTS whatsapp_attendances_recent_idx ON whatsapp_attendances (municipality_id, last_message_at DESC, id DESC);

-- The administrative history of an attendance. The reason of a transfer is internal: it never goes to the citizen.
CREATE TABLE IF NOT EXISTS whatsapp_attendance_events (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  attendance_id UUID NOT NULL REFERENCES whatsapp_attendances(id) ON DELETE CASCADE,
  municipality_id UUID NOT NULL REFERENCES municipalities(id) ON DELETE CASCADE,
  action TEXT NOT NULL CHECK (action IN ('opened', 'assigned', 'transferred', 'closed', 'reopened')),
  actor_id UUID REFERENCES users(id) ON DELETE SET NULL,
  from_sector_id TEXT,
  to_sector_id TEXT,
  from_assignee_id UUID REFERENCES users(id) ON DELETE SET NULL,
  to_assignee_id UUID REFERENCES users(id) ON DELETE SET NULL,
  reason TEXT CHECK (char_length(reason) <= 500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS whatsapp_attendance_events_attendance_idx ON whatsapp_attendance_events (attendance_id, created_at);

-- A message sent by the desk exists before Meta answers (pending) and may never get a Meta id (failed): it gets an id of its own,
-- and the Meta id stays unique while it exists.
ALTER TABLE whatsapp_messages ADD COLUMN IF NOT EXISTS id UUID NOT NULL DEFAULT gen_random_uuid();
CREATE UNIQUE INDEX IF NOT EXISTS whatsapp_messages_wamid_idx ON whatsapp_messages (wamid);
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY (i.indkey)
     WHERE i.indrelid = 'whatsapp_messages'::regclass AND i.indisprimary AND a.attname = 'wamid'
  ) THEN
    ALTER TABLE whatsapp_messages DROP CONSTRAINT whatsapp_messages_pkey;
    ALTER TABLE whatsapp_messages ADD CONSTRAINT whatsapp_messages_pkey PRIMARY KEY (id);
  END IF;
END $$;
ALTER TABLE whatsapp_messages ALTER COLUMN wamid DROP NOT NULL;

ALTER TABLE whatsapp_messages
  ADD COLUMN IF NOT EXISTS attendance_id UUID REFERENCES whatsapp_attendances(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS sender_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS origin TEXT,
  ADD COLUMN IF NOT EXISTS error_code TEXT,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
-- Messages kept before the desk: the received ones are the citizen's; a sent one known only by its status is the system's.
UPDATE whatsapp_messages SET origin = CASE WHEN direction = 'inbound' THEN 'citizen' ELSE 'system' END WHERE origin IS NULL;
UPDATE whatsapp_messages SET occurred_at = COALESCE(status_at, created_at) WHERE occurred_at IS NULL;
ALTER TABLE whatsapp_messages ALTER COLUMN origin SET NOT NULL;
CREATE INDEX IF NOT EXISTS whatsapp_messages_attendance_idx ON whatsapp_messages (attendance_id, occurred_at) WHERE attendance_id IS NOT NULL;

-- The situation of a conversation now lives in its attendances.
ALTER TABLE whatsapp_conversations DROP COLUMN IF EXISTS attendance_status;

COMMIT;
