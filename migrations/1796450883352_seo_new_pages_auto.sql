-- Up Migration
-- New pages a month: Auto (SEO 1.5.0, lib/stage.ts). NULL means the site's stage decides (Starting 6 for the first
-- 3 months then 4, Growing 3, Established 2); a number is the owner's own setting and wins. Existing rows keep their
-- number, since it can't be told whether the owner chose it; they can pick Auto in Setup → Website. Nothing is deleted.
ALTER TABLE seo_sites ALTER COLUMN new_pages_month DROP NOT NULL;
ALTER TABLE seo_sites ALTER COLUMN new_pages_month SET DEFAULT NULL;

-- Down Migration
UPDATE seo_sites SET new_pages_month = 6 WHERE new_pages_month IS NULL;
ALTER TABLE seo_sites ALTER COLUMN new_pages_month SET DEFAULT 6;
ALTER TABLE seo_sites ALTER COLUMN new_pages_month SET NOT NULL;
