-- The visit id the page sends with each event (owner-accounts.md "Events").
-- This site runs in "aggregate" mode, so the column stays null here; it exists
-- so the record's shape matches the spec, and a table made before it (0003,
-- already applied) gets the column with this ALTER.
ALTER TABLE shipsite_events ADD COLUMN sid TEXT;
