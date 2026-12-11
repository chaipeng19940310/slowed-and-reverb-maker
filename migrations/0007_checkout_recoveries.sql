-- Abandoned-checkout recovery (conversion check step 8, owner request orq_r18feipf1l).
-- One row per checkout this site opens for a visitor: an abandoned checkout is
-- counted (status open → abandoned → recovered/dismissed) and the visitor who
-- comes back is shown the plan they left. expires_at is the provider's own
-- deadline (Stripe session/after_expiration window); it is read, never reset.
CREATE TABLE IF NOT EXISTS checkout_recoveries (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  email TEXT,
  tier TEXT NOT NULL,
  amount_usd REAL,
  price_interval TEXT,
  mode TEXT,
  provider_order_id TEXT UNIQUE,
  consent INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'open',
  resume_url TEXT,
  expires_at INTEGER,
  offered_at INTEGER,
  resumed_at INTEGER,
  dismissed_at INTEGER,
  recovered_at INTEGER,
  created_at INTEGER,
  updated_at INTEGER
);
CREATE INDEX IF NOT EXISTS checkout_recoveries_account ON checkout_recoveries (account_id, status);
CREATE INDEX IF NOT EXISTS checkout_recoveries_status ON checkout_recoveries (status, created_at);
