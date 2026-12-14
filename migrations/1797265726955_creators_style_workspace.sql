-- Up Migration
-- A style can come from somewhere other than an agent session (e.g. a Social posts style with a recipe in
-- modules/creators/recipes/): then it says where its jobs run, instead of the session's folder.
ALTER TABLE creator_styles ADD COLUMN workspace text NOT NULL DEFAULT '';
ALTER TABLE creator_styles ADD COLUMN origin    text NOT NULL DEFAULT 'session';   -- session | social:<style id>

-- Down Migration
ALTER TABLE creator_styles DROP COLUMN workspace, DROP COLUMN origin;
