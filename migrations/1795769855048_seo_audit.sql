-- Up Migration
-- SEO & AEO, phase 2: the audit and the Game plan.
--   seo_audits  one row per audit: when it ran, how many pages and checks, and what Claude wrote about it
--   seo_checks  every check's result on every page (page = '' for checks of the whole site)
--   seo_tasks   the Game plan: what to do, why, who, by when. A task drafted with a plan approval (item_id) is a
--               draft until that approval is approved; its own status says how far the work has got.
ALTER TABLE seo_pages ADD COLUMN facts jsonb NOT NULL DEFAULT '{}';  -- what the crawl read: description, h1, words…

CREATE TABLE seo_audits (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  business_id bigint NOT NULL REFERENCES businesses (id) ON DELETE CASCADE,
  run_id      bigint,
  pages       integer NOT NULL DEFAULT 0,
  pass        integer NOT NULL DEFAULT 0,
  warn        integer NOT NULL DEFAULT 0,
  fail        integer NOT NULL DEFAULT 0,
  summary     text NOT NULL DEFAULT '',     -- Claude's few lines on it
  doc         text NOT NULL DEFAULT '',     -- the report's path in the business's folder
  started_at  timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
CREATE INDEX seo_audits_by_business ON seo_audits (business_id, id DESC);

CREATE TABLE seo_checks (
  business_id bigint NOT NULL REFERENCES businesses (id) ON DELETE CASCADE,
  audit_id    bigint NOT NULL REFERENCES seo_audits (id) ON DELETE CASCADE,
  check_id    text NOT NULL,                -- title, description, robots_ai…
  page        text NOT NULL DEFAULT '',     -- the page's path, or '' for the whole site
  status      text NOT NULL CHECK (status IN ('pass', 'warn', 'fail')),
  detail      text NOT NULL DEFAULT '',
  PRIMARY KEY (audit_id, check_id, page)
);
CREATE INDEX seo_checks_by_business ON seo_checks (business_id, audit_id, status);

CREATE TABLE seo_tasks (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  business_id bigint NOT NULL REFERENCES businesses (id) ON DELETE CASCADE,
  title       text NOT NULL,
  why         text NOT NULL DEFAULT '',
  steps       jsonb NOT NULL DEFAULT '[]',  -- [[who, what]…], the task's own how
  proof       text NOT NULL DEFAULT '',     -- how we'll know it worked
  who         text NOT NULL DEFAULT 'flash' CHECK (who IN ('flash', 'you', 'both')),
  kind        text NOT NULL DEFAULT 'fix',  -- fix | page | content | setup
  impact      text NOT NULL DEFAULT 'medium' CHECK (impact IN ('high', 'medium', 'low')),
  pages       jsonb NOT NULL DEFAULT '[]',  -- the paths it touches
  check_id    text NOT NULL DEFAULT '',     -- the check that found it, so a re-run can tell it's fixed
  due         date,
  status      text NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'doing', 'done', 'dropped')),
  item_id     text,                         -- the plan approval it came with
  audit_id    bigint,
  position    integer NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX seo_tasks_by_business ON seo_tasks (business_id, status, due);

-- Down Migration
DROP TABLE seo_tasks;
DROP TABLE seo_checks;
DROP TABLE seo_audits;
ALTER TABLE seo_pages DROP COLUMN facts;
