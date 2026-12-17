-- Up Migration
-- Approved changes can go live together (SEO 1.23.0, owner's call 2026-12-17): minutes from the first approval until
-- everything approved is pushed at once. 0 = right away, each approval on its own: how every site from before works, so
-- nothing changes for them. A new site gets 30 when its owner chooses how changes go live.
ALTER TABLE seo_sites ADD COLUMN publish_every integer NOT NULL DEFAULT 0 CHECK (publish_every BETWEEN 0 AND 1440);

-- Down Migration
ALTER TABLE seo_sites DROP COLUMN publish_every;
