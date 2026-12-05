-- Up Migration
-- Phase 7, step 3 (2026-11-29): the competitor study. One brief per target search: who ranks, what their pages have,
-- and Claude's opinion on why they rank and what our page should give. Every draft (page change or new page) reads it.
CREATE TABLE seo_briefs (
  business_id bigint NOT NULL REFERENCES businesses (id) ON DELETE CASCADE,
  keyword text NOT NULL,
  read_at timestamptz NOT NULL DEFAULT now(),
  top jsonb NOT NULL DEFAULT '[]',      -- the pages read: url, place, and what plain code found on each
  ours jsonb,                           -- our page, read the same way (null when there's none yet)
  brief jsonb NOT NULL DEFAULT '{}',    -- intent, table stakes, why #1 is #1, our gaps, what nobody has, what content can't fix
  doc text,                             -- the brief as a document in Research
  run_id bigint,
  PRIMARY KEY (business_id, keyword)
);
-- The sources Google's AI Overview cited for the search that week (Ranking watch), for the brief.
ALTER TABLE seo_ranks ADD COLUMN ai_links jsonb NOT NULL DEFAULT '[]';

-- Down Migration
ALTER TABLE seo_ranks DROP COLUMN ai_links;
DROP TABLE seo_briefs;
