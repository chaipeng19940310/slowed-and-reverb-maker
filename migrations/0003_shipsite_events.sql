-- First-party event record (owner-accounts.md "Events"): one row per
-- measured moment. Rows written from the browser carry an "evt_" id; rows
-- the Worker records itself (the payment funnel) carry an "evs_" id.
CREATE TABLE IF NOT EXISTS shipsite_events (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  path TEXT,
  props TEXT,
  occurred_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_shipsite_events_occurred_at ON shipsite_events (occurred_at);
CREATE INDEX IF NOT EXISTS idx_shipsite_events_name ON shipsite_events (name);
