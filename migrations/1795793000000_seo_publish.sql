-- Up Migration
-- Phase 6, putting approved page fixes live: the owner allows publishing once (the first "Publish now" in the
-- dashboard); after that each approved fix is committed and published by itself. What happened to each fix (commit,
-- push, live check, undo) is kept on the item's payload (items.payload.publish / .live).
ALTER TABLE seo_sites ADD COLUMN publish_ok boolean NOT NULL DEFAULT false;

-- Down Migration
ALTER TABLE seo_sites DROP COLUMN publish_ok;
