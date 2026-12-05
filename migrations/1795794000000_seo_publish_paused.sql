-- Up Migration
-- Approving a page fix is the owner's go-ahead to publish it: no separate first "Publish now". The flag becomes the
-- opposite, "paused": off by default; the owner can pause publishing from the Game plan (approved fixes then wait).
ALTER TABLE seo_sites RENAME COLUMN publish_ok TO publish_paused;
UPDATE seo_sites SET publish_paused = false;

-- Down Migration
ALTER TABLE seo_sites RENAME COLUMN publish_paused TO publish_ok;
