// Search Console problem watch: what Google's Page indexing report says, once a week, and a Game plan task for each
// real problem that's new. Two ways in, like the rest of Search Console:
//   Chrome  Flash reads the Page indexing export for totals and reasons, then matches exact URLs from the indexed
//           and exclusion tables. It uses the URL Inspection UI for missing priority pages.
//   Key     the URL Inspection API for the pages that matter (target pages first, then the pages with the most
//           clicks), up to 40 a week: each page's state, grouped by reason, with the pages as examples.
// Plain code decides what's a problem; normal exclusions (a redirect, an alternate page with its canonical) are shown
// but never make work.
import { q, tx } from '../../../src/db.ts';
import * as S from './store.ts';
import * as dl from './downloads.ts';
import { GSC } from './gsc.ts';
import { weekOf } from './ranks.ts';

export type Issue = { reason: string; pages: number; source?: string; examples?: string[] };
export type IndexedPage = { indexed: boolean; reason?: string; lastCrawled?: string; source: 'report' | 'inspection' };
type IndexRead = { issues: Issue[]; indexed: number; notIndexed?: number; checked?: number; day?: string; pageStatuses?: Record<string, IndexedPage> };

/** Google's normal exclusions: shown, never a task. Everything else that keeps a page out is a problem. */
const NORMAL = [/page with redirect/i, /alternat(?:e|ive) page with proper canonical/i, /excluded by .?noindex/i];
const isProblem = (reason: string) => !NORMAL.some((re) => re.test(reason)) && !/submitted and indexed|indexed, not submitted/i.test(reason);

/** Only drop fragments. Google can report different results for www, HTTP, trailing slashes and query variants. */
export function indexUrl(value: unknown): string | null {
  if (typeof value !== 'string' || !/^https?:\/\//i.test(value) || value.length > 2048) return null;
  try {
    const url = new URL(value);
    if (url.username || url.password) return null;
    url.hash = '';
    return url.href;
  } catch { return null; }
}

export function inProperty(url: string, property: string): boolean {
  if (property.startsWith('sc-domain:')) {
    const hostname = new URL(url).hostname, domain = property.slice(10).toLowerCase();
    return hostname === domain || hostname.endsWith(`.${domain}`);
  }
  const prefix = indexUrl(property);
  return !!prefix && url.startsWith(prefix);
}

/** What a reason means and who fixes it, in the owner's words. */
function about(reason: string): { why: string; who: 'flash' | 'you'; steps: [string, string][] } {
  const r = reason.toLowerCase();
  if (/server error|5xx/.test(r)) return { who: 'you', why: 'Google got a server error on these pages, so it stops reading them. Usually hosting or a broken build.', steps: [['you', 'Open the pages Search Console lists and check they load'], ['you', 'Fix the server or hosting error'], ['flash', 'Flash asks Google to check again next week']] };
  if (/not found|404/.test(r)) return { who: 'flash', why: 'Google tried pages that don’t exist. If other pages or the sitemap link to them, that wastes Google’s visits and readers hit dead ends.', steps: [['flash', 'Flash finds the links and sitemap entries that point to missing pages'], ['flash', 'Flash drafts fixes: the right link, or a redirect for a page that moved'], ['you', 'You approve']] };
  if (/soft 404/.test(r)) return { who: 'flash', why: 'Pages load but look empty to Google, so it treats them as missing.', steps: [['flash', 'Flash looks at what these pages show'], ['flash', 'Flash drafts real content, or a redirect where the page shouldn’t exist'], ['you', 'You approve']] };
  if (/robots/.test(r)) return { who: 'flash', why: 'robots.txt blocks Google from pages it found. Fine for private pages, a problem for pages you want found.', steps: [['flash', 'Flash checks which blocked pages should be in Google'], ['flash', 'Flash drafts the robots.txt change'], ['you', 'You approve']] };
  if (/crawled.*not indexed/.test(r)) return { who: 'flash', why: 'Google read these pages and chose not to index them: usually too thin, too like another page, or barely linked.', steps: [['flash', 'Flash compares these pages with the ones Google indexes'], ['flash', 'Flash drafts more useful content and links from related pages'], ['you', 'You approve']] };
  if (/discovered.*not indexed/.test(r)) return { who: 'flash', why: 'Google knows these pages but hasn’t read them yet: often a sign they’re barely linked or the site is slow.', steps: [['flash', 'Flash adds links to these pages from related, visited pages'], ['you', 'You approve'], ['flash', 'Flash watches whether Google reads them']] };
  if (/duplicate|canonical/.test(r)) return { who: 'flash', why: 'Google sees these pages as copies of others and picked its own original, which may not be the page you want to rank.', steps: [['flash', 'Flash checks each page’s canonical link and how alike the pages are'], ['flash', 'Flash drafts canonical fixes or makes the pages distinct'], ['you', 'You approve']] };
  if (/redirect error/.test(r)) return { who: 'flash', why: 'Redirects that loop, chain or break, so Google gives up.', steps: [['flash', 'Flash follows the redirects and finds the broken ones'], ['flash', 'Flash drafts the fix'], ['you', 'You approve']] };
  if (/40[13]|unauthori[sz]ed|forbidden/.test(r)) return { who: 'you', why: 'The server refuses Google on these pages (a login or a block).', steps: [['you', 'Check whether these pages should be public'], ['you', 'Let Googlebot in, or keep them out of the sitemap and links'], ['flash', 'Flash checks again next week']] };
  return { who: 'flash', why: 'Google says these pages aren’t indexed for this reason.', steps: [['flash', 'Flash looks at the pages and the reason'], ['flash', 'Flash drafts what fixes it'], ['you', 'You approve']] };
}

/** Read a Page indexing export (zip). Null when the zip isn't one. */
export async function readExport(zip: string): Promise<(IndexRead & { notIndexed: number; day: string }) | null> {
  const files = await dl.zipList(zip);
  const crit = files.find((n) => /critical issues\.csv$/i.test(n) && !/non-critical/i.test(n));
  const rows = crit ? dl.table(dl.parseCsv(await dl.zipText(zip, crit)), [/^Reason$/i, /^Pages$/i]) : [];
  const issues = rows.filter((x) => x.Reason).map((x) => ({ reason: x.Reason.trim(), pages: dl.num(x.Pages), source: x.Source?.trim() }));
  const chartF = files.find((n) => /chart\.csv$/i.test(n));
  let indexed = 0, notIndexed = 0, day = '';
  if (chartF) {
    const ch = dl.table(dl.parseCsv(await dl.zipText(zip, chartF)), [/^Date$/i, /^Indexed$/i, /^Not indexed$/i]);
    const last = ch.filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x.Date)).sort((a, b) => a.Date.localeCompare(b.Date)).pop();
    if (last) { day = last.Date; indexed = dl.num(last.Indexed); notIndexed = dl.num(last['Not indexed']); }
  }
  if (!crit && !day) return null;
  return { issues, indexed, notIndexed, day };
}

/** URL Inspection by key: each page's state, grouped into reasons, with the pages as examples. */
export async function inspect(tok: string, property: string, urls: string[], signal?: AbortSignal): Promise<IndexRead & { checked: number }> {
  const base = GSC.replace(/\/webmasters\/v3$/, '').replace('www.googleapis.com', 'searchconsole.googleapis.com');
  const groups = new Map<string, string[]>();
  const pageStatuses: Record<string, IndexedPage> = {};
  let indexed = 0, checked = 0;
  for (const u of urls) {
    if (signal?.aborted) break;
    const res = await fetch(`${base}/v1/urlInspection/index:inspect`, {
      method: 'POST', headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ inspectionUrl: u, siteUrl: property }), signal: AbortSignal.timeout(30_000),
    });
    const r: any = await res.json().catch(() => ({}));
    if (!res.ok) { if (res.status === 429) break; continue; } // the daily quota: stop, the rest wait for next week
    checked++;
    const st = r.inspectionResult?.indexStatusResult ?? {};
    const url = indexUrl(u);
    const reason = String(st.coverageState || st.pageFetchState || 'Not indexed');
    if (url && st.verdict && st.verdict !== 'VERDICT_UNSPECIFIED') {
      pageStatuses[url] = { indexed: st.verdict === 'PASS', ...(st.verdict !== 'PASS' && { reason }),
        lastCrawled: st.lastCrawlTime?.slice(0, 10), source: 'inspection' };
    }
    if (st.verdict === 'PASS') { indexed++; continue; }
    groups.set(reason, [...(groups.get(reason) ?? []), new URL(u).pathname]);
  }
  return { issues: [...groups].map(([reason, ex]) => ({ reason, pages: ex.length, examples: ex.slice(0, 20) })), indexed, checked, pageStatuses };
}

/** Target pages first, then the Search Console URLs with the most clicks. */
export async function pagesToInspect(bid: number, site: string, max = 40): Promise<string[]> {
  const [targets, gsc] = await Promise.all([
    q(`SELECT DISTINCT k.page, p.url FROM seo_keywords k
       LEFT JOIN seo_pages p ON p.business_id = k.business_id AND p.path = k.page
       WHERE k.business_id = $1 AND k.status = 'target' AND k.page LIKE '/%' ORDER BY k.page`, [bid]),
    S.gscData(bid),
  ]);
  const targetUrls = targets.map((r) => indexUrl(r.url ?? new URL(r.page, site).href));
  const top = (gsc?.pages ?? []).map((p: any) => indexUrl(p.key ?? p.keys?.[0]));
  return [...new Set([...targetUrls, ...top])].filter((url): url is string => !!url).slice(0, max);
}

/** Save the week's reasons and the totals; then a Game plan task for each problem that's new or has grown. */
export async function saveWeek(bid: number, via: 'chrome' | 'key', d: IndexRead, property: string) {
  const week = weekOf();
  await tx(async (c) => {
    const { rows: [site] } = await c.query(`SELECT gsc_property FROM seo_sites WHERE business_id = $1 FOR UPDATE`, [bid]);
    if (site?.gsc_property !== property) throw new Error('The Search Console property changed. Run the indexing check again.');
    await c.query(`DELETE FROM seo_index_issues WHERE business_id = $1 AND week = $2`, [bid, week]);
    for (const i of d.issues) {
      await c.query(`INSERT INTO seo_index_issues (business_id, week, reason, problem, pages, source, examples, via) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
                     ON CONFLICT (business_id, week, reason) DO UPDATE SET pages = EXCLUDED.pages, examples = EXCLUDED.examples`,
        [bid, week, i.reason, isProblem(i.reason), i.pages, i.source ?? null, JSON.stringify(i.examples ?? []), via]);
    }
    await c.query(`UPDATE seo_sites SET index_totals = $2 WHERE business_id = $1`, [bid, JSON.stringify({ indexed: d.indexed, notIndexed: d.notIndexed ?? null, checked: d.checked ?? null,
      day: d.day ?? null, via, at: new Date().toISOString(), week, property, pageStatuses: d.pageStatuses ?? {} })]);
  });
  return issueTasks(bid, week);
}

/** A task per problem that's new this week (or has grown by half), unless one for it is still open or was made in the
 *  last four weeks. Plain code, no approval: the fixes Flash drafts are what the owner approves. */
async function issueTasks(bid: number, week: string) {
  const now = await q(`SELECT reason, pages, examples FROM seo_index_issues WHERE business_id = $1 AND week = $2 AND problem AND pages > 0`, [bid, week]);
  const before = new Map((await q(`SELECT reason, pages FROM seo_index_issues WHERE business_id = $1 AND week = (SELECT max(week) FROM seo_index_issues WHERE business_id = $1 AND week < $2)`, [bid, week])).map((r: any) => [r.reason, r.pages]));
  const firstWeek = !before.size;
  const add: any[] = [];
  for (const r of now) {
    const was = before.get(r.reason);
    if (!firstWeek && was !== undefined && r.pages < was * 1.5) continue; // known and not growing
    const [open] = await q(`SELECT 1 FROM seo_tasks WHERE business_id = $1 AND check_id = $2 AND (status NOT IN ('done', 'dropped') OR created_at > now() - interval '28 days') LIMIT 1`, [bid, `gsc:${r.reason}`]);
    if (open) continue;
    const a = about(r.reason);
    add.push({
      title: `Google: ${r.reason} (${r.pages} page${r.pages === 1 ? '' : 's'})`,
      why: `${a.why}${was !== undefined && !firstWeek ? ` Up from ${was} last week.` : ''}`,
      steps: a.steps, proof: 'Next week’s Page indexing report shows fewer pages for this reason',
      who: a.who, kind: 'fix', impact: r.pages >= 20 ? 'high' : r.pages >= 5 ? 'medium' : 'low',
      pages: (r.examples ?? []).slice(0, 10), check_id: `gsc:${r.reason}`,
    });
  }
  if (add.length) await S.addTasks(bid, add, { from: 'index_watch' });
  return { problems: now.length, added: add.length };
}

/** For the Pages tab: this week's reasons, last week's counts beside them, and the totals. */
export async function indexState(bid: number) {
  const [site] = await q(`SELECT index_totals, gsc_property FROM seo_sites WHERE business_id = $1`, [bid]);
  const { pageStatuses = {}, ...totals } = site?.index_totals ?? {};
  if (totals.property && totals.property !== site?.gsc_property) return { totals: null, issues: [], pageStatuses: {} as Record<string, IndexedPage> };
  const base = { totals: totals.at ? totals : null, pageStatuses: pageStatuses as Record<string, IndexedPage> };
  const weeks = await q<{ week: string }>(`SELECT DISTINCT to_char(week, 'YYYY-MM-DD') AS week FROM seo_index_issues
    WHERE business_id = $1 AND ($2::date IS NULL OR week <= $2) ORDER BY week DESC LIMIT 2`, [bid, totals.week ?? null]);
  const cur = totals.week ?? weeks[0]?.week;
  if (!cur) return { ...base, issues: [] };
  const prev = weeks.find((w) => w.week < cur)?.week;
  const rows = await q(`SELECT to_char(week, 'YYYY-MM-DD') AS week, reason, pages, source, examples FROM seo_index_issues
    WHERE business_id = $1 AND week = ANY($2::date[]) ORDER BY problem DESC, pages DESC`, [bid, prev ? [cur, prev] : [cur]]);
  const last = new Map(rows.filter((r) => r.week === prev).map((r) => [r.reason, r.pages]));
  return {
    ...base, week: cur,
    issues: rows.filter((r) => r.week === cur).map((r) => ({ reason: r.reason, problem: isProblem(r.reason), pages: r.pages, source: r.source, examples: r.examples, was: prev ? (last.get(r.reason) ?? 0) : null })),
  };
}
