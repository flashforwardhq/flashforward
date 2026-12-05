// Is each target search moving? (SEO 1.5.0, the owner's rule of 2026-12-04.) For every target search with its page, plain
// code compares the last 28 days with the 28 before, from Search Console (the search's impressions and average place),
// and Flash's own Google ranking watch when Search Console has too little. The verdict:
//   protect    average place in the top 5: the page is left as it is (no content change; a broken page may still be
//              fixed, and a change that made things worse undone). It counts as below the top 5 again if it falls out
//              of the top 5 or its impressions fall 30% or more.
//   improving  place better by at least 1, or impressions up at least 10%: it's climbing, so it isn't disturbed.
//   stuck      below the top 5 and neither moved (or there's no earlier month yet, or no data at all): a task is
//              required, in the weekly review and the first report. What to change is Claude's call, from the brief
//              (intent, what the top pages have), the guides, links into the page and its structure; not whether.
//   dropped    in the top 5 but impressions fell 30% or more: treated like stuck.
//   waiting    the page changed in the last 30 days (or a change waits for the owner): the day-30 verdict judges it;
//              or it's a new page Flash published under 60 days ago (lib/stage.ts): new pages need time to rank.
// Same numbers, same verdict: no Claude here.
import { q } from '../../../src/db.ts';

import { PROTECT_TOP, judge, windows, type Trend, type Window } from './trend.ts';
export { PROTECT_TOP, MIN_IMPRESSIONS, NEW_PAGE_GRACE_DAYS, judge, windows } from './trend.ts';
const norm = (p: string) => { try { p = new URL(p, 'https://x.invalid').pathname; } catch { /* a path already */ } return p.replace(/\/+$/, '') || '/'; };

/** Every target search with an existing page: its numbers and verdict. `waiting`: pages in their 30 days after a change. */
export async function targetTrends(bid: number, waiting: (page: string) => boolean = () => false) {
  const targets = await q(`SELECT keyword, page FROM seo_keywords WHERE business_id = $1 AND status = 'target' AND page LIKE '/%'`, [bid]);
  if (!targets.length) return [];
  const keys = targets.map((t: any) => String(t.keyword).toLowerCase());
  const weekly = await q(`SELECT lower(key) AS key, to_char(week, 'YYYY-MM-DD') AS week, days, impressions, clicks, position FROM seo_gsc_weekly
                          WHERE business_id = $1 AND kind = 'query' AND lower(key) = ANY($2) AND week > now() - interval '70 days'`, [bid, keys]);
  const top = await q(`SELECT kind, lower(key) AS key, impressions, clicks, position FROM seo_gsc_top WHERE business_id = $1 AND kind IN ('query', 'query90') AND lower(key) = ANY($2)`, [bid, keys]);
  const ranks = await q(`SELECT keyword, position, week FROM seo_ranks WHERE business_id = $1 AND source = 'google' AND keyword = ANY($2) AND week > now() - interval '35 days' ORDER BY week`, [bid, targets.map((t: any) => t.keyword)]);
  // New pages Flash published: not judged before day 60 (lib/stage.ts).
  const fresh = await q(`SELECT page, extract(epoch FROM now() - min(live_at)) / 86400 AS days FROM seo_page_changes
                         WHERE business_id = $1 AND new_page AND verdict IS DISTINCT FROM 'undone' GROUP BY page`, [bid]);
  const age = new Map<string, number>(fresh.map((r: any) => [norm(r.page), Number(r.days)]));
  const win = (r: any): Window | null => r ? { impressions: Number(r.impressions), clicks: Number(r.clicks), position: Number(r.position) || null } : null;
  return targets.map((t: any) => {
    const k = String(t.keyword).toLowerCase();
    const wins = windows(weekly.filter((r: any) => r.key === k), win(top.find((r: any) => r.kind === 'query' && r.key === k)), win(top.find((r: any) => r.kind === 'query90' && r.key === k)));
    const rs = ranks.filter((r: any) => r.keyword === t.keyword);
    const google = rs.length ? { first: rs[0].position == null ? null : Number(rs[0].position), last: rs[rs.length - 1].position == null ? null : Number(rs[rs.length - 1].position), weeks: rs.length } : null;
    const trend: Trend = { ...wins, google };
    const page = norm(t.page);
    return { search: t.keyword, page, ...trend, ...judge(trend, waiting(page), age.get(page) ?? null) };
  });
}

/** Pages left as they are: a target search of theirs is in the top 5 (and didn't drop). */
export function protectedPages(trends: Awaited<ReturnType<typeof targetTrends>>) {
  const out = new Map<string, string>();
  for (const t of trends) if (t.verdict === 'protect' && !out.has(t.page)) out.set(t.page, `ranks in the top ${PROTECT_TOP} for “${t.search}” (${t.why.split(':')[0]}): left as it is`);
  return out;
}
