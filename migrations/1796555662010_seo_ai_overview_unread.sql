-- Up Migration
-- SEO 1.2.0: from 5 Dec to 6 Dec 2026 the script debug Chrome runs to read Google's results didn't parse (a "\n"
-- written once in modules/seo/lib/engines.ts), so every AI Overview read came back empty and was saved as
-- "No AI Overview shown". Those weren't answers: mark them failed, which leaves them out of the numbers (the owner's
-- rule of 2026-12-06), and say why. Only debug Chrome reads in those two days that saw nothing.
UPDATE seo_ai_runs
   SET failed = true,
       error = 'Google’s page couldn’t be read (a bug in FlashForward, fixed in SEO 1.2.0)'
 WHERE engine = 'ai_overview' AND source = 'debug_chrome' AND NOT answered
   AND error = 'No AI Overview shown'
   AND at >= '2026-12-05 00:00+05:30' AND at < '2026-12-07 00:00+05:30';

-- Down Migration
UPDATE seo_ai_runs
   SET failed = false, error = 'No AI Overview shown'
 WHERE engine = 'ai_overview' AND error = 'Google’s page couldn’t be read (a bug in FlashForward, fixed in SEO 1.2.0)';
