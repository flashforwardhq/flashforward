-- Up Migration
-- Pre-selected style or format constraint ('', '@reel', '@post', or a style id) for unmade slots and ideas.
ALTER TABLE social_slots
  ADD COLUMN style text NOT NULL DEFAULT '';

ALTER TABLE ideas
  ADD COLUMN style text NOT NULL DEFAULT '';

-- Down Migration
ALTER TABLE ideas DROP COLUMN style;
ALTER TABLE social_slots DROP COLUMN style;
