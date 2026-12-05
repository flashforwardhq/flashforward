-- Up Migration
-- Search Console problem watch (2026-11-29): Google's Page indexing report, once a week. One row per reason a page
-- isn't indexed (or per inspected page's state, by key), per week, so new problems and growing ones can be seen.
CREATE TABLE seo_index_issues (
  business_id bigint NOT NULL REFERENCES businesses (id) ON DELETE CASCADE,
  week date NOT NULL,
  reason text NOT NULL,
  problem boolean NOT NULL,            -- false: Google's normal exclusions (a redirect, an alternate with a canonical)
  pages int NOT NULL DEFAULT 0,
  source text,                         -- "Website" or "Google systems", as Search Console says
  examples jsonb NOT NULL DEFAULT '[]', -- page paths, when known (URL Inspection by key)
  via text NOT NULL,                   -- 'chrome' (the report's export) or 'key' (URL Inspection API)
  at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (business_id, week, reason)
);
ALTER TABLE seo_sites ADD COLUMN index_totals jsonb;

-- Down Migration
ALTER TABLE seo_sites DROP COLUMN index_totals;
DROP TABLE seo_index_issues;
