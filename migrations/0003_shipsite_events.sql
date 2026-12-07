-- First-party event counts (owner-accounts.md, "Analytics"): one row per
-- anonymous event the site's own pages post to /api/_site/events. sid is
-- always empty — the counts carry no session or visitor identifier.
CREATE TABLE IF NOT EXISTS shipsite_events (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  path TEXT,
  props_json TEXT,
  environment TEXT NOT NULL DEFAULT 'production',
  sid TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS shipsite_events_created ON shipsite_events(created_at);
