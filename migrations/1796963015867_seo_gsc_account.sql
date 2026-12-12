-- Up Migration
-- Which Google account sees the Search Console property (SEO 1.10.0, onboarding phase 5). A Chrome profile can be
-- signed in to several Google accounts, and a Google link with no account opens the first one. Flash tries each one
-- signed in, keeps the email of the one that sees the site, and opens Search Console as it from then on
-- (authuser=<email>). Empty: not found yet (or read by key, which needs no account).
ALTER TABLE seo_sites ADD COLUMN gsc_account text NOT NULL DEFAULT '';

-- Down Migration
ALTER TABLE seo_sites DROP COLUMN gsc_account;
