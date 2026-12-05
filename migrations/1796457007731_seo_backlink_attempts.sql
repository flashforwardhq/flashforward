-- Up Migration
-- Backlinks that finish (2026-12-05): how many times Flash tried a directory since the owner last acted on it (two
-- tries, then a task for the owner), and what the owner said for the next try ("I signed in", "use the free plan").
ALTER TABLE seo_backlinks ADD COLUMN IF NOT EXISTS attempts integer NOT NULL DEFAULT 0;
ALTER TABLE seo_backlinks ADD COLUMN IF NOT EXISTS owner_note text NOT NULL DEFAULT '';

-- Down Migration
ALTER TABLE seo_backlinks DROP COLUMN IF EXISTS owner_note;
ALTER TABLE seo_backlinks DROP COLUMN IF EXISTS attempts;
