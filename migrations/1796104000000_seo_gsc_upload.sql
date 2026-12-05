-- Up Migration
ALTER TABLE seo_sites DROP CONSTRAINT seo_sites_gsc_via_check;
ALTER TABLE seo_sites ADD CONSTRAINT seo_sites_gsc_via_check CHECK (gsc_via IN ('', 'key', 'chrome', 'upload'));

-- Down Migration
UPDATE seo_sites SET gsc_via = '', gsc_property = '' WHERE gsc_via = 'upload';
ALTER TABLE seo_sites DROP CONSTRAINT seo_sites_gsc_via_check;
ALTER TABLE seo_sites ADD CONSTRAINT seo_sites_gsc_via_check CHECK (gsc_via IN ('', 'key', 'chrome'));
