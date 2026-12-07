BEGIN;

CREATE TABLE IF NOT EXISTS adoption_visits (
  id UUID PRIMARY KEY,
  municipality_id UUID NOT NULL REFERENCES municipalities(id),
  adoption_id UUID NOT NULL REFERENCES adoptions(id),
  interest_id UUID NOT NULL,
  occurrence_key TEXT NOT NULL,
  rule_id TEXT NOT NULL DEFAULT '',
  visit_date DATE NOT NULL,
  visit_time TEXT NOT NULL,
  visit_at TIMESTAMPTZ NOT NULL,
  location_name TEXT NOT NULL DEFAULT '',
  location_address TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('pending', 'confirmed', 'cancelled', 'no_adoption', 'completed')),
  confirmed_at TIMESTAMPTZ,
  invitation_hash TEXT UNIQUE,
  invitation_attempted_at TIMESTAMPTZ,
  invitation_status TEXT,
  invitation_error TEXT,
  invitation_message_id TEXT,
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS adoption_visit_active_idx
  ON adoption_visits (municipality_id, adoption_id) WHERE status IN ('pending', 'confirmed');
CREATE INDEX IF NOT EXISTS adoption_visit_schedule_idx ON adoption_visits (municipality_id, visit_date);
CREATE INDEX IF NOT EXISTS adoption_visit_history_idx ON adoption_visits (municipality_id, adoption_id, created_at DESC);

ALTER TABLE requests ADD COLUMN IF NOT EXISTS adoption_id UUID REFERENCES adoptions(id);
ALTER TABLE requests ADD COLUMN IF NOT EXISTS adoption_booking_id UUID;
CREATE UNIQUE INDEX IF NOT EXISTS request_adoption_booking_idx
  ON requests (municipality_id, adoption_id, adoption_booking_id) WHERE adoption_id IS NOT NULL;

COMMIT;
