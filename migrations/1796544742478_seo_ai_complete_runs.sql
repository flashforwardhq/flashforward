-- Up Migration
-- SEO 1.2.0: an AI answers check counts once every question was asked on every site that didn't block us. Checks from
-- before 1.2.0 that did ask every question, but were marked "Stopped part-way" because FlashForward restarted before
-- they could record the end, are marked done: their answers are all saved, only the last write was refused.
UPDATE runs r
   SET status = 'done', error = '',
       ended_at = (SELECT max(a.at) FROM seo_ai_runs a WHERE a.run_id = r.id),
       summary = 'AI answers check: every question asked (its end wasn’t recorded, as FlashForward restarted; counted from SEO 1.2.0)',
       output = jsonb_set(jsonb_set(r.output, '{complete}', 'true'), '{blocked}', '{}')
 WHERE r.tool = 'seo' AND r.step = 'ai_check' AND r.status = 'failed' AND r.error LIKE 'Stopped part-way%'
   AND substring(r.output->'items'->0->>'text' from 'Asking (\d+) question') IS NOT NULL
   AND (SELECT count(*) FROM seo_ai_runs a WHERE a.run_id = r.id)
       >= 3 * substring(r.output->'items'->0->>'text' from 'Asking (\d+) question')::int
   AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(r.output->'items') x WHERE x->>'status' = 'run');

-- Down Migration
UPDATE runs SET status = 'failed', error = 'Stopped part-way (FlashForward was closed or crashed).', ended_at = NULL, summary = NULL,
       output = output - 'complete' - 'blocked'
 WHERE tool = 'seo' AND step = 'ai_check' AND summary LIKE 'AI answers check: every question asked (its end wasn’t recorded%';
