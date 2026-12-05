-- Up Migration
-- Search Console's top searches for the last 7 days too (kind 'query7'), next to the 28-day ones, so Analytics can
-- show where the target searches stand this week as well as this month.
ALTER TABLE seo_gsc_top DROP CONSTRAINT seo_gsc_top_kind_check;
ALTER TABLE seo_gsc_top ADD CONSTRAINT seo_gsc_top_kind_check CHECK (kind IN ('query', 'page', 'query7'));

-- Down Migration
DELETE FROM seo_gsc_top WHERE kind = 'query7';
ALTER TABLE seo_gsc_top DROP CONSTRAINT seo_gsc_top_kind_check;
ALTER TABLE seo_gsc_top ADD CONSTRAINT seo_gsc_top_kind_check CHECK (kind IN ('query', 'page'));
