-- 0005: rebuild the two tables an early draft schema created with the wrong
-- shape. CREATE TABLE IF NOT EXISTS (here and in the Worker's runtime schema)
-- never repairs an existing table, so on the remote databases every write to
-- these two tables failed:
--   oauth_states: the draft had a NOT NULL nonce_hash column the Worker never
--     supplies, so the state row was never stored and every real sign-in came
--     home state_failed ("Sign-in could not be verified. Please try again.").
--   orders: the draft had kind/checkout_id/customer_id/subscription_id columns
--     where the Worker writes provider/mode/idempotency_key/provider_order_id,
--     so checkout and webhook order writes failed.
-- Both tables are empty on both databases, so a rebuild loses nothing.
DROP TABLE IF EXISTS oauth_states;
CREATE TABLE oauth_states (
  state_hash TEXT PRIMARY KEY,
  browser_hash TEXT NOT NULL,
  next_path TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  consumed_at INTEGER
);
CREATE INDEX IF NOT EXISTS oauth_states_expiry ON oauth_states(expires_at);

DROP TABLE IF EXISTS orders;
CREATE TABLE orders (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  mode TEXT NOT NULL,
  idempotency_key TEXT UNIQUE,
  account_id TEXT,
  provider_customer_id TEXT,
  provider_order_id TEXT UNIQUE,
  tier TEXT,
  amount_usd REAL,
  status TEXT NOT NULL,
  checkout_url TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS orders_pending ON orders(account_id, status);
