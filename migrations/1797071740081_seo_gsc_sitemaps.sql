-- Up Migration
-- What Search Console says about the site's sitemaps (SEO 1.18.0): read each week with the indexing report (by key from
-- the API, or in Chrome from the Sitemaps page). The audit's "Google has read your sitemap" check reads it.
-- {at, list: [{path, lastDownloaded, errors, warnings, pending, status}]}; null: not read yet.
ALTER TABLE seo_sites ADD COLUMN gsc_sitemaps jsonb;

-- Down Migration
ALTER TABLE seo_sites DROP COLUMN gsc_sitemaps;
