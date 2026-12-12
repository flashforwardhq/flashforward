// Ranking watch: where the business ranks on Google for each target search, week by week. Plain code, no Claude.
//   Search Console  the average position Google reports for the search over the last 7 days (28 when 7 has none), with
//                   clicks and impressions: free, what Google itself measured.
//   Google          the first page read logged out (debug Chrome, free, slowly like a person; or DataForSEO / treg when
//                   connected): where the site actually shows today, and which of its pages.
// One row per search, week and source (seo_ranks). The Keywords tab shows the position, the change from last week and
// the weeks before; the run's summary names the big movers, so History says what moved.
import type { StepContext } from '../../../src/tools/types.ts';
import { q } from '../../../src/db.ts';
import * as S from './store.ts';
import { targetTrends } from './stuck.ts';
import * as data from './data.ts';
import * as dbg from './debug-chrome.ts';
import * as robot from './robot.ts';
import * as gp from './google-pause.ts';
import { chainStart, carryLater, carriedText } from './carry.ts';

/** The Monday of this week, YYYY-MM-DD (local time). */
export function weekOf(d = new Date()) { const x = new Date(d); x.setHours(12, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x.toISOString().slice(0, 10); }
const pause = (ms: number, signal: AbortSignal) => new Promise<void>((ok) => { const t = setTimeout(ok, ms); signal.addEventListener('abort', () => { clearTimeout(t); ok(); }, { once: true }); });
const hostOf = (u: string) => { try { return new URL(u.startsWith('http') ? u : `https://${u}`).hostname.replace(/^www\./, ''); } catch { return ''; } };

async function save(bid: number, r: { keyword: string; week: string; source: 'gsc' | 'google'; position: number | null; url?: string; clicks?: number | null; impressions?: number | null; via: string; top?: { pos: number; domain: string; url: string; title: string }[]; ai?: string[] }) {
  await q(`INSERT INTO seo_ranks (business_id, keyword, week, source, position, url, clicks, impressions, via, top, ai_links) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
           ON CONFLICT (business_id, keyword, week, source) DO UPDATE SET position = EXCLUDED.position, url = EXCLUDED.url, clicks = EXCLUDED.clicks,
             impressions = EXCLUDED.impressions, via = EXCLUDED.via, top = EXCLUDED.top, ai_links = EXCLUDED.ai_links, at = now()`,
  [bid, r.keyword, r.week, r.source, r.position, r.url ?? '', r.clicks ?? null, r.impressions ?? null, r.via, JSON.stringify(r.top ?? []), JSON.stringify(r.ai ?? [])]);
}

/** The most searches debug Chrome reads on Google in one week (the step's time limit, and Google's patience). */
export const CHROME_READS = 25;
/**
 * Which targets debug Chrome reads this week, most needed first: never read or not read in 2 weeks, then new pages
 * (their first 60 days), then targets not moving, then those at places 4–15 (near the top 5, or just out of it),
 * then the rest, the longest unread first.
 */
export async function readOrder(bid: number, targets: string[], week: string, n = CHROME_READS) {
  if (targets.length <= n) return targets;
  const last = new Map((await q(`SELECT keyword, max(week)::text AS week, (array_agg(position ORDER BY week DESC))[1] AS pos FROM seo_ranks
                                 WHERE business_id = $1 AND source = 'google' AND keyword = ANY($2) GROUP BY keyword`, [bid, targets])).map((r: any) => [r.keyword, r]));
  const fresh = new Set((await q(`SELECT k.keyword FROM seo_keywords k JOIN seo_page_changes c ON c.business_id = k.business_id AND c.new_page
                                   AND rtrim(c.page, '/') = rtrim(k.page, '/') AND c.live_at > now() - interval '60 days'
                                   WHERE k.business_id = $1 AND k.status = 'target'`, [bid])).map((r: any) => r.keyword));
  const stuck = new Set((await targetTrends(bid)).filter((t: any) => t.verdict === 'stuck' || t.verdict === 'dropped').map((t: any) => String(t.search)));
  const twoWeeks = new Date(new Date(week).getTime() - 14 * 864e5).toISOString().slice(0, 10);
  const rank = (k: string) => {
    const l: any = last.get(k);
    if (!l || l.week < twoWeeks) return 0;
    if (fresh.has(k)) return 1;
    if (stuck.has(k)) return 2;
    if (l.pos != null && l.pos >= 4 && l.pos <= 15) return 3;
    return 4;
  };
  return [...targets].sort((a, b) => rank(a) - rank(b) || String((last.get(a) as any)?.week ?? '').localeCompare(String((last.get(b) as any)?.week ?? ''))).slice(0, n);
}

export async function runRankWatch(ctx: StepContext) {
  const bid = ctx.business!;
  const out: any = { items: [] };
  const note = (text: string) => { out.items.push({ k: 'note', text }); ctx.progress(out); };
  const site = await S.getSite(bid);
  const targets: string[] = (await S.keywords(bid)).filter((k: any) => k.status === 'target').map((k: any) => k.keyword);
  if (!targets.length) return { summary: 'No target searches yet: nothing to watch', output: out };
  const week = weekOf(), host = hostOf(site.url);

  // 1. Search Console: what Google reported, from the last read (by key daily, or Export in Chrome weekly).
  const g = await S.gscData(bid);
  const g7 = new Map(g.queries7.map((x: any) => [String(x.key).toLowerCase(), x]));
  const g28 = new Map(g.queriesAll.map((x: any) => [String(x.key).toLowerCase(), x]));
  let fromGsc = 0;
  if (site.gsc_property) for (const k of targets) {
    const x: any = g7.get(k) ?? g28.get(k);
    await save(bid, { keyword: k, week, source: 'gsc', position: x?.position ? Math.round(x.position * 10) / 10 : null, clicks: x?.clicks ?? 0, impressions: x?.impressions ?? 0, via: site.gsc_via });
    if (x) fromGsc++;
  }
  note(site.gsc_property ? `Search Console has ${fromGsc} of ${targets.length} target searches` : 'Search Console isn’t connected: only Google’s results this time');

  // 2. Google's first page, logged out.
  const src = await data.connected(bid);
  let via: data.Source | null = src.dataforseo ? 'dataforseo' : src.treg ? 'treg' : src.debug_chrome ? 'debug_chrome' : null;
  // A new site's first pass (1.16.0): Google has to be read, so Flash starts Debug Chrome itself, and reading nothing
  // fails the step with why (the competitor study and the first report need who ranks).
  const firstPass = site.first_pass === 'report' && !site.first_report_at;
  if (!via && firstPass) { note('Starting Debug Chrome to read Google'); via = 'debug_chrome'; }
  let read = 0, found = 0, lastError = '', planned = 0, robotAsked = false, already = 0, paced: Date | null = null;
  if (via && host) {
    if (via === 'debug_chrome') await dbg.launch();
    const m = data.marketOf(site.goals?.market);
    // Debug Chrome reads Google slowly, like a person (about 35 s a search), so it reads at most CHROME_READS a week,
    // most needed first; the rest are read next week. A paid source reads every target every week.
    const list0 = via === 'debug_chrome' ? await readOrder(bid, targets, week) : targets;
    planned = list0.length;
    // Carrying on (1.17.0): the searches this piece of work already read (since the chain started; in the first pass,
    // any this week) aren't read again. lib/carry.ts.
    const carrying = !!(ctx.input as any)?.carry;
    const since = carrying ? await chainStart(ctx) : null;
    const have = carrying || firstPass ? new Set((await q(`SELECT keyword FROM seo_ranks WHERE business_id = $1 AND week = $2 AND source = 'google' AND ($3::timestamptz IS NULL OR at >= $3)`,
      [bid, week, since])).map((r: any) => String(r.keyword))) : new Set<string>();
    const list = list0.filter((k) => !have.has(k));
    already = planned - list.length;
    if (already) note(`${already} of ${planned} searches were already read: reading the ${list.length} left`);
    note(`Reading Google for ${list.length}${list.length < targets.length ? ` of ${targets.length}` : ''} searches through ${data.SOURCE_NAME[via]}${via === 'debug_chrome' ? `, slowly, like a person${list.length < targets.length ? ' (new pages, targets not moving and those near the top 5 first; the rest next week)' : ''}` : ''}`);
    for (const [i, k] of list.entries()) {
      if (ctx.signal.aborted) break;
      try {
        const r = await data.serp(bid, k, m, { source: via });
        const mine = r.results.find((x) => x.domain === host || x.domain.endsWith(`.${host}`));
        // Who ranks, not only us (phase 7): the weekly review sees who's new above us; the competitor study reads them.
        const top = r.results.slice(0, 10).map((x: any) => ({ pos: x.pos, domain: x.domain, url: x.url, title: String(x.title ?? '').slice(0, 160) }));
        await save(bid, { keyword: k, week, source: 'google', position: mine?.pos ?? null, url: mine?.url ?? '', via, top, ai: (r.ai?.links ?? []).slice(0, 15) });
        read++; if (mine) found++;
      } catch (e: any) {
        if (gp.isPace(e)) { paced = (e as any).until ?? (await gp.paceUntil()) ?? new Date(Date.now() + 10 * 60_000); break; } // the pace (1.17.0)
        lastError = String(e.message).slice(0, 200);
        note(`${k}: ${String(e.message).slice(0, 120)}`);
        if (/instead of results|captcha|unusual traffic|bot check|refusing Debug Chrome/i.test(e.message)) { // Google wants a person: stop, and ask the owner (1.7.0)
          if (via === 'debug_chrome' && robot.isRobot(e.message)) { await robot.raiseRobot(bid, 'google', ctx.run); robotAsked = true; note('Google showed a robot check: Flash asks you to solve it (a task in Ready for you), then carries on'); }
          break;
        }
      }
      if (via === 'debug_chrome' && i < list.length - 1) await pause(20_000 + Math.random() * 15_000, ctx.signal);
    }
  } else note('No way to read Google yet (open debug Chrome on Setup, or connect DataForSEO / treg)');
  // Google's pace (1.17.0): what was read is kept, and the same step carries on when the next page is free.
  if (paced && !ctx.signal.aborted && !robotAsked) {
    const carried = await carryLater(ctx, 'rank_watch', paced);
    const summary = carriedText(`Ranking watch: ${read + already} of ${planned} searches read`, paced);
    note(summary);
    return { summary, output: { ...out, week, read, already, found, fromGsc, carried } };
  }
  if (firstPass && !read && !already && !ctx.signal.aborted)
    throw new Error(robotAsked ? robot.waitMessage('google')
      : `Google couldn’t be read for any target search${lastError ? ` (${lastError})` : ''}. Open Debug Chrome on SEO & AEO → Setup and check it shows Google, then press Try again.`);
  // The first pass reads every search (1.17.0, owner's call 2026-12-12; 1.16.2 failed it below half): the competitor
  // study and the first report need who ranks for all of them. What was read is kept; the step carries on with the
  // rest (after a robot check, once the owner has solved it).
  const short = firstPass && !ctx.signal.aborted ? missingRead(read + already, planned, lastError, robotAsked) : '';
  if (short) throw new Error(short);

  const moves = await movers(bid, week);
  // Carried on (1.17.0): the searches earlier runs of this piece of work read count too.
  if (already) { read += already; found = Number((await q(`SELECT count(*)::int AS n FROM seo_ranks WHERE business_id = $1 AND week = $2 AND source = 'google' AND position IS NOT NULL`, [bid, week]))[0]?.n ?? found); }
  const summary = `Ranking watch: ${read ? `in Google's top 20 for ${found} of ${read} searches` : 'Google not read'}${site.gsc_property ? `, Search Console has ${fromGsc}` : ''}${moves.length ? ` · ${moves.slice(0, 3).map((x) => x.text).join('; ')}` : ''}`;
  return { summary, output: { ...out, week, read, found, fromGsc, moves } };
}

/** In the first pass, any target search not read is a Ranking watch that isn't done yet (1.17.0; 1.16.2: less than
 *  half): why, and what happens next. A robot check says so in the words lib/robot.ts → WAIT_RE knows. */
export function missingRead(read: number, planned: number, lastError = '', robotAsked = false): string {
  if (!read || read >= planned) return '';
  if (robotAsked) return `${robot.waitMessage('google')} Google was read for ${read} of ${planned} target searches so far; they’re kept.`;
  return `Google was read for ${read} of ${planned} target searches${lastError ? ` (${lastError})` : ''}. The ${read} read are kept; `
    + 'Flash reads the rest when it tries again (or open Debug Chrome on SEO & AEO → Setup, check it shows Google, then press Try again).';
}

/** Big moves this week against last week (Google first, else Search Console): up or down 3+ places, in or out of the top 20. */
export async function movers(bid: number, week = weekOf()) {
  const rows = await q(`SELECT keyword, source, week::text AS week, position FROM seo_ranks WHERE business_id = $1 AND week >= ($2::date - 7) ORDER BY week`, [bid, week]);
  const out: { keyword: string; text: string; delta: number }[] = [];
  const by = new Map<string, any>();
  for (const r of rows) (by.get(`${r.keyword}|${r.source}`) ?? by.set(`${r.keyword}|${r.source}`, {}).get(`${r.keyword}|${r.source}`))[r.week === week ? 'now' : 'before'] = r.position;
  const seen = new Set<string>();
  for (const src of ['google', 'gsc']) for (const [key, v] of by) {
    const [k, s] = key.split('|');
    if (s !== src || seen.has(k) || !('now' in v) || !('before' in v)) continue;
    const a = v.before, b = v.now;
    if (a == null && b != null) out.push({ keyword: k, text: `“${k}” into the top 20 at ${Math.round(b)}`, delta: 20 - b });
    else if (a != null && b == null) out.push({ keyword: k, text: `“${k}” out of the top 20 (was ${Math.round(a)})`, delta: -(20 - a) });
    else if (a != null && b != null && Math.abs(a - b) >= 3) out.push({ keyword: k, text: `“${k}” ${b < a ? 'up' : 'down'} ${Math.round(Math.abs(a - b))} to ${Math.round(b)}`, delta: a - b });
    else continue;
    seen.add(k);
  }
  return out.sort((x, y) => Math.abs(y.delta) - Math.abs(x.delta));
}

/** For the Keywords tab: each target's weeks (newest last), per source. */
export async function rankHistory(bid: number, weeks = 8) {
  const rows = await q(`SELECT keyword, source, week::text AS week, position, url, clicks, impressions FROM seo_ranks
                        WHERE business_id = $1 AND week > (current_date - make_interval(days => $2 * 7)) ORDER BY week`, [bid, weeks]);
  const out: Record<string, { google: any[]; gsc: any[] }> = {};
  for (const r of rows) (out[r.keyword] ??= { google: [], gsc: [] })[r.source as 'google' | 'gsc'].push({ week: r.week, position: r.position, url: r.url, clicks: r.clicks, impressions: r.impressions });
  return out;
}
