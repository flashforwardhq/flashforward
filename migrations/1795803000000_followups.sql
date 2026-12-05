-- Up Migration
-- Follow-ups (2026-11-30). A comment the owner leaves on Flash's work (discarding it or asking for edits, a reply to an
-- update, an answer to Flash's question) becomes a task for Flash: Claude reads the comment with the original work,
-- decides what it really asks for, looks into it, acts (redraft, drop or move the work, save a fact or a rule, ask one
-- question with a recommendation) and reports back, like an employee: "You asked… I checked… I decided and did…".
CREATE TABLE followups (
  id bigserial PRIMARY KEY,
  business_id bigint NOT NULL REFERENCES businesses (id) ON DELETE CASCADE,
  tool text NOT NULL,                         -- the module whose work it is ('core' when none)
  parent_id bigint REFERENCES followups (id) ON DELETE SET NULL, -- the update this replies to / the question it answers
  source text NOT NULL,                       -- discard | edit | reply | answer
  comment text NOT NULL,                      -- the owner's words, as written
  items jsonb NOT NULL DEFAULT '[]',          -- the approvals it is about (a task's pages go together)
  context jsonb NOT NULL DEFAULT '{}',        -- a snapshot of the work as the owner saw it
  title text NOT NULL DEFAULT '',             -- what Flash is doing, as a to-do ("Find out why /tools is hidden")
  status text NOT NULL DEFAULT 'waiting',     -- waiting | working | done | failed
  run_id bigint,
  result jsonb NOT NULL DEFAULT '{}',         -- {asked, checked, did, question?, links[], actions[]}
  seen boolean NOT NULL DEFAULT false,        -- the owner read the update ("Got it")
  undone_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  done_at timestamptz
);
CREATE INDEX followups_by_business ON followups (business_id, created_at DESC);

-- Down Migration
DROP TABLE followups;
