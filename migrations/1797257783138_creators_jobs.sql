-- Up Migration
-- Creators jobs: an accepted order runs as a background agent session on the creator's computer, in the workspace
-- the style was made in, following the style's recipe. It asks the creator in the job's chat when it needs them.
ALTER TABLE creator_orders ADD COLUMN workspace  text NOT NULL DEFAULT '';   -- where the job runs (the style's session folder)
ALTER TABLE creator_orders ADD COLUMN job_dir    text NOT NULL DEFAULT '';   -- in the creator's business folder: brief, recipe, inbox/, out/
ALTER TABLE creator_orders ADD COLUMN session_id text NOT NULL DEFAULT '';   -- the agent session, resumed for every turn
ALTER TABLE creator_orders ADD COLUMN result     text NOT NULL DEFAULT '';   -- the finished file, in the creator's business folder
ALTER TABLE creator_orders ADD COLUMN delivered  text NOT NULL DEFAULT '';   -- the delivered copy, in the buyer's business folder
ALTER TABLE creator_orders ADD COLUMN agent_usd  numeric NOT NULL DEFAULT 0; -- what the agent itself cost so far

-- The job's chat: what the agent said and did, and what the creator answered.
CREATE TABLE creator_job_msgs (
  id       bigserial PRIMARY KEY,
  order_id bigint NOT NULL REFERENCES creator_orders (id) ON DELETE CASCADE,
  who      text NOT NULL CHECK (who IN ('agent', 'tool', 'creator', 'note')),
  text     text NOT NULL DEFAULT '',
  at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX creator_job_msgs_order ON creator_job_msgs (order_id, id);

-- Down Migration
DROP TABLE creator_job_msgs;
ALTER TABLE creator_orders DROP COLUMN workspace, DROP COLUMN job_dir, DROP COLUMN session_id, DROP COLUMN result,
  DROP COLUMN delivered, DROP COLUMN agent_usd;
