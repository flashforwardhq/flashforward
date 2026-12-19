// The existing research limit controls target selection. Check actual drafts here too, including pages
// discovered during other work. The business has one long job at a time and work.ts serializes page saves.
import { q } from '../../../src/db.ts';
import { businessLoop, startOfDay } from '../../../src/loop-settings.ts';
import { stageOf } from './store.ts';

const DAY = 86_400_000;
const pathOf = (page: string) => page.replace(/\/+$/, '') || '/';

export async function pageLimit(bid: number, task: number, page?: string) {
  const [{ settings }] = await q('SELECT settings FROM businesses WHERE id=$1', [bid]);
  const { tz } = businessLoop(settings);
  const today = startOfDay(tz);
  const rows = await q(`SELECT payload->>'seoTask' AS task, payload->>'page' AS page, min(created_at) AS first_at
    FROM items WHERE business_id=$1 AND tool='seo' AND kind='fix' AND payload->>'label'='New page'
      AND payload->'changes' @> '[{"create":true}]'::jsonb
    GROUP BY 1,2 ORDER BY first_at DESC`, [bid]);
  if (rows.some(r => Number(r.task) === task && (page === undefined || pathOf(r.page) === pathOf(page)))) return null;
  const monthly = (await stageOf(bid)).newPages;
  const tomorrow = startOfDay(tz, new Date(+today + 36 * 3600000));
  if (monthly === 0) return { until: tomorrow, note: 'New pages are turned off in SEO settings' };
  const oldest = rows[monthly - 1]?.first_at;
  if (oldest && +oldest + 30 * DAY > Date.now()) {
    return { until: new Date(+oldest + 30 * DAY), note: 'Monthly new page limit reached' };
  }
  if (rows.filter(r => r.first_at >= today).length >= 2) return { until: tomorrow, note: 'Two new pages drafted today' };
  return null;
}
