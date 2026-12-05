-- Up Migration
-- Loop settings per business (2026-12-02, src/loop-settings.ts). Quiet hours were one app-wide value; now each business
-- has its own, with a time zone. Every business gets today's app-wide hours (or the default 22:00–07:00), and the
-- app-wide value goes. An index helps the loop find which business ran least recently (turns by business).
UPDATE businesses b
   SET settings = b.settings || jsonb_build_object('quiet', jsonb_build_object(
         'on', true,
         'from', coalesce((SELECT s.value->>'from' FROM settings s WHERE s.key = 'quiet'), '22:00'),
         'to',   coalesce((SELECT s.value->>'to'   FROM settings s WHERE s.key = 'quiet'), '07:00')))
 WHERE NOT b.settings ? 'quiet';
DELETE FROM settings WHERE key = 'quiet';
CREATE INDEX runs_business_started ON runs (business_id, started_at DESC);

-- Down Migration
DROP INDEX runs_business_started;
INSERT INTO settings (key, value)
SELECT 'quiet', jsonb_build_object('from', b.settings->'quiet'->>'from', 'to', b.settings->'quiet'->>'to')
  FROM businesses b WHERE b.settings ? 'quiet' ORDER BY b.id LIMIT 1
ON CONFLICT (key) DO NOTHING;
UPDATE businesses SET settings = settings - 'quiet' - 'tz' - 'dailyLimit';
