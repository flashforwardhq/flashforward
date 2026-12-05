// Internal links, worked as their own track (SEO 1.5.0, the owner's call of 2026-12-05). Links between our own pages
// are how Google learns which page is for what and how much each matters, and the cheapest change there is. So they
// aren't a scatter of per-page audit tasks: each audit saves the link map (who links to whom, in which words, inside
// the text or only in the menu/footer), and one "Internal links" task a week works the pages that need links most.
//
//   Which pages need links   a target page with fewer than 3 links from other pages' text (5 for a new page in its
//                            first 60 days or a target that isn't moving: links are the first thing to check there),
//                            then pages nothing links to. Menu and footer links don't count.
//   How                      2–3 related pages each get one link inside their existing text (or one short sentence),
//                            in words people search, varied; never in the menu, footer or a shared template.
//   Its own rules            a link added to a page doesn't count as that page's change for the month and isn't
//                            blocked by the page linked to; a top-5 page may get a link added (nothing it ranks for is
//                            rewritten); at most 3 new links per page per week; a page with a draft waiting for the
//                            owner is left until that's decided (the file would conflict).
import { q, tx } from '../../../src/db.ts';
import { isoWeek } from '../../../src/files.ts';
import type { PageFacts } from './crawl.ts';
import * as S from './store.ts';
import { targetTrends } from './stuck.ts';
import { NEW_PAGE_GRACE_DAYS } from './stage.ts';

/** Checks the internal links track works, so the audit doesn't write tasks of its own for them. */
export const LINK_CHECKS = new Set(['target_links', 'orphan', 'text_links', 'depth']);
/** Links from other pages' text a target page should have; more for a new page or a target that isn't moving. */
export const MIN_LINKS = 3, MIN_LINKS_PRIORITY = 5;
/** The most new links one page gets in a week, and the most pages one run works for. */
export const PER_PAGE_WEEK = 3, TARGETS_PER_RUN = 6;
/** The weekly Internal links task, or a target that isn't moving whose chosen lever is links (stuck:<search>:links):
 *  both add links on other pages, never change the page itself. */
export const isLinksTask = (t: { check_id?: string | null }) => /^links:|^stuck:.*:links$/.test(String(t.check_id ?? ''));

const norm = (p: string) => { try { p = new URL(p, 'https://x.invalid').pathname; } catch { /* a path already */ } return p.replace(/\/+$/, '') || '/'; };

/** The audit's link map replaces the last one (it's derived from the pages each week, nothing else is kept there). */
export async function saveLinkMap(bid: number, pages: PageFacts[]) {
  const rows: [string, string, string, boolean][] = [];
  for (const p of pages) {
    if (p.status >= 400) continue;
    const from = norm(p.path);
    for (const a of p.anchors ?? []) { const to = norm(a.to); if (to !== from) rows.push([from, to, a.text, a.body]); }
  }
  await tx(async (c: any) => {
    await c.query(`DELETE FROM seo_links WHERE business_id = $1`, [bid]);
    for (let i = 0; i < rows.length; i += 500) {
      const part = rows.slice(i, i + 500);
      await c.query(`INSERT INTO seo_links (business_id, from_path, to_path, anchor, in_body) SELECT $1, f, t, a, b FROM unnest($2::text[], $3::text[], $4::text[], $5::boolean[]) AS x(f, t, a, b)`,
        [bid, part.map((r) => r[0]), part.map((r) => r[1]), part.map((r) => r[2]), part.map((r) => r[3])]);
    }
  });
  return rows.length;
}

/** Which pages need links, most needed first, with who links to them now and in which words. */
export async function linkNeeds(bid: number) {
  const links = await q(`SELECT from_path, to_path, anchor, in_body FROM seo_links WHERE business_id = $1`, [bid]);
  if (!links.length) return { targets: [], orphans: [] as string[], mapped: false };
  const into = new Map<string, { body: Map<string, string>; menu: number }>();
  for (const l of links) {
    const k = l.to_path; if (!into.has(k)) into.set(k, { body: new Map(), menu: 0 });
    const e = into.get(k)!;
    if (l.in_body) { if (!e.body.has(l.from_path)) e.body.set(l.from_path, l.anchor); } else e.menu++;
  }
  const targets = await q(`SELECT keyword, page FROM seo_keywords WHERE business_id = $1 AND status = 'target' AND page LIKE '/%'`, [bid]);
  const fresh = new Set((await q(`SELECT DISTINCT rtrim(page, '/') AS page FROM seo_page_changes WHERE business_id = $1 AND new_page AND live_at > now() - $2::interval`, [bid, `${NEW_PAGE_GRACE_DAYS} days`])).map((r: any) => r.page || '/'));
  const moving = new Map((await targetTrends(bid)).map((t: any) => [String(t.search), t.verdict]));
  const need: any[] = [];
  for (const t of targets) {
    const page = norm(t.page), e = into.get(page);
    const isNew = fresh.has(page), stuck = ['stuck', 'dropped'].includes(String(moving.get(t.keyword)));
    const min = isNew || stuck ? MIN_LINKS_PRIORITY : MIN_LINKS;
    const n = e?.body.size ?? 0;
    if (n >= min) continue;
    need.push({ search: t.keyword, page, links_in_text: n, only_in_menu: e?.menu ?? 0, want: min,
      why: isNew ? 'a new page' : stuck ? 'a target that isn’t moving' : 'a target page', from: [...(e?.body.entries() ?? [])].slice(0, 12).map(([f, a]) => ({ page: f, words: a })) });
  }
  const rank = (x: any) => (x.why === 'a new page' ? 0 : x.why === 'a target that isn’t moving' ? 1 : 2);
  need.sort((a, b) => rank(a) - rank(b) || a.links_in_text - b.links_in_text);
  // Pages nothing links to at all (not even the menu): crawlers and readers can't find them.
  const all = new Set(links.map((l: any) => l.from_path));
  const orphans = [...all].filter((p) => p !== '/' && !into.has(p)).slice(0, 20);
  return { targets: need, orphans, mapped: true };
}

/** After each audit: one "Internal links" task for the week, if any page needs links and none is open. */
export async function ensureLinkTask(bid: number) {
  const { targets, orphans, mapped } = await linkNeeds(bid);
  if (!mapped || (!targets.length && !orphans.length)) return 0;
  const [open] = await q(`SELECT 1 FROM seo_tasks WHERE business_id = $1 AND check_id LIKE 'links:%' AND status IN ('noted', 'todo', 'doing', 'you') LIMIT 1`, [bid]);
  if (open) return 0;
  const n = targets.length;
  const lead = targets.slice(0, 3).map((t) => `${t.page} (${t.links_in_text} link${t.links_in_text === 1 ? '' : 's'} from other pages’ text, ${t.why})`).join('; ');
  await S.addTasks(bid, [{
    title: n ? `Internal links: ${n} page${n > 1 ? 's' : ''} you want to rank need${n > 1 ? '' : 's'} links from related pages` : `Internal links: ${orphans.length} page${orphans.length > 1 ? 's' : ''} nothing links to`,
    why: n ? `Links inside the text of related pages tell Google what a page is for and that it matters; menu and footer links count for little. First: ${lead}.`
      : `No page links to ${orphans.slice(0, 3).join(', ')}${orphans.length > 3 ? '…' : ''}, so Google and readers struggle to find ${orphans.length > 1 ? 'them' : 'it'}.`,
    steps: [['flash', 'Flash picks 2–3 related pages for each and adds one link inside their text, in words people search'], ['you', 'You approve the changes'], ['flash', 'Flash publishes them and checks they’re live']],
    proof: 'The next audit counts the links in other pages’ text', who: 'flash', kind: 'links',
    impact: targets.some((t) => t.why !== 'a target page') ? 'high' : 'medium', pages: [], check_id: `links:${isoWeek()}`,
    due: new Date().toISOString().slice(0, 10),
  }], { from: 'audit' });
  return 1;
}

/** What the internal links run works from: the pages that need links, and every page to pick related ones from. */
export async function linkBrief(bid: number, focus = '') {
  const need = await linkNeeds(bid);
  let { targets, orphans } = need;
  // A stuck target whose lever is links: only that page (with room for 2 more links even if it has the minimum).
  if (focus) {
    const f = norm(focus);
    const mine = targets.filter((t) => t.page === f);
    if (!mine.length) {
      const from = (await q(`SELECT from_path AS page, anchor AS words FROM seo_links WHERE business_id = $1 AND to_path = $2 AND in_body`, [bid, f]));
      const [k] = await q(`SELECT keyword FROM seo_keywords WHERE business_id = $1 AND status = 'target' AND rtrim(page, '/') = $2 LIMIT 1`, [bid, f === '/' ? '' : f]);
      mine.push({ search: k?.keyword ?? '', page: f, links_in_text: from.length, only_in_menu: 0, want: from.length + 2, why: 'a target that isn’t moving', from: from.slice(0, 12) });
    }
    targets = mine; orphans = [];
  }
  const pages = (await q(`SELECT path, title, facts->>'h1' AS h1 FROM seo_pages WHERE business_id = $1 AND (status IS NULL OR status < 400) ORDER BY path LIMIT 400`, [bid]))
    .map((p: any) => `${p.path} · ${String(p.title || p.h1 || '').slice(0, 90)}`);
  return { targets: targets.slice(0, TARGETS_PER_RUN), more: Math.max(0, targets.length - TARGETS_PER_RUN), orphans: orphans.slice(0, 5), pages };
}

export { onlyAddsLinks } from './link-rules.ts';
