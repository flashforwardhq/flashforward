-- Up Migration
-- Ranking watch (2026-11-29): where the business ranks for each target search, week by week. Two sources, each its own
-- row: Search Console's average position (what Google reports, last 7 days) and Google read logged out (debug Chrome or a
-- paid source: the real first page today). position null = not in the top 20 (google) or no impressions (gsc).
CREATE TABLE seo_ranks (
  business_id bigint NOT NULL REFERENCES businesses (id) ON DELETE CASCADE,
  keyword     text NOT NULL,
  week        date NOT NULL,                 -- the Monday of the week
  source      text NOT NULL CHECK (source IN ('gsc', 'google')),
  position    real,
  url         text NOT NULL DEFAULT '',      -- the page that ranks
  clicks      integer,
  impressions integer,
  via         text NOT NULL DEFAULT '',      -- debug_chrome, dataforseo, treg, key, chrome
  at          timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (business_id, keyword, week, source)
);
CREATE INDEX seo_ranks_by_week ON seo_ranks (business_id, week DESC);

-- Down Migration
DROP TABLE seo_ranks;
