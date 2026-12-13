// Where SEO & AEO's outside data comes from. Steps never call a provider directly: they call these, which use whatever
// the owner connected, free routes first. Every row says which source it came from and when, so a number is never shown
// as more than it is.
//
//   keywordIdeas    Google autocomplete (free, always) · DataForSEO related keywords · treg (DataForSEO through treg)
//   keywordVolumes  DataForSEO · treg  (Keyword Planner in Chrome is a thinking step: seo.planner_volumes)
//   serp            DataForSEO · treg · debug Chrome (free)
//   aiAnswer        debug Chrome (free: Google AI Overview, AI Mode, ChatGPT) · DataForSEO · treg
//
// treg relays DataForSEO's own API at https://treg.to/call/dataforseo (same paths, the treg key instead of a login), so
// one client serves both. Prices (from treg's catalog, Nov 2026): volumes $0.09 a call for up to 1,000 keywords, related
// keywords from $0.012, Google results $0.004, AI Mode $0.004, a ChatGPT answer with sources $0.004.
import { secretOf } from '../../../src/connectors.ts';
import * as dbg from './debug-chrome.ts';
import * as robot from './robot.ts';
import * as gp from './google-pause.ts';

export type Source = 'autocomplete' | 'dataforseo' | 'treg' | 'debug_chrome' | 'planner' | 'gsc';
export const SOURCE_NAME: Record<Source, string> = {
  autocomplete: 'Google autocomplete', dataforseo: 'DataForSEO', treg: 'treg (DataForSEO)', debug_chrome: 'Debug Chrome',
  planner: 'Keyword Planner in Chrome', gsc: 'Search Console',
};
export type Market = { location_code?: number; language_code: string; gl: string; hl: string; name: string };
export type KeywordRow = { keyword: string; volume: number | null; low?: number | null; high?: number | null; cpc?: number | null; competition?: string | null; difficulty?: number | null; source: Source; at: string };
export type SerpRow = { pos: number; url: string; domain: string; title: string };
/** `paa`: Google's "People also ask" questions for the search, when the page showed them. */
export type SerpResult = { query: string; results: SerpRow[]; ai: { text: string; links: string[] } | null; paa?: string[]; source: Source; at: string; cost?: number };
export type AiEngine = 'ai_overview' | 'ai_mode' | 'chatgpt';
/** items: the answer's picks in order, read from the page's structure (debug Chrome), for the business's place. */
export type Pick = { t: string; k: string };
export type AiAnswer = { engine: AiEngine; query: string; text: string; links: string[]; items?: Pick[]; source: Source; at: string; cost?: number };

const now = () => new Date().toISOString();

// ---------------------------------------------------------------- the market (from Setup's goals)
const MARKETS: [RegExp, Market][] = [
  [/india|bharat/i, { location_code: 2356, language_code: 'en', gl: 'in', hl: 'en', name: 'India' }],
  [/united states|\busa?\b|america/i, { location_code: 2840, language_code: 'en', gl: 'us', hl: 'en', name: 'United States' }],
  [/united kingdom|\buk\b|britain|england/i, { location_code: 2826, language_code: 'en', gl: 'uk', hl: 'en', name: 'United Kingdom' }],
  [/canada/i, { location_code: 2124, language_code: 'en', gl: 'ca', hl: 'en', name: 'Canada' }],
  [/australia/i, { location_code: 2036, language_code: 'en', gl: 'au', hl: 'en', name: 'Australia' }],
  [/emirates|\buae\b|dubai/i, { location_code: 2784, language_code: 'en', gl: 'ae', hl: 'en', name: 'United Arab Emirates' }],
  [/singapore/i, { location_code: 2702, language_code: 'en', gl: 'sg', hl: 'en', name: 'Singapore' }],
];
/** The market from the goals' words ("India, English" …). Worldwide in English when it's not one we know. */
export function marketOf(text = ''): Market {
  return MARKETS.find(([re]) => re.test(text))?.[1] ?? { language_code: 'en', gl: 'us', hl: 'en', name: 'Worldwide' };
}

// ---------------------------------------------------------------- which sources this business has
export async function connected(bid: number) {
  const [d4s, treg, chrome] = await Promise.all([secretOf(bid, 'dataforseo'), secretOf(bid, 'treg'), dbg.alive()]);
  return { dataforseo: !!d4s?.key, treg: !!treg?.key, debug_chrome: !!chrome, autocomplete: true };
}

// ---------------------------------------------------------------- DataForSEO, direct or through treg
type Paid = 'dataforseo' | 'treg';
async function d4s(bid: number, via: Paid, path: string, task: Record<string, unknown>) {
  const sec = await secretOf(bid, via);
  if (!sec?.key) throw new Error(`${SOURCE_NAME[via]} isn’t connected.`);
  const base = via === 'treg' ? `${process.env.FF_TREG_API || 'https://treg.to'}/call/dataforseo` : (process.env.FF_DATAFORSEO_API || 'https://api.dataforseo.com/v3');
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (via === 'treg') headers['X-Treg-Token'] = sec.key; else headers.Authorization = `Basic ${Buffer.from(sec.key).toString('base64')}`;
  const res = await fetch(`${base}${path}`, { method: 'POST', headers, body: JSON.stringify([task]), signal: AbortSignal.timeout(120_000) });
  const j: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${SOURCE_NAME[via]} answered ${res.status}: ${j.status_message || j.message || j.detail || 'no detail'}`);
  const t = j.tasks?.[0];
  if (!t || t.status_code !== 20000) throw new Error(`${SOURCE_NAME[via]}: ${t?.status_message || j.status_message || 'no result'}`);
  const cost = via === 'treg' ? Number(res.headers.get('x-treg-cost-micro') ?? 0) / 1e6 : Number(t.cost ?? j.cost ?? 0);
  return { result: t.result ?? [], cost };
}
const loc = (m: Market) => ({ ...(m.location_code ? { location_code: m.location_code } : {}), language_code: m.language_code });
/** Which paid route to use: the one asked for, else DataForSEO direct, else treg. */
async function paidRoute(bid: number, want?: Source): Promise<Paid | null> {
  const c = await connected(bid);
  if (want === 'dataforseo' || want === 'treg') return c[want] ? want : null;
  return c.dataforseo ? 'dataforseo' : c.treg ? 'treg' : null;
}

// ---------------------------------------------------------------- keywords
/** Real wording people type: Google's autocomplete for the seed, plus "seed a…z" when asked for more. Free. */
export async function autocomplete(seed: string, m: Market, more = false): Promise<string[]> {
  const base = process.env.FF_SUGGEST_API || 'https://suggestqueries.google.com/complete/search';
  const one = async (q: string) => {
    const r = await fetch(`${base}?client=firefox&hl=${m.hl}&gl=${m.gl}&q=${encodeURIComponent(q)}`, { signal: AbortSignal.timeout(10_000) });
    const buf = Buffer.from(await r.arrayBuffer());
    const j = JSON.parse(new TextDecoder(/charset=([\w-]+)/i.exec(r.headers.get('content-type') ?? '')?.[1] ?? 'utf-8').decode(buf));
    return (j?.[1] ?? []) as string[];
  };
  const seeds = more ? [seed, ...'abcdefghijklmnopqrstuvwxyz'.split('').map((c) => `${seed} ${c}`)] : [seed];
  const out = new Set<string>();
  for (const s of seeds) for (const x of await one(s).catch(() => [])) out.add(x.toLowerCase());
  return [...out];
}
export async function keywordIdeas(bid: number, seed: string, m: Market, o: { source?: Source; limit?: number } = {}): Promise<KeywordRow[]> {
  if (o.source === 'autocomplete' || !o.source && !(await paidRoute(bid))) {
    return (await autocomplete(seed, m, true)).slice(0, o.limit ?? 100).map((keyword) => ({ keyword, volume: null, source: 'autocomplete', at: now() }));
  }
  const via = await paidRoute(bid, o.source);
  if (!via) throw new Error(`${SOURCE_NAME[o.source!] ?? o.source} isn’t connected.`);
  const { result } = await d4s(bid, via, '/dataforseo_labs/google/related_keywords/live', { keyword: seed, ...loc(m), location_code: m.location_code ?? 2840, depth: 2, limit: o.limit ?? 100 });
  return (result[0]?.items ?? []).map((it: any) => {
    const k = it.keyword_data ?? {}, info = k.keyword_info ?? {};
    return { keyword: k.keyword, volume: info.search_volume ?? null, cpc: info.cpc ?? null, competition: info.competition_level ?? null, difficulty: k.keyword_properties?.keyword_difficulty ?? null, source: via, at: now() };
  }).filter((r: KeywordRow) => r.keyword);
}
/** Monthly searches for a list of keywords (one paid call covers up to 1,000). */
export async function keywordVolumes(bid: number, keywords: string[], m: Market, o: { source?: Source } = {}): Promise<{ rows: KeywordRow[]; cost: number }> {
  const via = await paidRoute(bid, o.source);
  if (!via) throw new Error('Search volumes need DataForSEO or treg connected, or Keyword Planner in Chrome (a run of its own).');
  const { result, cost } = await d4s(bid, via, '/keywords_data/google_ads/search_volume/live', { keywords: keywords.slice(0, 1000), ...loc(m) });
  const rows = result.map((r: any) => ({ keyword: r.keyword, volume: r.search_volume ?? null, cpc: r.cpc ?? null, competition: r.competition ?? null, source: via, at: now() }));
  return { rows, cost };
}

// ---------------------------------------------------------------- Google results
const domainOf = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
export async function serp(bid: number, query: string, m: Market, o: { source?: Source } = {}): Promise<SerpResult> {
  const via = o.source === 'debug_chrome' ? null : await paidRoute(bid, o.source);
  if (!via) {
    if (o.source && o.source !== 'debug_chrome') throw new Error(`${SOURCE_NAME[o.source]} isn’t connected.`);
    const r = await free(bid, 'google', () => dbg.googleSerp(query, { hl: m.hl, gl: m.gl }), serpKey(query, m));
    return { query, results: r.results, ai: r.ai, paa: r.paa, source: 'debug_chrome', at: now() };
  }
  const { result, cost } = await d4s(bid, via, '/serp/google/organic/live/advanced', { keyword: query, ...loc(m), location_code: m.location_code ?? 2840, depth: 20 });
  const items: any[] = result[0]?.items ?? [];
  const results = items.filter((i) => i.type === 'organic').map((i) => ({ pos: i.rank_group, url: i.url, domain: domainOf(i.url) || i.domain, title: i.title ?? '' }));
  const aio = items.find((i) => i.type === 'ai_overview');
  const ai = aio ? { text: (aio.items ?? []).map((x: any) => x.text ?? x.markdown ?? '').join('\n').trim() || aio.text || aio.markdown || '', links: [...new Set<string>((aio.references ?? []).map((r: any) => r.url).filter(Boolean))] } : null;
  const paa = [...new Set<string>(items.filter((i) => i.type === 'people_also_ask').flatMap((i) => (i.items ?? []).map((x: any) => String(x.title ?? '').trim())).filter(Boolean))].slice(0, 12);
  return { query, results, ai, paa, source: via, at: now(), cost };
}

/** Every free read (debug Chrome) goes through here (SEO 1.7.0): a robot check, wherever it happens, asks the owner to
 *  solve it (a Flash task, lib/robot.ts), then the error goes on to the caller as before. Steps that start again by
 *  themselves once it's solved also tell robot.ts their run (raiseRobot with ctx.run). */
/**
 * A free read in Debug Chrome. Google (SEO 1.16.1): nothing while it has a break after a "403 Forbidden" page, a 403
 * starts that break, and a read with `cacheKey` from the last few hours is reused instead of asking Google again.
 */
export async function free<T>(bid: number, site: robot.RobotSite, read: () => Promise<T>, cacheKey?: string): Promise<T> {
  if (site === 'google') { const p = await gp.pausedUntil(); if (p) throw new dbg.EngineError(gp.pausedMessage(p), 'blocked'); }
  // A robot check waiting for the owner (1.17.0): the site isn't read again until it's solved. The caller sees a robot
  // check, so it keeps what it has and carries on once the owner has solved it.
  if (await robot.waitingOn(site)) throw new dbg.EngineError(robot.waitMessage(site), 'blocked');
  if (cacheKey) { const c = await gp.cached<T>(cacheKey); if (c) return c; }
  // Google's pace (1.17.0): at most 10 pages an hour, every step and business together. A read from the cache is free.
  if (site === 'google') { const until = await gp.takeGoogleRead(); if (until) throw new gp.PaceError(until); }
  try {
    const r = await read();
    if (cacheKey) await gp.remember(cacheKey, r).catch(() => {});
    return r;
  } catch (e: any) {
    if (site === 'google' && /403 Forbidden/.test(String(e?.message))) await gp.pauseGoogle(String(e.message)).catch(() => {});
    if (robot.isRobot(e?.message)) await robot.raiseRobot(bid, site).catch(() => {});
    throw e;
  }
}
const serpKey = (query: string, m: Market) => `serp|${query.trim().toLowerCase()}|${m.gl}|${m.hl}`;

// ---------------------------------------------------------------- AI answers
export async function aiAnswer(bid: number, engine: AiEngine, query: string, m: Market, o: { source?: Source } = {}): Promise<AiAnswer> {
  const via = o.source === 'debug_chrome' ? null : await paidRoute(bid, o.source);
  if (!via) {
    if (o.source && o.source !== 'debug_chrome') throw new Error(`${SOURCE_NAME[o.source]} isn’t connected.`);
    if (engine === 'ai_overview') {
      const r = await free(bid, 'google', () => dbg.googleSerp(query, { hl: m.hl, gl: m.gl }), serpKey(query, m));
      return { engine, query, text: r.ai?.text ?? '', links: r.ai?.links ?? [], items: (r.ai as any)?.items ?? [], source: 'debug_chrome', at: now() };
    }
    const r = engine === 'ai_mode' ? await free(bid, 'google', () => dbg.googleAiMode(query)) : await free(bid, 'chatgpt', () => dbg.chatgpt(query));
    return { engine, query, text: r.text, links: r.links, items: (r as any).items ?? [], source: 'debug_chrome', at: now() };
  }
  if (engine === 'ai_overview') {
    const s = await serp(bid, query, m, { source: via });
    return { engine, query, text: s.ai?.text ?? '', links: s.ai?.links ?? [], source: via, at: now(), cost: s.cost };
  }
  const path = engine === 'ai_mode' ? '/serp/google/ai_mode/live/advanced' : '/ai_optimization/chat_gpt/llm_scraper/live/advanced';
  const { result, cost } = await d4s(bid, via, path, { keyword: query, ...loc(m), location_code: m.location_code ?? 2840 });
  const r = result[0] ?? {};
  const items: any[] = r.items ?? [];
  const text = String(r.markdown ?? items.map((i) => i.markdown ?? i.text ?? '').join('\n')).trim();
  const links = [...new Set<string>([
    ...(r.sources ?? []).map((x: any) => x.url),
    ...items.flatMap((i) => [...(i.references ?? []), ...(i.sources ?? [])].map((x: any) => x.url)),
  ].filter(Boolean))];
  return { engine, query, text, links, source: via, at: now(), cost };
}

/** Is this business named or cited in an answer? Named = its name in the text; cited = a link to its site. */
/** Is the business in an AI answer? named: one of its names is in the text; cited: a source links to its site;
 *  position: its place when the answer is a numbered list (1 = listed first), else null.
 *  Names: a one-word name ("Pillar") must be written with a capital, so the ordinary word ("a pillar of") doesn't
 *  count; longer names and the domain match in any case. */
export function mentions(a: { text: string; links: string[]; items?: Pick[] }, names: string | string[], site: string) {
  const host = domainOf(site.startsWith('http') ? site : `https://${site}`);
  const res = nameMatchers(Array.isArray(names) ? names : [names]);
  const named = res.some((re) => re.test(a.text));
  const cited = !!host && a.links.some((l) => domainOf(l) === host || domainOf(l).endsWith(`.${host}`));
  return { named, cited, position: named ? (itemPosition(a.items ?? [], res) ?? listPosition(a.text, res)) : null };
}
/** The business's place among the answer's picks of the same kind (same tag, same depth): AI Mode lays its picks out as
 *  headings, not a numbered list. Null when no pick names it. */
export function itemPosition(items: Pick[], res: RegExp[]): number | null {
  const mine = items.find((x) => res.some((re) => re.test(x.t)));
  if (!mine) return null;
  const same = items.filter((x) => x.k === mine.k);
  return same.length >= 2 ? same.indexOf(mine) + 1 : null; // a single heading isn't a list
}
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function nameMatchers(names: string[]): RegExp[] {
  return [...new Set(names.map((n) => n.trim()).filter((n) => n.length >= 3))].map((n) =>
    /\s|\./.test(n) ? new RegExp(`(?<![\\p{L}\\p{N}])${esc(n)}(?![\\p{L}\\p{N}])`, 'iu')
      : new RegExp(`(?<![\\p{L}\\p{N}])${esc(n[0].toUpperCase() + n.slice(1))}(?![\\p{L}\\p{N}])`, 'u'));
}
/** The business's place in the answer's first numbered list ("1. Pillar …"): the item's title is the rest of its line,
 *  or the next line when the number stands alone. Null when there's no list, or it isn't one of the list's items. */
export function listPosition(text: string, res: RegExp[]): number | null {
  const lines = text.split('\n').map((l) => l.trim());
  let seenList = false;
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^(\d{1,2})[.)]\s*(.*)$/);
    if (!m) continue;
    if (m[1] === '1' && seenList) break; // a second list (follow-up questions, steps): stop at the first
    seenList = true;
    let title = m[2];
    for (let j = i + 1; !title && j < lines.length && j < i + 4; j++) title = lines[j];
    if (res.some((re) => re.test(title.slice(0, 80)))) return Number(m[1]);
  }
  return null;
}
