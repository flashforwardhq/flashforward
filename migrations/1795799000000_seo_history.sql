-- Up Migration
-- Phase 7, step 1 (2026-11-29): the history the improvement loop measures with.
-- Who ranks for each target search that week (Ranking watch's Google read), not only our own place.
ALTER TABLE seo_ranks ADD COLUMN top jsonb NOT NULL DEFAULT '[]';

-- A weekly snapshot of Search Console per page and per search (the nightly read overwrites seo_gsc_top; this keeps
-- one row per week, the week's last read). days: the window the numbers cover (7 in Chrome, 28 by key).
CREATE TABLE seo_gsc_weekly (
  business_id bigint NOT NULL REFERENCES businesses (id) ON DELETE CASCADE,
  week date NOT NULL,
  kind text NOT NULL CHECK (kind IN ('page', 'query')),
  key text NOT NULL,
  clicks int NOT NULL DEFAULT 0,
  impressions int NOT NULL DEFAULT 0,
  ctr real NOT NULL DEFAULT 0,
  position real NOT NULL DEFAULT 0,
  days int NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (business_id, week, kind, key)
);

-- Every change that went live, per page: what changed, the 28 days before (baseline), the 28 days after (result) and
-- the verdict on day 30. counts: whether it starts the page's 30-day wait (content changes do; links added to the page
-- from elsewhere, site-wide files and layout-wide structured data don't).
CREATE TABLE seo_page_changes (
  id bigserial PRIMARY KEY,
  business_id bigint NOT NULL REFERENCES businesses (id) ON DELETE CASCADE,
  page text NOT NULL,
  item_id text,
  task_id bigint,
  fields jsonb NOT NULL DEFAULT '[]',
  counts boolean NOT NULL DEFAULT true,
  new_page boolean NOT NULL DEFAULT false,
  live_at timestamptz NOT NULL DEFAULT now(),
  open_at timestamptz NOT NULL,          -- when the page may change again
  judge_at timestamptz NOT NULL,         -- when the verdict is due (Search Console runs ~2 days behind)
  baseline jsonb NOT NULL DEFAULT '{}',
  result jsonb,
  verdict text CHECK (verdict IN ('worked', 'worse', 'no_change', 'too_little_data', 'site_moved', 'undone')),
  judged_at timestamptz
);
CREATE INDEX seo_page_changes_page ON seo_page_changes (business_id, page, live_at DESC);

-- Down Migration
DROP TABLE seo_page_changes;
DROP TABLE seo_gsc_weekly;
ALTER TABLE seo_ranks DROP COLUMN top;
