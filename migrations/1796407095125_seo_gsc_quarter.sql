-- Up Migration
-- Is each target search moving? (SEO 1.5.0, lib/stuck.ts) The last 28 days against the 28 before. Until the weekly
-- snapshots cover two months, the 28 before come from Search Console's 3-month export, so its per-search and per-page
-- rows are kept too: 'query90' and 'page90' (Chrome export or upload; replaced on every read, like the others).
ALTER TABLE seo_gsc_top DROP CONSTRAINT seo_gsc_top_kind_check;
ALTER TABLE seo_gsc_top ADD CONSTRAINT seo_gsc_top_kind_check CHECK (kind IN ('query', 'page', 'query7', 'query90', 'page90'));

-- Down Migration
DELETE FROM seo_gsc_top WHERE kind IN ('query90', 'page90');
ALTER TABLE seo_gsc_top DROP CONSTRAINT seo_gsc_top_kind_check;
ALTER TABLE seo_gsc_top ADD CONSTRAINT seo_gsc_top_kind_check CHECK (kind IN ('query', 'page', 'query7'));
