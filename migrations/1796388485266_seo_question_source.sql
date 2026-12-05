-- Up Migration
-- Buyer questions come from real searches (SEO 1.3.0, lib/research.ts): each keeps the search it came from, how it was
-- found (Search Console, autocomplete, a seed) and its numbers then: { search, via, monthly, impressions, volumes }.
-- Questions from before stay without one.
ALTER TABLE seo_questions ADD COLUMN source jsonb;

-- Down Migration
ALTER TABLE seo_questions DROP COLUMN source;
