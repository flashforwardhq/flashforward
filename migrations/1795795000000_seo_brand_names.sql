-- Up Migration
-- AI answers scoring (2026-11-29): the names an answer may use for the business ("Pillar", "Pillar AI", its domain),
-- matched instead of the stored business name alone; and where in the answer it's listed (1 = first), when it's a list.
ALTER TABLE seo_sites ADD COLUMN brand_names jsonb NOT NULL DEFAULT '[]';
ALTER TABLE seo_ai_runs ADD COLUMN position integer;

-- Down Migration
ALTER TABLE seo_ai_runs DROP COLUMN position;
ALTER TABLE seo_sites DROP COLUMN brand_names;
