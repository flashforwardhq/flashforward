-- Up Migration
-- Trust (E-E-A-T, 2026-11-30). What only the owner can give (who signs the articles, the author's name and bio, the
-- company's details, real reviews and figures) is asked in Ready for you, each question with Flash's recommendation,
-- and never invented. One row per question; the answer is also saved in Your business.
CREATE TABLE seo_trust (
  business_id bigint NOT NULL REFERENCES businesses (id) ON DELETE CASCADE,
  key text NOT NULL,
  question text NOT NULL,
  why text NOT NULL DEFAULT '',
  recommend text NOT NULL DEFAULT '',
  choices jsonb NOT NULL DEFAULT '[]',
  section text NOT NULL DEFAULT 'proof',
  answer text,
  asked_at timestamptz NOT NULL DEFAULT now(),
  answered_at timestamptz,
  PRIMARY KEY (business_id, key)
);
-- The monthly trust review's verdict: how strict to be for this business's topic, what outside sources say about it,
-- and its summary.
ALTER TABLE seo_sites ADD COLUMN trust jsonb NOT NULL DEFAULT '{}';

-- Down Migration
ALTER TABLE seo_sites DROP COLUMN trust;
DROP TABLE seo_trust;
