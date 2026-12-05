-- Up Migration
-- Usage: one row per call FlashForward makes to a service that costs money or has a limit, so the Usage page can
-- show what each module, step and business uses. Shared by every module (src/usage.ts writes it).
--   service    claude | gemini | openrouter | instagram | imgbb
--   module     the tool or part of the app that asked: social, seo, business (setup), flash (chat), …
--   step       what it was doing: write_post, research, chat, read_site, …
--   units      what was counted for services billed per thing: pictures made, posts published, images hosted
--   cost_usd   what it costs or would cost: 'reported' by the service, 'estimated' from a price list, or 'free'.
--              For Claude on a subscription this is what the same work would cost on the API, not a bill.
CREATE TABLE usage (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at            timestamptz NOT NULL DEFAULT now(),
  business_id   bigint REFERENCES businesses (id) ON DELETE CASCADE,
  run_id        bigint,
  service       text NOT NULL,
  module        text NOT NULL DEFAULT '',
  step          text NOT NULL DEFAULT '',
  model         text NOT NULL DEFAULT '',
  ok            boolean NOT NULL DEFAULT true,
  input_tokens  integer NOT NULL DEFAULT 0,
  output_tokens integer NOT NULL DEFAULT 0,
  cache_read    integer NOT NULL DEFAULT 0,
  cache_write   integer NOT NULL DEFAULT 0,
  turns         integer NOT NULL DEFAULT 0,
  units         integer NOT NULL DEFAULT 0,
  ms            integer NOT NULL DEFAULT 0,
  cost_usd      numeric(12, 6) NOT NULL DEFAULT 0,
  cost_kind     text NOT NULL DEFAULT 'reported' CHECK (cost_kind IN ('reported', 'estimated', 'free'))
);
CREATE INDEX usage_by_time ON usage (at DESC);
CREATE INDEX usage_by_business ON usage (business_id, at DESC);

-- Down Migration
DROP TABLE usage;
