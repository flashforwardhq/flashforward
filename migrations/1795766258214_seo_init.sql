-- Up Migration
-- SEO & AEO, phase 1: the site, its pages and Search Console.
--   seo_sites      one row per business: the site, where its code is, how approved changes go out, the goals,
--                  and the setup checks (Claude in Chrome, debug Chrome, Keyword Planner)
--   seo_pages      every page Flash found (sitemap, the site's folder or its GitHub repo), with its source file
--   seo_gsc_daily  Search Console totals by day (by key; Chrome only reads totals)
--   seo_gsc_top    the top searches and pages from the last sync, replaced each time
CREATE TABLE seo_sites (
  business_id  bigint PRIMARY KEY REFERENCES businesses (id) ON DELETE CASCADE,
  url          text NOT NULL DEFAULT '',     -- https://example.com, no trailing slash
  platform     text NOT NULL DEFAULT '',     -- what it's built on, as Flash saw it: Astro, Next.js, WordPress, Shopify…
  host         text NOT NULL DEFAULT '',     -- where it's served from: Vercel, Netlify…
  source       text NOT NULL DEFAULT '' CHECK (source IN ('', 'folder', 'github')),
  folder       text NOT NULL DEFAULT '',     -- the site's git checkout on this computer
  repo         text NOT NULL DEFAULT '',     -- owner/name on GitHub
  branch       text NOT NULL DEFAULT '',     -- the branch that's live
  publish      text NOT NULL DEFAULT '' CHECK (publish IN ('', 'live', 'pr')),
  goals        jsonb NOT NULL DEFAULT '{}',  -- { market, lead, buyers }
  gsc_via      text NOT NULL DEFAULT '' CHECK (gsc_via IN ('', 'key', 'chrome')),
  gsc_property text NOT NULL DEFAULT '',     -- sc-domain:example.com or https://example.com/
  gsc_totals   jsonb NOT NULL DEFAULT '{}',  -- { clicks, impressions, ctr, position, days, from, to, via, at }
  checks       jsonb NOT NULL DEFAULT '{}',  -- { claude_chrome, debug_chrome, planner }: { ok, note, at }
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE seo_pages (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  business_id bigint NOT NULL REFERENCES businesses (id) ON DELETE CASCADE,
  url         text NOT NULL,
  path        text NOT NULL,                 -- /seo-services-in-india/
  file        text NOT NULL DEFAULT '',      -- its source file in the site's code, when Flash found one
  title       text NOT NULL DEFAULT '',
  status      integer,                       -- HTTP status when last fetched
  found_via   text NOT NULL DEFAULT 'sitemap' CHECK (found_via IN ('sitemap', 'folder', 'github', 'link')),
  seen_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, url)
);
CREATE INDEX seo_pages_by_business ON seo_pages (business_id, path);

CREATE TABLE seo_gsc_daily (
  business_id bigint NOT NULL REFERENCES businesses (id) ON DELETE CASCADE,
  day         date NOT NULL,
  clicks      integer NOT NULL DEFAULT 0,
  impressions integer NOT NULL DEFAULT 0,
  ctr         real NOT NULL DEFAULT 0,
  position    real NOT NULL DEFAULT 0,
  PRIMARY KEY (business_id, day)
);

CREATE TABLE seo_gsc_top (
  business_id bigint NOT NULL REFERENCES businesses (id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('query', 'page')),
  key         text NOT NULL,
  clicks      integer NOT NULL DEFAULT 0,
  impressions integer NOT NULL DEFAULT 0,
  ctr         real NOT NULL DEFAULT 0,
  position    real NOT NULL DEFAULT 0,
  via         text NOT NULL DEFAULT 'key' CHECK (via IN ('key', 'chrome')),
  fetched_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (business_id, kind, key)
);

-- Down Migration
DROP TABLE seo_gsc_top;
DROP TABLE seo_gsc_daily;
DROP TABLE seo_pages;
DROP TABLE seo_sites;
