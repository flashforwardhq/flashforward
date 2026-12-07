-- Up Migration
-- Ready for you, from any chat (2026-12-05): "Later" hides a task or an approval until a day, and it comes back by
-- itself then; a task the owner discards is kept (done) with when, so History can show it and bring it back. Columns,
-- not payload: modules re-save their tasks' payload (putTask), which would wipe these.
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS later timestamptz;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS discarded_at timestamptz;
ALTER TABLE items ADD COLUMN IF NOT EXISTS later timestamptz;

-- Down Migration
ALTER TABLE items DROP COLUMN IF EXISTS later;
ALTER TABLE tasks DROP COLUMN IF EXISTS discarded_at;
ALTER TABLE tasks DROP COLUMN IF EXISTS later;
