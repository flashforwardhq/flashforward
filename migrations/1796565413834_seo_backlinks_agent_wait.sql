-- Up Migration
-- SEO 1.3.0: when the owner's agent (Codex, Claude Code, Antigravity) runs out of its plan's usage, directory
-- submissions wait until the time it gave instead of counting a failed try for each directory. The wait is per business.
ALTER TABLE seo_backlink_settings ADD COLUMN agent_wait_until timestamptz;
ALTER TABLE seo_backlink_settings ADD COLUMN agent_wait_note text NOT NULL DEFAULT '';
-- 6 Dec: Codex hit its usage limit (resets 10:08 PM IST) and run 290 counted a failed try for each directory. Give the
-- try back and let them go once the limit resets.
UPDATE seo_backlink_settings s SET agent_wait_until = '2026-12-06T22:08:00+05:30', agent_wait_note = 'Codex hit its usage limit'
 WHERE now() < '2026-12-06T22:08:00+05:30'
   AND EXISTS (SELECT 1 FROM seo_backlinks b WHERE b.business_id = s.business_id AND b.status = 'retry' AND b.notes LIKE '%hit your usage limit%');
UPDATE seo_backlinks SET status = 'queued', attempts = greatest(attempts - 1, 0), updated_at = now(),
       notes = 'Not tried yet: Codex hit its usage limit. Flash tries it once the limit resets, without using a try.'
 WHERE status = 'retry' AND notes LIKE '%hit your usage limit%';

-- Down Migration
-- The directories given their try back stay as they are (queued).
ALTER TABLE seo_backlink_settings DROP COLUMN agent_wait_note;
ALTER TABLE seo_backlink_settings DROP COLUMN agent_wait_until;
