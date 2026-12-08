-- Up Migration
-- SEO 1.3.0: who skipped a directory. 'flash' = Flash found it couldn't list it (paid only while you list on free
-- directories only, submissions closed, not a directory for this business): that doesn't use up the day, so Flash offers
-- other directories for today. '' = you skipped it, or it was never skipped.
ALTER TABLE seo_backlinks ADD COLUMN skipped_by text NOT NULL DEFAULT '';
UPDATE seo_backlinks SET skipped_by = 'flash' WHERE status = 'skipped' AND notes LIKE 'Paid only (%';
-- Batches approved before 1.3.0 get their outcome in History, without an update in Ready for you about old days.
UPDATE items SET payload = payload || '{"quiet": true}'::jsonb
 WHERE kind = 'backlink_batch' AND status <> 'ready' AND coalesce(payload->>'batchDate', '') < '2026-12-06';

-- Down Migration
UPDATE items SET payload = payload - 'quiet' WHERE kind = 'backlink_batch';
ALTER TABLE seo_backlinks DROP COLUMN skipped_by;
