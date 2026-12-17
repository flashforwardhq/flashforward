-- Up Migration
ALTER TABLE seo_tasks ADD COLUMN replied_at timestamptz, ADD COLUMN previous_slot timestamptz;

-- Only untouched, future automatic bookings. A hold, decision or prior attempt owns its time.
UPDATE seo_tasks t SET previous_slot = run_at, run_at = NULL
WHERE status = 'todo' AND run_at > now() AND ask IS NULL AND worked = '[]' AND feedback = '[]'
  AND (coalesce(note, '') IN ('', 'From the first report') OR note LIKE 'From the first report: %')
  AND check_id NOT LIKE 'followup:%' AND check_id NOT LIKE 'backlinks:%'
  AND NOT EXISTS (SELECT 1 FROM runs r WHERE r.business_id=t.business_id AND r.tool='seo'
    AND r.step='work_task' AND r.input->>'task'=t.id::text);

-- Down Migration
UPDATE seo_tasks SET run_at = previous_slot WHERE previous_slot IS NOT NULL AND status='todo'
  AND replied_at IS NULL AND ask IS NULL AND worked='[]' AND feedback='[]'
  AND (coalesce(note, '') IN ('', 'From the first report') OR note LIKE 'From the first report: %');
ALTER TABLE seo_tasks DROP COLUMN previous_slot, DROP COLUMN replied_at;
