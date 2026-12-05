-- Up Migration
-- Social posts: every post has a purpose, an idea serves it, a style carries it.
--
--   ideas            + purpose (what the post is for) and ending (its second purpose, the call to action),
--                      + the research findings it came from
--   social_slots     the calendar: a day and time with a purpose, planned 4 weeks ahead from the Plan;
--                    an idea joins it about a week ahead, the post (an item) the day before
--   social_notes     research Flash keeps for the loop: dated moments, what buyers say, what competitors do,
--                    what our own results show
--   social_metrics   how each posted post did, read from Instagram 48 hours and 7 days after it went up

ALTER TABLE ideas
  ADD COLUMN purpose text NOT NULL DEFAULT '' CHECK (purpose IN ('', 'entertain', 'connect', 'show', 'prove', 'teach', 'sell')),
  ADD COLUMN ending  text NOT NULL DEFAULT '' CHECK (ending IN ('', 'sell', 'connect', 'show')),
  ADD COLUMN notes   bigint[] NOT NULL DEFAULT '{}';

CREATE TABLE social_slots (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  business_id bigint NOT NULL REFERENCES businesses (id) ON DELETE CASCADE,
  day         date NOT NULL,
  at          text NOT NULL DEFAULT '19:30',      -- local time, HH:MM
  purpose     text NOT NULL CHECK (purpose IN ('entertain', 'connect', 'show', 'prove', 'teach', 'sell')),
  ending      text NOT NULL DEFAULT '' CHECK (ending IN ('', 'sell', 'connect', 'show')),
  state       text NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'idea', 'made', 'skipped')),
  source      text NOT NULL DEFAULT 'plan' CHECK (source IN ('plan', 'you')),
  idea_id     bigint REFERENCES ideas (id) ON DELETE SET NULL,
  item_id     text,                               -- the post made for it (items.id)
  note        text NOT NULL DEFAULT '',           -- e.g. the moment it's for
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX social_slots_by_day ON social_slots (business_id, day);

CREATE TABLE social_notes (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  business_id bigint NOT NULL REFERENCES businesses (id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('moment', 'voice', 'competitor', 'trend', 'result')),
  text        text NOT NULL,
  evidence    text NOT NULL DEFAULT '',           -- a link or a short quote
  purpose     text NOT NULL DEFAULT '' CHECK (purpose IN ('', 'entertain', 'connect', 'show', 'prove', 'teach', 'sell')),
  day         date,                               -- for a moment: the date it's about
  week        text NOT NULL DEFAULT '',           -- the ISO week it was found, e.g. 2026-W48
  status      text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'used', 'dropped')),
  run_id      bigint,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX social_notes_by_business ON social_notes (business_id, created_at DESC);
CREATE UNIQUE INDEX social_notes_once ON social_notes (business_id, kind, md5(text));

CREATE TABLE social_metrics (
  business_id  bigint NOT NULL REFERENCES businesses (id) ON DELETE CASCADE,
  item_id      text NOT NULL,
  at           text NOT NULL CHECK (at IN ('48h', '7d')),
  taken_at     timestamptz NOT NULL DEFAULT now(),
  reach        integer,
  views        integer,
  likes        integer,
  comments     integer,
  saves        integer,
  shares       integer,
  error        text NOT NULL DEFAULT '',
  PRIMARY KEY (business_id, item_id, at)
);

-- Down Migration
DROP TABLE social_metrics;
DROP TABLE social_notes;
DROP TABLE social_slots;
ALTER TABLE ideas DROP COLUMN notes, DROP COLUMN ending, DROP COLUMN purpose;
