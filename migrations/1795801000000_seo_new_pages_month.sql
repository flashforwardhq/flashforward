-- Up Migration
-- How many new pages Flash may start a month (2026-11-29): the owner chooses in Setup; 6 unless they change it.
ALTER TABLE seo_sites ADD COLUMN new_pages_month int NOT NULL DEFAULT 6 CHECK (new_pages_month BETWEEN 0 AND 30);

-- Down Migration
ALTER TABLE seo_sites DROP COLUMN new_pages_month;
