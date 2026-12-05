-- Up Migration
-- Permits (2026-12-01). When Flash runs Claude Code on a task that can change something (in a Flash chat, say, sorting
-- out why publishing is blocked), Claude Code's own permission rules decide what needs the owner's OK. Each such
-- prompt is routed here (an MCP permission-prompt tool, src/permit-mcp.ts), shown in the chat as an Allow / Deny card,
-- and the owner's answer goes back to Claude Code. No answer in time counts as Deny. Brain-neutral: Codex's approvals
-- will land in the same table when its adapter exists.
CREATE TABLE permits (
  id bigserial PRIMARY KEY,
  business_id bigint NOT NULL REFERENCES businesses (id) ON DELETE CASCADE,
  scope text NOT NULL,                        -- where the owner sees it: 'chat:<id>' (a Flash chat) or 'run:<id>'
  brain text NOT NULL DEFAULT 'claude',       -- claude | codex
  tool text NOT NULL,                         -- what Claude Code wants to use: Bash, Edit, Write…
  input jsonb NOT NULL DEFAULT '{}',          -- exactly what it would run or change
  status text NOT NULL DEFAULT 'waiting',     -- waiting | allowed | denied | expired
  note text NOT NULL DEFAULT '',              -- the owner's reason when denying, passed back to Claude
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz
);
CREATE INDEX permits_scope ON permits (business_id, scope, created_at);

-- Down Migration
DROP TABLE permits;
