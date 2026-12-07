-- Up Migration
-- SEO 1.2.0: an answer that failed (our glitch, a timeout, a block) isn't a result. It's kept for the record but left
-- out of the numbers, so "asked" means the engine really answered (or Google really showed no AI Overview).
ALTER TABLE seo_ai_runs ADD COLUMN IF NOT EXISTS failed boolean NOT NULL DEFAULT false;
UPDATE seo_ai_runs SET failed = true WHERE NOT answered AND error NOT IN ('', 'No AI Overview shown');

-- Down Migration
ALTER TABLE seo_ai_runs DROP COLUMN IF EXISTS failed;
