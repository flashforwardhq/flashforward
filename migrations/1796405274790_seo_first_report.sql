-- Up Migration
-- The first report (SEO 1.5.0, lib/first-pass.ts, lib/first-report.ts). A new site runs every research step first, none
-- skipped, and Flash's first report decides the Game plan; until then the tasks the steps find are kept as 'noted'.
--   seo_sites.first_pass       'report' (new sites) or 'legacy' (every business that exists now: it keeps today's flow)
--   seo_sites.first_report_at  when the first report released the Game plan (null until then)
--   seo_sites.research_work    what research's own steps read, for the next one: { seeds, list, vols, serps, … }
--   seo_tasks.status 'noted'   a task written down during the first pass, waiting for the first report
--   seo_tasks.found_by         the step that found the task (audit, index_watch, review, research…)
-- Nothing is deleted: every existing business is marked legacy and nothing else changes for it.
ALTER TABLE seo_sites ADD COLUMN first_pass text NOT NULL DEFAULT 'report' CHECK (first_pass IN ('legacy', 'report'));
ALTER TABLE seo_sites ADD COLUMN first_report_at timestamptz;
ALTER TABLE seo_sites ADD COLUMN research_work jsonb NOT NULL DEFAULT '{}';
UPDATE seo_sites SET first_pass = 'legacy';
INSERT INTO seo_sites (business_id, first_pass) SELECT id, 'legacy' FROM businesses ON CONFLICT (business_id) DO NOTHING;
ALTER TABLE seo_tasks ADD COLUMN found_by text NOT NULL DEFAULT '';
ALTER TABLE seo_tasks DROP CONSTRAINT seo_tasks_status_check;
ALTER TABLE seo_tasks ADD CONSTRAINT seo_tasks_status_check CHECK (status IN ('noted', 'todo', 'doing', 'you', 'done', 'dropped'));

-- Down Migration
UPDATE seo_tasks SET status = 'todo' WHERE status = 'noted';
ALTER TABLE seo_tasks DROP CONSTRAINT seo_tasks_status_check;
ALTER TABLE seo_tasks ADD CONSTRAINT seo_tasks_status_check CHECK (status IN ('todo', 'doing', 'you', 'done', 'dropped'));
ALTER TABLE seo_tasks DROP COLUMN found_by;
ALTER TABLE seo_sites DROP COLUMN research_work;
ALTER TABLE seo_sites DROP COLUMN first_report_at;
ALTER TABLE seo_sites DROP COLUMN first_pass;
