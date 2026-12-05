-- Up Migration
-- SEO & AEO, phase 4: keyword research and the AI answers reading.
--   seo_keywords   every keyword research found or the owner added, with its numbers and where they came from.
--                  A target is a keyword we go after; proposed targets wait in Ready for you (item_id) until approved.
--   seo_questions  the buyer questions asked on the AI engines. Wording is frozen once it has runs.
--   seo_ai_runs    one answer from one engine to one question: the raw answer (kept so it can be scored again), whether
--                  the business was named and its site cited, and which sites were cited.
CREATE TABLE seo_keywords (
  business_id bigint NOT NULL REFERENCES businesses (id) ON DELETE CASCADE,
  keyword     text NOT NULL,                 -- lower case
  status      text NOT NULL DEFAULT 'idea' CHECK (status IN ('idea', 'target', 'dropped')),
  volume      integer,                       -- monthly searches (Planner's range → its middle); null = not checked
  vol_range   text NOT NULL DEFAULT '',      -- as Keyword Planner shows it, "1K – 10K"
  cpc         real,
  competition text NOT NULL DEFAULT '',
  difficulty  integer,
  source      text NOT NULL DEFAULT '',      -- where the volume came from: dataforseo, treg, planner, gsc…
  found_via   text NOT NULL DEFAULT '',      -- how the keyword was found: seed, autocomplete, ideas, gsc, you
  market      text NOT NULL DEFAULT '',
  intent      text NOT NULL DEFAULT '',      -- buy, compare, learn, local
  page        text NOT NULL DEFAULT '',      -- the page meant to rank: a path, or "new"
  why         text NOT NULL DEFAULT '',
  score       integer,                       -- research's score (6–18), for ordering
  serp        jsonb NOT NULL DEFAULT '{}',   -- { at, source, top: [domain…], yours, ai_overview: { shown, cited: [domain…], named } }
  item_id     text,                          -- the targets approval it came with
  fetched_at  timestamptz,                   -- when the volume was read
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (business_id, keyword)
);
CREATE INDEX seo_keywords_by_status ON seo_keywords (business_id, status);

CREATE TABLE seo_questions (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  business_id bigint NOT NULL REFERENCES businesses (id) ON DELETE CASCADE,
  question    text NOT NULL,
  kind        text NOT NULL DEFAULT 'category' CHECK (kind IN ('comparison', 'problem', 'category', 'brand')),
  status      text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'dropped')),
  item_id     text,                          -- the targets approval it came with
  position    integer NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, question)
);

CREATE TABLE seo_ai_runs (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  business_id bigint NOT NULL REFERENCES businesses (id) ON DELETE CASCADE,
  question_id bigint NOT NULL REFERENCES seo_questions (id) ON DELETE CASCADE,
  engine      text NOT NULL CHECK (engine IN ('ai_overview', 'ai_mode', 'chatgpt')),
  source      text NOT NULL,                 -- debug_chrome, dataforseo, treg
  answered    boolean NOT NULL DEFAULT false,-- false: no answer (blocked, no AI Overview shown, an error)
  grounded    boolean NOT NULL DEFAULT false,-- the answer came with sources (an answer without any isn't counted as visibility)
  named       boolean NOT NULL DEFAULT false,
  cited       boolean NOT NULL DEFAULT false,
  rivals      jsonb NOT NULL DEFAULT '[]',   -- competitors named in the answer
  links       jsonb NOT NULL DEFAULT '[]',   -- every cited URL
  answer      text NOT NULL DEFAULT '',
  error       text NOT NULL DEFAULT '',
  cost        real NOT NULL DEFAULT 0,
  run_id      bigint,
  at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX seo_ai_runs_by_question ON seo_ai_runs (business_id, question_id, engine, at DESC);

-- Down Migration
DROP TABLE seo_ai_runs;
DROP TABLE seo_questions;
DROP TABLE seo_keywords;
