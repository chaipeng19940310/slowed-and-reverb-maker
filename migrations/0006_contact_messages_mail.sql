-- 0006: the Studio inbox holds both channels in one table. 0001 created
-- shipsite_contact_messages with email/message NOT NULL and no path/payload
-- columns, but the Worker's email() handler stores forwarded domain mail as
-- (id, path = "mail:<to>", payload = the parsed mail, created_at). On a table
-- of 0001's shape that INSERT fails ("no such column: path"), so every copy of
-- a forwarded message was lost even though the forward itself went out.
-- Rebuild the table so both writers fit: email/message stay for the contact
-- form, path/payload are added for mail, and the contact form's NOT NULLs are
-- relaxed. Existing rows are copied over before the old table is dropped.
CREATE TABLE IF NOT EXISTS shipsite_contact_messages_next (
  id TEXT PRIMARY KEY,
  email TEXT,
  message TEXT,
  path TEXT,
  payload TEXT,
  created_at TEXT NOT NULL
);
INSERT INTO shipsite_contact_messages_next (id, email, message, path, payload, created_at)
  SELECT id, email, message, NULL, NULL, created_at FROM shipsite_contact_messages;
DROP TABLE shipsite_contact_messages;
ALTER TABLE shipsite_contact_messages_next RENAME TO shipsite_contact_messages;
CREATE INDEX IF NOT EXISTS contact_messages_created ON shipsite_contact_messages(created_at);
