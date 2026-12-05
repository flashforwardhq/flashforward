-- Up Migration
-- Directory fit qualification (2026-12-02): business fit profile + per-directory archetype and relevance verdict.
ALTER TABLE seo_backlink_settings ADD COLUMN IF NOT EXISTS fit_profile jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE seo_backlinks ADD COLUMN IF NOT EXISTS fit_type text NOT NULL DEFAULT 'general_directory';
ALTER TABLE seo_backlinks ADD COLUMN IF NOT EXISTS fit text NOT NULL DEFAULT 'pending';
ALTER TABLE seo_backlinks ADD COLUMN IF NOT EXISTS fit_reason text NOT NULL DEFAULT '';

-- Down Migration
ALTER TABLE seo_backlinks DROP COLUMN IF EXISTS fit_reason;
ALTER TABLE seo_backlinks DROP COLUMN IF EXISTS fit;
ALTER TABLE seo_backlinks DROP COLUMN IF EXISTS fit_type;
ALTER TABLE seo_backlink_settings DROP COLUMN IF EXISTS fit_profile;
