-- Schema for backend/api.mjs. 0001 was applied from an earlier draft whose
-- table names (accounts, sessions, plans, rate_windows) do not match the
-- API's queries, so 0002 adds the tables the Worker code reads and writes.
-- Both databases were empty when 0002 was written; no data is moved.
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  google_sub TEXT UNIQUE,
  email TEXT UNIQUE,
  name TEXT,
  picture TEXT,
  created_at INTEGER,
  updated_at INTEGER
);
CREATE INDEX IF NOT EXISTS users_google_sub ON users(google_sub);
CREATE TABLE IF NOT EXISTS login_sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS login_sessions_expiry ON login_sessions(expires_at);
CREATE TABLE IF NOT EXISTS plan_grants (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  tier TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 0,
  provider_customer_id TEXT,
  provider_order_id TEXT,
  started_at INTEGER,
  paid_through INTEGER,
  updated_at INTEGER
);
CREATE INDEX IF NOT EXISTS plan_grants_paid_through ON plan_grants(paid_through);
CREATE TABLE IF NOT EXISTS rate_limits (
  id TEXT PRIMARY KEY,
  window_started INTEGER NOT NULL,
  hits INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS rate_limits_window ON rate_limits(window_started);
CREATE TABLE IF NOT EXISTS order_events (
  id TEXT PRIMARY KEY,
  provider_event_id TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  created_at INTEGER,
  received_at INTEGER,
  mode TEXT,
  account_id TEXT,
  provider_customer_id TEXT,
  provider_order_id TEXT,
  tier TEXT,
  amount_usd REAL,
  status TEXT,
  raw_json TEXT
);
-- oauth_states.consumed_at comes from 0001 (the rewritten 0001 creates the
-- table with the column already in it), so no ALTER is needed here.
