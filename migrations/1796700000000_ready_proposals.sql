-- Up Migration
-- Ready for you, from a chat (app 1.4.0): what Flash proposed to do about a task or an approval, waiting for the
-- owner's yes. Nothing runs before they confirm; a newer proposal in the same chat replaces an open one.
CREATE TABLE ready_proposals (
  id          bigserial PRIMARY KEY,
  business_id bigint NOT NULL REFERENCES businesses (id) ON DELETE CASCADE,
  chat        text NOT NULL,
  subject     jsonb NOT NULL,               -- {"kind":"task","id":…} or {"kind":"item","id":…,"ids":[…]}
  say         text NOT NULL DEFAULT '',
  steps       jsonb NOT NULL,
  status      text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'running', 'done', 'declined', 'replaced', 'failed')),
  result      jsonb,
  created_at  timestamptz NOT NULL DEFAULT now(),
  decided_at  timestamptz
);
CREATE INDEX ready_proposals_open ON ready_proposals (business_id, chat) WHERE status = 'open';

-- Down Migration
DROP TABLE ready_proposals;
