// Phase 7: every change that goes live is measured, and a page changes at most once a month (decided 2026-11-29).
//   recordChanges  at publish: one row per page the change touches, with the page's last 28 days from Search Console
//                  and where its target searches stand (the baseline), and when the page may change again.
//   judgeChanges   on day 30: the 28 days since against the baseline → worked / worse / no change / too little data,
//                  or "the whole site moved" when every page moved the same way (not the change's doing).
//   waiting        the pages that may not change yet, and until when (the cooldown the Game plan respects).
// Plain code, no Claude: the same numbers always give the same verdict.
import { q } from '../../../src/db.ts';
import { targetTrends, protectedPages } from './stuck.ts';

export const COOLDOWN_DAYS = 30;
const JUDGE_DAYS = 30; // the 28 days after, plus Search Console's ~2 days of delay

/** Changes that never start a page's wait: links added to a page from elsewhere, site-wide files, layout-wide
 *  structured data. A gate (a broken, blocked or unindexed page) may change during a wait. */
const NO_WAIT_CHECKS = new Set(['target_links', 'orphan', 'text_links', 'broken_links', 'depth', 'breadcrumbs', 'schema_home', 'robots_txt', 'sitemap', 'sitemap_pages', 'sitemap_google', 'llms_txt', 'ai_bots', 'search_bots', 'ai_training']);
// The site's own files, not pages (1.18.0: also a sitemap or robots.txt made in code, like Next's app/sitemap.ts).
const SITE_FILES = /(^|\/)(robots\.(txt|ts|js)|sitemap[^/]*\.(xml|ts|js|mjs)|llms(-full)?\.txt)$/i;
export const GATE_CHECKS = new Set(['status', 'noindex', 'canonical', 'broken_links', 'search_bots', 'in_html']);
/** May this task change a page that's waiting? Only the gates, and undoing a change that made things worse. */
export const isGate = (t: { check_id?: string | null }) => !!t.check_id && (GATE_CHECKS.has(t.check_id) || /^(gsc|undo):/.test(t.check_id) || t.check_id === 'undo');

const norm = (p: string) => { try { p = new URL(p, 'https://x.invalid').pathname; } catch { /* a path already */ } return p.replace(/\/+$/, '') || '/'; };
const r1 = (n: number) => Math.round(n * 10) / 10;

/** The page's Search Console numbers now (the last 28 days, from the nightly read) and its target searches' places. */
async function snapshot(bid: number, page: string) {
  const rows = await q(`SELECT key, clicks, impressions, ctr, position FROM seo_gsc_top WHERE business_id = $1 AND kind = 'page'`, [bid]);
  const p = rows.find((r: any) => norm(r.key) === page);
  const targets = await q(`SELECT k.keyword,
      (SELECT position FROM seo_ranks r WHERE r.business_id = k.business_id AND r.keyword = k.keyword AND r.source = 'google' ORDER BY week DESC LIMIT 1) AS google,
      (SELECT position FROM seo_ranks r WHERE r.business_id = k.business_id AND r.keyword = k.keyword AND r.source = 'gsc' ORDER BY week DESC LIMIT 1) AS gsc
    FROM seo_keywords k WHERE k.business_id = $1 AND k.status = 'target' AND k.page = $2`, [bid, page]);
  const [site] = await q(`SELECT coalesce(sum(clicks), 0)::int AS clicks, coalesce(sum(impressions), 0)::int AS impressions FROM seo_gsc_daily WHERE business_id = $1 AND day > now() - interval '30 days'`, [bid]);
  return {
    at: new Date().toISOString(),
    clicks: p ? Number(p.clicks) : 0, impressions: p ? Number(p.impressions) : 0, ctr: p ? Number(p.ctr) : 0, position: p ? r1(Number(p.position)) : null,
    found: !!p, targets: targets.map((t: any) => ({ keyword: t.keyword, google: t.google == null ? null : Number(t.google), gsc: t.gsc == null ? null : r1(Number(t.gsc)) })),
    site, // the whole site's 28 days, to tell a change's effect from the site moving
  };
}

/** A change went live: one row per page it touches, with the baseline. */
export async function recordChanges(bid: number, it: any, task: any | null) {
  const pages = [...new Set([it.page, ...(it.also ?? [])].filter(Boolean).map((p: string) => norm(p)))];
  const changes: any[] = it.changes ?? [];
  const siteOnly = changes.length > 0 && changes.every((c) => SITE_FILES.test(String(c.file ?? '')));
  const counts = !siteOnly && !(task?.check_id && (NO_WAIT_CHECKS.has(task.check_id) || /^links:|^stuck:.*:links$/.test(task.check_id)));
  const newPage = !siteOnly && (changes.some((c) => c.create) || task?.kind === 'page');
  // A new page went live: its target search now points at it, so the stuck check, the competitor study, Ranking watch
  // and the internal links track follow it from here (it said "new" until now).
  const forSearch = String(task?.check_id ?? '').startsWith('newpage:') ? String(task.check_id).slice(8) : '';
  if (forSearch && newPage && it.page) await q(`UPDATE seo_keywords SET page = $3, updated_at = now() WHERE business_id = $1 AND keyword = $2 AND (page = 'new' OR page = '')`, [bid, forSearch, norm(it.page)]);
  const now = Date.now();
  for (const page of pages) {
    await q(`INSERT INTO seo_page_changes (business_id, page, item_id, task_id, fields, counts, new_page, open_at, judge_at, baseline)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [bid, page, it.id, task?.id ?? null, JSON.stringify([...new Set(changes.map((c) => c.field))]), counts, newPage,
        new Date(now + COOLDOWN_DAYS * 864e5), new Date(now + JUDGE_DAYS * 864e5), JSON.stringify(await snapshot(bid, page))]);
  }
  return pages.length;
}

/** A change was undone: it no longer holds the page, and gets no verdict. */
export async function markUndone(bid: number, itemId: string) {
  await q(`UPDATE seo_page_changes SET verdict = 'undone', judged_at = now(), open_at = now() WHERE business_id = $1 AND item_id = $2 AND verdict IS NULL`, [bid, itemId]);
}

/** The pages that may not change yet: page → the day it opens. */
export async function waiting(bid: number): Promise<Map<string, Date>> {
  const rows = await q(`SELECT page, max(open_at) AS open_at FROM seo_page_changes WHERE business_id = $1 AND counts AND open_at > now() AND verdict IS DISTINCT FROM 'undone' GROUP BY page`, [bid]);
  return new Map(rows.map((r: any) => [r.page, new Date(r.open_at)]));
}

/** Day 30: the verdict for every change that's due. Returns the verdicts made. */
export async function judgeChanges(bid: number) {
  const due = await q(`SELECT * FROM seo_page_changes WHERE business_id = $1 AND verdict IS NULL AND judge_at <= now()`, [bid]);
  const out: { page: string; verdict: string; text: string }[] = [];
  for (const c of due) {
    const b = c.baseline ?? {}, a = await snapshot(bid, c.page);
    const pct = (x: number, y: number) => y ? (x - y) / y : x ? 1 : 0;
    const imp = pct(a.impressions, b.impressions ?? 0), clk = pct(a.clicks, b.clicks ?? 0);
    const siteImp = pct(a.site?.impressions ?? 0, b.site?.impressions ?? 0);
    // Target searches: the best move among them (Google's place first, else Search Console's).
    const moves = (a.targets ?? []).map((t: any) => {
      const was = (b.targets ?? []).find((x: any) => x.keyword === t.keyword) ?? {};
      const before = was.google ?? was.gsc, after = t.google ?? t.gsc;
      return before == null && after != null ? 20 - after : before != null && after == null ? -(20 - before) : before != null && after != null ? before - after : 0;
    });
    const best = moves.length ? Math.max(...moves) : 0, worst = moves.length ? Math.min(...moves) : 0;
    const enough = Math.max(a.impressions, b.impressions ?? 0) >= 100; // 100+ in either window: a fall to 0 counts too
    let verdict: string;
    if (enough && Math.abs(siteImp) >= 0.2 && Math.sign(siteImp) === Math.sign(imp) && Math.abs(imp - siteImp) < 0.1) verdict = 'site_moved';
    else if ((enough && (imp >= 0.2 || clk >= 0.2)) || best >= 3) verdict = 'worked';
    else if ((enough && (imp <= -0.2 || clk <= -0.2)) || worst <= -3) verdict = 'worse';
    else if (!enough && !moves.length) verdict = 'too_little_data';
    else verdict = 'no_change';
    await q(`UPDATE seo_page_changes SET result = $3, verdict = $4, judged_at = now() WHERE business_id = $1 AND id = $2`, [bid, c.id, JSON.stringify(a), verdict]);
    const f = (n: number) => `${n >= 0 ? '+' : ''}${Math.round(n * 100)}%`;
    out.push({ page: c.page, verdict, text: `${c.page}: ${verdict.replaceAll('_', ' ')} (impressions ${f(imp)}, clicks ${f(clk)}${moves.length ? `, best target move ${best >= 0 ? '+' : ''}${best} places` : ''}${verdict === 'site_moved' ? `; the whole site moved ${f(siteImp)}` : ''})` });
  }
  return out;
}

/** For the Pages tab: each page's last change, its verdict, and when it may change again. */
export async function pageChanges(bid: number) {
  const rows = await q(`SELECT DISTINCT ON (page) page, item_id, fields, counts, new_page, live_at, open_at, judge_at, verdict, baseline, result
                        FROM seo_page_changes WHERE business_id = $1 ORDER BY page, live_at DESC`, [bid]);
  return Object.fromEntries(rows.map((r: any) => [r.page, { item: r.item_id, fields: r.fields, counts: r.counts, newPage: r.new_page, live: r.live_at, open: r.counts && r.verdict !== 'undone' ? r.open_at : null, judge: r.judge_at, verdict: r.verdict }]));
}

/** Fixes published before the change log existed (phase 6): logged once, dated by when they were published, so their
 *  pages wait too. The baseline is today's numbers (the closest there is). */
export async function backfill(bid: number) {
  const rows = await q(`SELECT i.id, i.payload FROM items i WHERE i.business_id = $1 AND i.tool = 'seo' AND i.kind = 'fix' AND i.payload->'publish'->>'status' = 'done'
                        AND NOT EXISTS (SELECT 1 FROM seo_page_changes c WHERE c.business_id = i.business_id AND c.item_id = i.id)`, [bid]);
  for (const r of rows) {
    const it = { id: r.id, ...r.payload };
    const task = it.seoTask ? (await q(`SELECT id, kind, check_id FROM seo_tasks WHERE business_id = $1 AND id = $2`, [bid, Number(it.seoTask)]))[0] ?? null : null;
    await recordChanges(bid, it, task);
    const at = new Date(it.publish?.at ?? Date.now()).getTime();
    await q(`UPDATE seo_page_changes SET live_at = $3, open_at = $4, judge_at = $5 WHERE business_id = $1 AND item_id = $2`,
      [bid, r.id, new Date(at), new Date(at + COOLDOWN_DAYS * 864e5), new Date(at + JUDGE_DAYS * 864e5)]);
  }
  return rows.length;
}

/** Every page that may not take a change yet, with until when and why: its 30 days after a change, or a draft for it
 *  already waiting for the owner (so two changes don't land in the same month; checked again the next day), or (1.5.0,
 *  `protect`) a page that ranks in the top 5 for a target search, left as it is and looked at again in a week
 *  (lib/stuck.ts). A gate (a broken or unindexed page) and undoing a change may still change any of them (isGate). */
export async function holds(bid: number, o: { protect?: boolean; draftsOnly?: boolean } = {}): Promise<Map<string, { until: Date; why: string }>> {
  const out = new Map<string, { until: Date; why: string }>();
  const fmt = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  // The internal links track (lib/links.ts) passes draftsOnly: adding a link doesn't wait out a page's month or its
  // top-5 protection; only a draft already waiting for the owner holds the page (the same file would conflict).
  const rows = o.draftsOnly ? [] : await q(`SELECT page, max(live_at) AS live_at, max(open_at) AS open_at FROM seo_page_changes
                        WHERE business_id = $1 AND counts AND open_at > now() AND verdict IS DISTINCT FROM 'undone' GROUP BY page`, [bid]);
  for (const r of rows) out.set(r.page, { until: new Date(r.open_at), why: `changed ${fmt(new Date(r.live_at))}, next change from ${fmt(new Date(r.open_at))}` });
  const drafts = await q(`SELECT payload->>'page' AS page, payload->'also' AS also FROM items WHERE business_id = $1 AND tool = 'seo' AND kind = 'fix'
                          AND (status IN ('ready', 'approved') OR (status = 'scheduled' AND coalesce(payload->'publish'->>'status', '') <> 'done'))`, [bid]);
  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1); tomorrow.setHours(10, 0, 0, 0);
  for (const d of drafts) for (const p of [d.page, ...(Array.isArray(d.also) ? d.also : [])].filter(Boolean).map((x: string) => norm(x)))
    if (!out.has(p)) out.set(p, { until: tomorrow, why: 'a change for it is waiting for your OK in Ready for you' });
  if (o.protect !== false && !o.draftsOnly) {
    const week = new Date(); week.setDate(week.getDate() + 7); week.setHours(10, 0, 0, 0);
    for (const [p, why] of protectedPages(await targetTrends(bid, (page) => out.has(page)))) if (!out.has(p)) out.set(p, { until: week, why });
  }
  return out;
}
export const heldPage = (h: Map<string, { until: Date; why: string }>, page: string) => h.get(norm(page));

/** Tasks whose pages are all waiting move to the day the first one opens (no run, no Claude, until then). */
export async function holdWaiting(bid: number) {
  const h = await holds(bid);
  if (!h.size) return 0;
  const ts = await q(`SELECT id, pages, worked, check_id, run_at FROM seo_tasks WHERE business_id = $1 AND status = 'todo' AND who <> 'you' AND replied_at IS NULL AND jsonb_array_length(coalesce(pages, '[]'::jsonb)) > 0`, [bid]);
  let n = 0;
  for (const t of ts) {
    if (isGate(t) || /^links:|^stuck:.*:links$/.test(String(t.check_id ?? ''))) continue; // links go on other pages
    const left = (t.pages ?? []).filter((p: string) => !(t.worked ?? []).includes(p));
    const held = left.map((p: string) => heldPage(h, p));
    if (!left.length || held.some((x: any) => !x)) continue;
    const first = held.reduce((a: any, b: any) => (b.until < a.until ? b : a));
    if (t.run_at && new Date(t.run_at) >= first.until) continue;
    await q(`UPDATE seo_tasks SET run_at = $3, note = $4 WHERE business_id = $1 AND id = $2 AND replied_at IS NULL AND status = 'todo'`, [bid, t.id, first.until, `Waiting: ${left.length > 1 ? `its ${left.length} pages each changed this month` : `${left[0]} ${first.why}`}`]);
    n++;
  }
  return n;
}

/** A baseline taken when Search Console had no row for the page (e.g. the read kept only its top pages) is taken
 *  again from the next nightly read, while the change is under 3 days old: most of those 28 days are still "before". */
export async function fillBaselines(bid: number) {
  const rows = await q(`SELECT id, page FROM seo_page_changes WHERE business_id = $1 AND verdict IS NULL AND (baseline->>'found')::boolean IS NOT TRUE AND live_at > now() - interval '3 days'`, [bid]);
  let n = 0;
  for (const r of rows) {
    const s = await snapshot(bid, r.page);
    if (!s.found) continue;
    await q(`UPDATE seo_page_changes SET baseline = $3 WHERE business_id = $1 AND id = $2`, [bid, r.id, JSON.stringify({ ...s, late: true })]);
    n++;
  }
  return n;
}
