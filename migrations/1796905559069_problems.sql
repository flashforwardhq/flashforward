-- Up Migration
-- Errors the owner met in setup checks (with what FlashForward made of them: 'unknown' when it couldn't explain one),
-- and errors they asked Flash about (app 1.9.0, onboarding's safety net). Kept on this computer only: they go in
-- "Copy a report for support" (keys and emails removed) so the next release can explain them. Nothing is sent anywhere
-- by itself. The same error again only moves `last_at` and `times`.
CREATE TABLE problems (
  id          bigserial PRIMARY KEY,
  business_id bigint REFERENCES businesses (id) ON DELETE CASCADE,   -- none for app-wide ones (the Chrome check)
  place       text NOT NULL DEFAULT '',     -- where it showed: "Chrome check", "SEO & AEO · Check Chrome"…
  code        text NOT NULL DEFAULT '',     -- what the explainer made of it ('unknown' when it couldn't)
  message     text NOT NULL,
  asked       boolean NOT NULL DEFAULT false,   -- the owner pressed "Ask Flash about this"
  times       integer NOT NULL DEFAULT 1,
  first_at    timestamptz NOT NULL DEFAULT now(),
  last_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX problems_recent ON problems (last_at DESC);

-- Down Migration
DROP TABLE problems;
