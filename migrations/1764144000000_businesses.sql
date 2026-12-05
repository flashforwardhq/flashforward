-- Up Migration
-- More than one business. Each business has its own Your business facts, Ready for you, connectors,
-- Flash chats and runs. `settings` keeps only what is shared (quiet hours, which business is open).
-- Rows that already exist move to one business made from the old `business` setting, so nothing is lost.

CREATE TABLE businesses (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name       text NOT NULL DEFAULT '',
  site       text NOT NULL DEFAULT '',
  line       text NOT NULL DEFAULT '',          -- one line about the business, from Flash's read of the site
  settings   jsonb NOT NULL DEFAULT '{}',       -- level, paused, ask, tools (on/off per tool)
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO businesses (name, site, settings)
SELECT coalesce(b->>'name', 'My business'), coalesce(b->>'site', ''),
       jsonb_strip_nulls(jsonb_build_object(
         'level',  (SELECT value FROM settings WHERE key = 'level'),
         'paused', (SELECT value FROM settings WHERE key = 'paused'),
         'ask',    (SELECT value FROM settings WHERE key = 'ask')))
FROM (SELECT (SELECT value FROM settings WHERE key = 'business') AS b) s
WHERE EXISTS (SELECT 1 FROM facts) OR EXISTS (SELECT 1 FROM items) OR EXISTS (SELECT 1 FROM tasks) OR EXISTS (SELECT 1 FROM connectors);

DELETE FROM settings WHERE key IN ('business', 'level', 'paused', 'ask');

ALTER TABLE facts      ADD COLUMN business_id bigint REFERENCES businesses (id) ON DELETE CASCADE;
ALTER TABLE items      ADD COLUMN business_id bigint REFERENCES businesses (id) ON DELETE CASCADE;
ALTER TABLE tasks      ADD COLUMN business_id bigint REFERENCES businesses (id) ON DELETE CASCADE;
ALTER TABLE connectors ADD COLUMN business_id bigint REFERENCES businesses (id) ON DELETE CASCADE;
-- Runs can belong to no business (e.g. the daily agent CLI check).
ALTER TABLE runs       ADD COLUMN business_id bigint REFERENCES businesses (id) ON DELETE CASCADE;

UPDATE facts      SET business_id = (SELECT min(id) FROM businesses);
UPDATE items      SET business_id = (SELECT min(id) FROM businesses);
UPDATE tasks      SET business_id = (SELECT min(id) FROM businesses);
UPDATE connectors SET business_id = (SELECT min(id) FROM businesses);

ALTER TABLE facts      ALTER COLUMN business_id SET NOT NULL;
ALTER TABLE items      ALTER COLUMN business_id SET NOT NULL;
ALTER TABLE tasks      ALTER COLUMN business_id SET NOT NULL;
ALTER TABLE connectors ALTER COLUMN business_id SET NOT NULL;

-- A connector is per business: two businesses can each have their own Instagram.
ALTER TABLE connectors DROP CONSTRAINT connectors_pkey;
ALTER TABLE connectors ADD PRIMARY KEY (business_id, id);

DROP INDEX facts_by_section;
CREATE INDEX facts_by_business ON facts (business_id, section, position);
DROP INDEX items_by_status;
CREATE INDEX items_by_business ON items (business_id, status, created_at DESC);
CREATE INDEX tasks_by_business ON tasks (business_id, position);
CREATE INDEX runs_by_business ON runs (business_id, created_at DESC);

-- Flash chats, so a conversation survives a reload. `msgs` is the dashboard's message list.
CREATE TABLE chats (
  id          text PRIMARY KEY,
  business_id bigint NOT NULL REFERENCES businesses (id) ON DELETE CASCADE,
  title       text NOT NULL DEFAULT 'New chat',
  msgs        jsonb NOT NULL DEFAULT '[]',
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX chats_by_business ON chats (business_id, updated_at DESC);

-- Down Migration
-- The first business's name, site and settings go back to `settings`, as before.
INSERT INTO settings (key, value)
SELECT k, v FROM (
  SELECT 'business' AS k, jsonb_build_object('name', name, 'site', site) AS v FROM businesses WHERE id = (SELECT min(id) FROM businesses)
  UNION ALL SELECT key, value FROM businesses, jsonb_each(settings)
   WHERE id = (SELECT min(id) FROM businesses) AND key IN ('level', 'paused', 'ask')
) x
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;
DELETE FROM settings WHERE key = 'current_business';
DROP TABLE chats;
DROP INDEX runs_by_business;
DROP INDEX tasks_by_business;
DROP INDEX items_by_business;
CREATE INDEX items_by_status ON items (status, created_at DESC);
DROP INDEX facts_by_business;
CREATE INDEX facts_by_section ON facts (section, position);
ALTER TABLE connectors DROP CONSTRAINT connectors_pkey;
DELETE FROM connectors c USING connectors d WHERE c.id = d.id AND c.business_id > d.business_id;
ALTER TABLE connectors ADD PRIMARY KEY (id);
ALTER TABLE runs DROP COLUMN business_id;
ALTER TABLE connectors DROP COLUMN business_id;
ALTER TABLE tasks DROP COLUMN business_id;
ALTER TABLE items DROP COLUMN business_id;
ALTER TABLE facts DROP COLUMN business_id;
DROP TABLE businesses;
