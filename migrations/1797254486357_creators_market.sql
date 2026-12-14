-- Up Migration
-- Creators (HireCreators test): a creator turns a video or asset they made with their own agent and tools into a
-- style; a business orders that style and the creator's computer makes it for them. On one install for now: the
-- creator is one business, the buyer another (the relay between computers comes later).
CREATE TABLE creator_styles (
  id           bigserial PRIMARY KEY,
  business_id  bigint NOT NULL REFERENCES businesses (id) ON DELETE CASCADE,   -- the creator
  state        text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'listed', 'paused')),
  title        text NOT NULL DEFAULT '',
  line         text NOT NULL DEFAULT '',      -- one sentence: what it makes
  makes        text NOT NULL DEFAULT 'video', -- video | image | audio | other
  inputs       jsonb NOT NULL DEFAULT '[]',   -- [{ name, why, required }]: what it needs from a business
  tools        jsonb NOT NULL DEFAULT '[]',   -- [{ name, kind, note }]: tools, MCPs and APIs the workflow uses
  steps        jsonb NOT NULL DEFAULT '[]',   -- the workflow, in order (plain sentences)
  asks         jsonb NOT NULL DEFAULT '[]',   -- [{ when, question }]: where the creator decides
  autonomous   boolean NOT NULL DEFAULT false,-- runs without the creator
  est_cost_usd numeric,                       -- typical generation cost per order, as the session showed it
  price_inr    integer,                       -- what the creator charges per order
  delivery     text NOT NULL DEFAULT '',      -- "Usually within 6 hours"
  folder       text NOT NULL DEFAULT '',      -- in the creator's business folder: SKILL.md, source.md, sample
  sample       text NOT NULL DEFAULT '',      -- the sample output, relative to the creator's business folder
  source       text NOT NULL DEFAULT '',      -- the agent session it came from (path on this computer)
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX creator_styles_listed ON creator_styles (state, updated_at DESC);

CREATE TABLE creator_orders (
  id         bigserial PRIMARY KEY,
  style_id   bigint NOT NULL REFERENCES creator_styles (id) ON DELETE CASCADE,
  buyer_id   bigint NOT NULL REFERENCES businesses (id) ON DELETE CASCADE,
  state      text NOT NULL DEFAULT 'requested'
             CHECK (state IN ('requested', 'accepted', 'declined', 'working', 'waiting', 'preview', 'delivered', 'cancelled')),
  brief      text NOT NULL DEFAULT '',
  price_inr  integer,                         -- the style's price when it was ordered
  note       text NOT NULL DEFAULT '',        -- the creator's reply (why declined, when it'll be ready)
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX creator_orders_style ON creator_orders (style_id, created_at DESC);
CREATE INDEX creator_orders_buyer ON creator_orders (buyer_id, created_at DESC);

-- Down Migration
DROP TABLE creator_orders;
DROP TABLE creator_styles;
