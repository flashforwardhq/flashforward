-- Up Migration
-- Social posts, and where Flash keeps its research.
--   documents        index of the files Flash writes in data/businesses/<id>/ (research, reports, lessons, posts).
--                    The file is the content; this row lets the dashboard list it and Flash find it.
--   ideas            post ideas, from Flash or from you
--   competitor_posts what competitors posted and how it did (read on Instagram through Claude in Chrome)
CREATE TABLE documents (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  business_id bigint NOT NULL REFERENCES businesses (id) ON DELETE CASCADE,
  module      text NOT NULL,                -- business | competitors | social
  kind        text NOT NULL DEFAULT 'research' CHECK (kind IN ('research', 'report', 'lessons', 'post', 'library')),
  path        text NOT NULL,                -- relative to the business's folder, e.g. social/research/2026-W48-study.md
  title       text NOT NULL,
  summary     text NOT NULL DEFAULT '',
  run_id      bigint,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, path)
);
CREATE INDEX documents_by_module ON documents (business_id, module, updated_at DESC);

CREATE TABLE ideas (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  business_id bigint NOT NULL REFERENCES businesses (id) ON DELETE CASCADE,
  title       text NOT NULL,
  angle       text NOT NULL DEFAULT '',     -- the hook or the point of the post
  why         text NOT NULL DEFAULT '',     -- why Flash thinks it will work, with its evidence
  format      text NOT NULL DEFAULT 'carousel' CHECK (format IN ('single', 'carousel')),
  product     text NOT NULL DEFAULT '',     -- the product it features, if any
  source      text NOT NULL DEFAULT 'flash' CHECK (source IN ('flash', 'you')),
  status      text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'liked', 'used', 'dropped')),
  item_id     text,                         -- the post written from it
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ideas_by_business ON ideas (business_id, status, created_at DESC);

CREATE TABLE competitor_posts (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  business_id   bigint NOT NULL REFERENCES businesses (id) ON DELETE CASCADE,
  competitor_id bigint NOT NULL REFERENCES competitors (id) ON DELETE CASCADE,
  url           text NOT NULL,
  kind          text NOT NULL DEFAULT '',   -- photo | carousel | reel
  shows         text NOT NULL DEFAULT '',   -- what the post shows and says
  likes         integer,
  comments      integer,
  posted        text NOT NULL DEFAULT '',   -- as Instagram shows it ("3 days ago", "November 20")
  seen_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, url)
);
CREATE INDEX competitor_posts_by_competitor ON competitor_posts (competitor_id, seen_at DESC);

-- Down Migration
DROP TABLE competitor_posts;
DROP TABLE ideas;
DROP TABLE documents;
