-- Up Migration
-- Directory backlinks (2026-12-02): per-business preferences, submission kit, and per-directory status.
CREATE TABLE seo_backlink_settings (
  business_id bigint PRIMARY KEY REFERENCES businesses(id) ON DELETE CASCADE,
  daily_limit integer NOT NULL DEFAULT 3,
  allow_paid boolean NOT NULL DEFAULT false,
  submission_email text NOT NULL DEFAULT '',
  already_listed text NOT NULL DEFAULT '',
  materials jsonb NOT NULL DEFAULT '{}'::jsonb,
  paused boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE seo_backlinks (
  id bigserial PRIMARY KEY,
  business_id bigint NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  directory_id text NOT NULL,
  name text NOT NULL,
  domain text NOT NULL DEFAULT '',
  url text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT '',
  dr integer NOT NULL DEFAULT 0,
  link_type text NOT NULL DEFAULT 'unknown',
  pricing text NOT NULL DEFAULT 'unknown',
  status text NOT NULL DEFAULT 'pending',
  pricing_live text NOT NULL DEFAULT '',
  listing_url text NOT NULL DEFAULT '',
  backlink_live boolean NOT NULL DEFAULT false,
  badge_item_id text NOT NULL DEFAULT '',
  badge_snippet text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  fillable jsonb NOT NULL DEFAULT '{}'::jsonb,
  batch_date text NOT NULL DEFAULT '',
  relevance_score integer NOT NULL DEFAULT 0,
  last_run_id bigint,
  submitted_at timestamptz,
  checked_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, directory_id)
);

CREATE INDEX seo_backlinks_biz_status_idx ON seo_backlinks (business_id, status, dr DESC);
CREATE INDEX seo_backlinks_biz_batch_idx ON seo_backlinks (business_id, batch_date);

-- Down Migration
DROP TABLE IF EXISTS seo_backlinks;
DROP TABLE IF EXISTS seo_backlink_settings;
