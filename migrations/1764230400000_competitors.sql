-- Up Migration
-- Competitors of each business. Flash finds them on the web (task "Find your competitors"), you keep the
-- right ones and add your own. Social posts will study what the kept ones post.
--   status: found (Flash proposed it, not reviewed yet) · kept (you confirmed it) · added (you added it) · dropped (not a competitor)
CREATE TABLE competitors (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  business_id bigint NOT NULL REFERENCES businesses (id) ON DELETE CASCADE,
  name        text NOT NULL,
  site        text NOT NULL DEFAULT '',
  instagram   text NOT NULL DEFAULT '',
  why         text NOT NULL DEFAULT '',     -- why Flash thinks buyers compare you with them
  status      text NOT NULL DEFAULT 'found' CHECK (status IN ('found', 'kept', 'added', 'dropped')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX competitors_by_business ON competitors (business_id, status);
-- The same competitor isn't proposed twice for a business.
CREATE UNIQUE INDEX competitors_unique ON competitors (business_id, lower(coalesce(nullif(site, ''), name)));

-- Down Migration
DROP TABLE competitors;
