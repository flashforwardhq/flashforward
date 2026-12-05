-- Up Migration
-- AI Mode places (2026-11-29): the answer's picks in order, read from the page's structure (headings, bold first words
-- of list items) with their kind, so the business's place can be counted when the answer isn't a numbered list.
ALTER TABLE seo_ai_runs ADD COLUMN items jsonb NOT NULL DEFAULT '[]';

-- Down Migration
ALTER TABLE seo_ai_runs DROP COLUMN items;
