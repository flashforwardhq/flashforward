-- Up Migration
-- What the owner said about Flash's drafts for a task (asked for edits, or discarded with a reason and what to do next).
ALTER TABLE seo_tasks ADD COLUMN feedback jsonb NOT NULL DEFAULT '[]';

-- Down Migration
ALTER TABLE seo_tasks DROP COLUMN feedback;
