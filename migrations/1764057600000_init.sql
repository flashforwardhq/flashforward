-- Up Migration
-- FlashForward's first schema. Names follow the dashboard:
--   facts      Your business
--   connectors Connectors (tokens stay in `secret` and are never sent to the browser)
--   items      Ready for you → approvals (finished work waiting for your OK, then its delivery)
--   tasks      Ready for you → Flash tasks (things to do together with Flash)
--   runs       the heartbeat's queue, and the Activity log
--   settings   level, quiet hours, paused, and other small values
-- Never edit this file once it has run anywhere. Add a new migration instead: `npm run migration -- <name>`.

CREATE TABLE settings (
  key        text PRIMARY KEY,
  value      jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE facts (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  section    text NOT NULL,
  text       text NOT NULL,
  src        text NOT NULL DEFAULT '',
  guess      boolean NOT NULL DEFAULT false,
  learned    boolean NOT NULL DEFAULT false,
  position   integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX facts_by_section ON facts (section, position);

CREATE TABLE connectors (
  id         text PRIMARY KEY,
  status     text NOT NULL DEFAULT 'off' CHECK (status IN ('off', 'on', 'paused', 'expired', 'error')),
  account    text NOT NULL DEFAULT '',
  secret     jsonb,
  expires_at timestamptz,
  data       jsonb NOT NULL DEFAULT '{}',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE items (
  id         text PRIMARY KEY,
  tool       text NOT NULL,
  kind       text NOT NULL,
  status     text NOT NULL DEFAULT 'ready'
             CHECK (status IN ('ready', 'approved', 'scheduled', 'posted', 'failed', 'discarded')),
  title      text NOT NULL DEFAULT '',
  payload    jsonb NOT NULL DEFAULT '{}',
  run_at     timestamptz,
  decided_at timestamptz,
  done_at    timestamptz,
  error      text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX items_by_status ON items (status, created_at DESC);

CREATE TABLE tasks (
  id         text PRIMARY KEY,
  kind       text NOT NULL CHECK (kind IN ('answer', 'do', 'fix', 'reply', 'decide')),
  title      text NOT NULL,
  status     text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'doing', 'done')),
  payload    jsonb NOT NULL DEFAULT '{}',
  note       text NOT NULL DEFAULT '',
  position   integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  done_at    timestamptz
);

CREATE TABLE runs (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tool         text NOT NULL,
  step         text NOT NULL,
  status       text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'done', 'failed', 'skipped')),
  why          text NOT NULL DEFAULT '',
  dedupe_key   text UNIQUE,
  input        jsonb NOT NULL DEFAULT '{}',
  output       jsonb,
  summary      text NOT NULL DEFAULT '',
  error        text NOT NULL DEFAULT '',
  attempts     integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 2,
  run_at       timestamptz NOT NULL DEFAULT now(),
  lease_until  timestamptz,
  started_at   timestamptz,
  ended_at     timestamptz,
  ms           integer,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX runs_due ON runs (run_at) WHERE status = 'queued';
CREATE INDEX runs_recent ON runs (created_at DESC);

-- Down Migration
DROP TABLE runs, tasks, items, connectors, facts, settings;
