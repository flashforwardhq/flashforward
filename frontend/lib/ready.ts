// What an approval in Ready for you says about itself: its short panel's words, and its label in the list. Used by the
// screen (frontend/screens/ready) and by the dashboard's actions (lib/dashboard/actions.ts).
import { plural } from './format.ts';

// Website fixes and posts get the short panel: a heading, what changes and why (for a post: when, where and why), and
// the detail in a right drawer. Other kinds (questions, plans, emails) show in full.
export const simpleKind = (r: any) => r?.kind === 'fix' || (r?.kind === 'post' && !!(r.images?.length || r.slides?.length));
/** Notes meant for Flash, not the owner: "(crawl 2026-11-27)", "(data to 25 Nov)", "(page text, crawl …)". */
export const tidy = (t: string) => String(t ?? '').replace(/\s*\((?:[^()]*\b(?:crawl|data to|checked|read on)\b[^()]*)\)/gi, '').replace(/\s+([.,;:])/g, '$1').trim();
/** The panel's words: written by the module with the draft (`sum`: headline, what[], why, check), else made from what
 *  the item already has. */
export function sumOf(g: any[]) {
  const r = [...g].reverse().find((x: any) => x.sum?.headline) ?? g[0];
  const s = r.sum ?? {};
  const why0 = Array.isArray(r.why) ? (r.why.find((w: any) => w.label === 'Why') ?? r.why[0]) : null;
  const headline = s.headline || String(r.title ?? '').replace(/^\/[^:\s]*:\s*/, '').replace(/^./, (c: string) => c.toUpperCase());
  let what: string[] = Array.isArray(s.what) && s.what.length ? s.what.map(tidy) : [];
  if (!what.length && r.kind === 'fix') {
    // Drafted before Flash wrote the short version: say what the changes do, from each change's own reason.
    const said = new Set<string>(), all: string[] = [];
    for (const x of g) for (const c of x.changes ?? []) { const w = tidy(c.why ?? ''); if (w && !said.has(w.toLowerCase())) { said.add(w.toLowerCase()); all.push(w.replace(/^./, (ch) => ch.toUpperCase()).replace(/([^.!?])$/, '$1.')); } }
    const n = g.reduce((k: number, x: any) => k + (x.changes?.length ?? 0), 0);
    what = all.slice(0, 3);
    if (n > what.length) what.push(`${plural(n - what.length, 'more change')}${g.length > 1 ? ` across ${g.length} pages` : ''}: see the exact changes.`);
  }
  return { headline, what, why: tidy(s.why || why0?.detail || r.summary || ''), check: tidy(s.check || '') };
}
export const qLabel = (g: any[]) => (g[0].kind === 'fix' ? `${g[0].label === 'New page' ? 'New page' : 'Website fix'} · ${plural(g.length, 'page')}` : String(g[0].label ?? g[0].kind));
