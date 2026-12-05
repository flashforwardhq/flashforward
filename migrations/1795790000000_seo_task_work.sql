-- Up Migration
-- Phase 5: Flash works the Game plan. Each task gets a time Flash starts it (run_at); a task can wait on the owner
-- ('you': a question in Ready for you, or changes waiting for approval). Big tasks are worked a few pages per run (worked).
--   run_at  when Flash starts the task (set from the due date: Flash's working hours, a couple of hours apart)
--   ask     the question Flash asked the owner, and the answer: {q, why, section, answer, at}
--   worked  the pages Flash has drafted changes for so far
--   note    what happened last, in a line (shown on the Game plan)
ALTER TABLE seo_tasks ADD COLUMN run_at timestamptz;
ALTER TABLE seo_tasks ADD COLUMN ask jsonb;
ALTER TABLE seo_tasks ADD COLUMN worked jsonb NOT NULL DEFAULT '[]';
ALTER TABLE seo_tasks ADD COLUMN note text NOT NULL DEFAULT '';
ALTER TABLE seo_tasks DROP CONSTRAINT seo_tasks_status_check;
ALTER TABLE seo_tasks ADD CONSTRAINT seo_tasks_status_check CHECK (status IN ('todo', 'doing', 'you', 'done', 'dropped'));
CREATE INDEX seo_tasks_due_to_run ON seo_tasks (status, run_at);

-- Down Migration
DROP INDEX seo_tasks_due_to_run;
UPDATE seo_tasks SET status = 'doing' WHERE status = 'you';
ALTER TABLE seo_tasks DROP CONSTRAINT seo_tasks_status_check;
ALTER TABLE seo_tasks ADD CONSTRAINT seo_tasks_status_check CHECK (status IN ('todo', 'doing', 'done', 'dropped'));
ALTER TABLE seo_tasks DROP COLUMN note;
ALTER TABLE seo_tasks DROP COLUMN worked;
ALTER TABLE seo_tasks DROP COLUMN ask;
ALTER TABLE seo_tasks DROP COLUMN run_at;
