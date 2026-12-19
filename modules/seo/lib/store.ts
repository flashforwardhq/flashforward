// SEO & AEO's own reads and writes. Only its seo_* tables (migrations/*_seo_*.sql); anything shared (items, tasks,
// facts) goes through src/store.ts. What's here:
//   seo_sites      one row per business: website, source (folder / GitHub / URL), goals, Search Console settings and totals
//   seo_pages      the site's pages from the sitemap, each with its source file and what the crawl read
//   seo_gsc_daily  Search Console by day (clicks, impressions, CTR, position)
//   seo_gsc_top    top searches and pages: 'query' and 'page' for 28 days, 'query7' for the last 7 days
//   seo_audits / seo_checks   each audit and every check result
//   seo_tasks      the Game plan: status (noted: kept for the first report; todo, doing, you, done, dropped), run_at (when Flash works it), ask (Flash's
//                  question and the answer), worked (pages done so far), feedback (what the owner said about drafts)
//   seo_keywords / seo_questions / seo_ai_runs   targets, buyer questions, and each engine's answer to each question
// Task timing (scheduleTasks) lives here too, so plan() and the audit use the same rule.
import { q, tx } from '../../../src/db.ts';
import { agentLimit, defaultAgent, savedAgent } from '../../../src/agents.ts';
import { putTask, setTask } from '../../../src/store.ts';
import { businessLoop, startOfDay } from '../../../src/loop-settings.ts';
import { siteStage } from './stage.ts';

export type Check = { ok: boolean; note?: string; at: string; [k: string]: unknown };
export type Site = {
  url: string; platform: string; host: string;
  source: '' | 'folder' | 'github'; folder: string; repo: string; branch: string;
  publish: '' | 'live' | 'pr';
  /** The most new pages Flash starts a month (Setup → Settings); null (Auto, the default) uses the site's stage. */
  new_pages_month?: number | null; // null: Auto, the stage's number (lib/stage.ts)
  /** The owner paused publishing (Game plan → Pause): approved fixes wait until they resume. Off by default, because
   *  approving a fix is the go-ahead to publish it. */
  publish_paused: boolean;
  /** Minutes from the first approval until everything approved goes live at once (1.23.0); 0: each one right away. */
  publish_every: number;
  /** Names an AI answer may use for the business ("Pillar", "Pillar AI"); empty: made from its name and domain. */
  brand_names: string[];
  goals: { market?: string; lead?: string; buyers?: string };
  gsc_via: '' | 'key' | 'chrome'; gsc_property: string; gsc_totals: any;
  /** The Google account (email) that sees the property in Chrome (1.10.0); empty: not found yet. lib/gsc-account.ts */
  gsc_account: string;
  /** What Search Console says about the site's sitemaps (1.18.0), read weekly with the indexing report. */
  gsc_sitemaps?: import('./checks.ts').GscSitemaps | null;
  checks: Record<string, Check>;
  /** The monthly trust review's verdict (lib/trust.ts): topic level, reputation, summary. */
  trust?: { level?: string; why?: string; reputation?: string; summary?: string; at?: string; doc?: string };
  /** 'report' (new sites, 1.5.0): every research step first, then the first report decides the Game plan. 'legacy': every
   *  business from before, which keeps the old flow. */
  first_pass: 'legacy' | 'report';
  /** When the first report released the Game plan; null until then. */
  first_report_at: string | null;
  /** What research's own steps read, for the next one (lib/research.ts → ResearchWork). */
  research_work: any;
};

const EMPTY: Site = { url: '', platform: '', host: '', source: '', folder: '', repo: '', branch: '', publish: '', publish_paused: false, publish_every: 0, brand_names: [], goals: {}, gsc_via: '', gsc_property: '', gsc_account: '', gsc_totals: {}, checks: {}, first_pass: 'report', first_report_at: null, research_work: {} };
const COLS = ['url', 'platform', 'host', 'source', 'folder', 'repo', 'branch', 'publish', 'publish_paused', 'publish_every', 'brand_names', 'goals', 'gsc_via', 'gsc_property', 'gsc_account', 'gsc_totals', 'checks', 'new_pages_month', 'trust', 'first_pass', 'first_report_at', 'research_work', 'gsc_sitemaps'] as const;
const JSONB = new Set(['goals', 'gsc_totals', 'checks', 'brand_names', 'trust', 'research_work', 'gsc_sitemaps']);

/** Checks that belong to this computer, not to one business: saved once (in settings) for every business. */
const MACHINE = new Set(['claude_chrome', 'debug_chrome', 'google_download']);
async function machineChecks(): Promise<Record<string, Check>> {
  const [r] = await q(`SELECT value FROM settings WHERE key = 'seo_computer'`);
  return r?.value ?? {};
}

export async function getSite(bid: number): Promise<Site> {
  const [[r], m, agent] = await Promise.all([q(`SELECT ${COLS.join(', ')} FROM seo_sites WHERE business_id = $1`, [bid]), machineChecks(), savedAgent()]);
  const s = r ? { ...EMPTY, ...r } : { ...EMPTY };
  return { ...s, checks: forAgent({ ...s.checks, ...m }, agent?.id ?? defaultAgent()) };
}

// Each agent CLI works in its own browser (1.24.1): Claude Code in the owner's Chrome through Claude in Chrome, Codex
// and Antigravity in FlashForward's own profile. The Chrome check and Keyword Planner are kept for each one, so
// switching the agent and back never asks for them again. The checks read here are always the current agent's.
const snap = (c: Check) => { const { agents: _a, profiles: _p, remembered: _r, choices: _c, tab: _t, chosen: _ch, ...keep } = c; return keep as Check; };
/** The Chrome check of each agent it was run with (the last one first saved before 1.19.0 counts for its agent). */
export function chromeByAgent(c: Check | undefined): Record<string, Check> {
  if (!c) return {};
  return { ...(c.agents as Record<string, Check> | undefined), ...(c.agents ? {} : { [String(c.agent ?? 'claude')]: snap(c) }) };
}
/** Keyword Planner's last good check in each profile ('claude' or 'dedicated'), with the current one if it's good. */
export function plannerByProfile(c: Check | undefined): Record<string, Check> {
  const by = { ...(c?.profiles as Record<string, Check> | undefined) };
  if (c?.ok && typeof c.profile === 'string') by[c.profile] = snap(c);
  return by;
}
function forAgent(checks: Record<string, Check>, agent: string): Record<string, Check> {
  const out = { ...checks };
  const chrome = checks.claude_chrome;
  const mine = chromeByAgent(chrome)[agent];
  if (chrome && mine && (chrome.agent ?? 'claude') !== agent) out.claude_chrome = { ...mine, agent, agents: chromeByAgent(chrome) };
  const planner = checks.planner;
  const profile = agent === 'claude' ? 'claude' : 'dedicated';
  const good = (planner?.profiles as Record<string, Check> | undefined)?.[profile];
  if (planner?.profile && planner.profile !== profile && good?.ok) {
    out.planner = { ...good, profile, remembered: planner.remembered, profiles: plannerByProfile(planner) };
  }
  return out;
}
/** Save the Chrome check for this agent, keeping the other agents' (1.24.1). */
export async function setChromeCheck(bid: number, c: Omit<Check, 'at'> & { agent: string }) {
  const at = new Date().toISOString();
  const agents = { ...chromeByAgent((await machineChecks()).claude_chrome), [c.agent]: { ok: c.ok, note: c.note ?? '', at, agent: c.agent } };
  await setCheck(bid, 'claude_chrome', { ...c, agents });
}
export async function patchSite(bid: number, patch: Partial<Site>) {
  const keys = Object.keys(patch).filter((k) => (COLS as readonly string[]).includes(k));
  if (!keys.length) return;
  const vals = keys.map((k) => (JSONB.has(k) ? JSON.stringify((patch as any)[k]) : (patch as any)[k]));
  await q(`INSERT INTO seo_sites (business_id, ${keys.join(', ')}) VALUES ($1, ${keys.map((_, i) => `$${i + 2}`).join(', ')})
           ON CONFLICT (business_id) DO UPDATE SET ${keys.map((k) => `${k} = EXCLUDED.${k}`).join(', ')}, updated_at = now()`, [bid, ...vals]);
}
/** Save one setup check ({ ok, note }), keeping the others. This computer's checks are shared by every business. */
export async function setCheck(bid: number, id: string, c: Omit<Check, 'at'>) {
  if (MACHINE.has(id)) {
    await q(`INSERT INTO settings (key, value) VALUES ('seo_computer', jsonb_build_object($1::text, $2::jsonb))
             ON CONFLICT (key) DO UPDATE SET value = settings.value || EXCLUDED.value, updated_at = now()`, [id, JSON.stringify({ ...c, at: new Date().toISOString() })]);
    return;
  }
  await q(`INSERT INTO seo_sites (business_id, checks) VALUES ($1, jsonb_build_object($2::text, $3::jsonb))
           ON CONFLICT (business_id) DO UPDATE SET checks = seo_sites.checks || jsonb_build_object($2::text, $3::jsonb), updated_at = now()`,
  [bid, id, JSON.stringify({ ...c, at: new Date().toISOString() })]);
}

export async function savePages(bid: number, pages: { url: string; path: string; file: string; via: string }[]) {
  await q('DELETE FROM seo_pages WHERE business_id = $1', [bid]);
  for (let i = 0; i < pages.length; i += 200) {
    const part = pages.slice(i, i + 200);
    await q(`INSERT INTO seo_pages (business_id, url, path, file, found_via) SELECT $1, * FROM unnest($2::text[], $3::text[], $4::text[], $5::text[]) ON CONFLICT DO NOTHING`,
      [bid, part.map((p) => p.url), part.map((p) => p.path), part.map((p) => p.file), part.map((p) => p.via)]);
  }
}
/** Pages the audit found that setup didn't list (1.18.0): by following links, or added to the sitemap since. Added,
 *  never replacing what's there. `file`: its source file when Flash can tell. */
export async function addPages(bid: number, pages: { url: string; path: string; file: string; via: 'sitemap' | 'link' }[]) {
  if (!pages.length) return 0;
  const r = await q(`INSERT INTO seo_pages (business_id, url, path, file, found_via) SELECT $1, * FROM unnest($2::text[], $3::text[], $4::text[], $5::text[])
                     ON CONFLICT DO NOTHING RETURNING id`, [bid, pages.map((p) => p.url), pages.map((p) => p.path), pages.map((p) => p.file), pages.map((p) => p.via)]);
  return r.length;
}
export async function listPages(bid: number, limit = 500) {
  return q(`SELECT url, path, file, title, status, facts, found_via AS via FROM seo_pages WHERE business_id = $1 ORDER BY path LIMIT $2`, [bid, limit]);
}

type GscRows = { daily?: any[]; queries: any[]; pages: any[]; queries7?: any[]; pages7?: any[]; queries90?: any[]; pages90?: any[] };
type DbWrite = (sql: string, params: unknown[]) => Promise<unknown>;

export async function saveGsc(bid: number, via: 'key' | 'chrome', d: GscRows,
  report?: { siteUrl: string; property: string; source: 'chrome'; totals: unknown }) {
  await tx(async (client) => {
    const { rows: [site] } = await client.query('SELECT url, gsc_via FROM seo_sites WHERE business_id = $1 FOR UPDATE', [bid]);
    if (report && site?.url !== report.siteUrl) throw new Error('The business website changed. Refresh setup and try again.');
    const write: DbWrite = (sql, params) => client.query(sql, params);
    await saveGscRows(write, bid, via, d);
    if (!report) return;
    await client.query(`UPDATE seo_sites SET gsc_totals = $2::jsonb, updated_at = now(), gsc_via = $3, gsc_property = $4 WHERE business_id = $1`,
    [bid, JSON.stringify(report.totals), report.source, report.property]);
  });
}

async function saveGscRows(write: DbWrite, bid: number, via: 'key' | 'chrome', d: GscRows) {
  await snapshotWeek(write, bid, via, d);
  for (const r of d.daily ?? []) {
    await write(`INSERT INTO seo_gsc_daily (business_id, day, clicks, impressions, ctr, position) VALUES ($1, $2, $3, $4, $5, $6)
             ON CONFLICT (business_id, day) DO UPDATE SET clicks = EXCLUDED.clicks, impressions = EXCLUDED.impressions, ctr = EXCLUDED.ctr, position = EXCLUDED.position`,
    [bid, r.keys?.[0] ?? r.day, Math.round(r.clicks ?? 0), Math.round(r.impressions ?? 0), r.ctr ?? 0, r.position ?? 0]);
  }
  await write('DELETE FROM seo_gsc_top WHERE business_id = $1', [bid]);
  // query90 / page90 (1.5.0): the 3-month export, so the first check of a target has a month before to compare with.
  for (const [kind, rows] of [['query', d.queries], ['page', d.pages], ['query7', d.queries7 ?? []], ['query90', d.queries90 ?? []], ['page90', d.pages90 ?? []]] as const) {
    for (const r of rows) {
      const key = String(r.keys?.[0] ?? r.key ?? '').trim();
      if (!key) continue;
      await write(`INSERT INTO seo_gsc_top (business_id, kind, key, clicks, impressions, ctr, position, via) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT DO NOTHING`,
        [bid, kind, key, Math.round(Number(r.clicks) || 0), Math.round(Number(r.impressions) || 0), Number(r.ctr) || 0, Number(r.position) || 0, via]);
    }
  }
}
/** Phase 7: one row per page and per search for this week (each night's read replaces the week's row, so the week
 *  keeps its last read). The 7-day numbers where Chrome exported them, else the 28 days. */
async function snapshotWeek(write: DbWrite, bid: number, via: 'key' | 'chrome', d: GscRows) {
  const x = new Date(); x.setHours(12, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  const week = x.toISOString().slice(0, 10);
  const sets: [string, any[], number][] = [
    ['query', d.queries7?.length ? d.queries7 : d.queries, d.queries7?.length ? 7 : 28],
    ['page', d.pages7?.length ? d.pages7 : d.pages, d.pages7?.length ? 7 : 28],
  ];
  for (const [kind, rows, days] of sets) {
    if (!rows?.length) continue;
    await write(`DELETE FROM seo_gsc_weekly WHERE business_id = $1 AND week = $2 AND kind = $3`, [bid, week, kind]);
    for (const r of rows.slice(0, 1000)) {
      const key = String(r.keys?.[0] ?? r.key ?? '').trim();
      if (!key) continue;
      await write(`INSERT INTO seo_gsc_weekly (business_id, week, kind, key, clicks, impressions, ctr, position, days) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT DO NOTHING`,
        [bid, week, kind, key, Math.round(Number(r.clicks) || 0), Math.round(Number(r.impressions) || 0), Number(r.ctr) || (Number(r.impressions) ? Number(r.clicks) / Number(r.impressions) : 0), Number(r.position) || 0, days]);
    }
  }
}

export async function gscData(bid: number) {
  const [daily, top] = await Promise.all([
    q(`SELECT to_char(day, 'YYYY-MM-DD') AS day, clicks, impressions, ctr, position FROM seo_gsc_daily WHERE business_id = $1 AND day > now() - interval '120 days' ORDER BY day`, [bid]),
    q(`SELECT kind, key, clicks, impressions, ctr, position, via, fetched_at FROM seo_gsc_top WHERE business_id = $1 ORDER BY clicks DESC, impressions DESC`, [bid]),
  ]);
  return { daily, queries: top.filter((r) => r.kind === 'query').slice(0, 25), pages: top.filter((r) => r.kind === 'page').slice(0, 25), queries7: top.filter((r) => r.kind === 'query7'), queriesAll: top.filter((r) => r.kind === 'query') };
}

// ---------------------------------------------------------------- the audit
export async function startAudit(bid: number, run: number | null) {
  const [r] = await q(`INSERT INTO seo_audits (business_id, run_id) VALUES ($1, $2) RETURNING id`, [bid, run]);
  return Number(r.id);
}
export async function saveChecks(bid: number, audit: number, rs: { check: string; page: string; status: string; detail: string }[]) {
  for (let i = 0; i < rs.length; i += 500) {
    const p = rs.slice(i, i + 500);
    await q(`INSERT INTO seo_checks (business_id, audit_id, check_id, page, status, detail)
             SELECT $1, $2, * FROM unnest($3::text[], $4::text[], $5::text[], $6::text[]) ON CONFLICT DO NOTHING`,
    [bid, audit, p.map((r) => r.check), p.map((r) => r.page), p.map((r) => r.status), p.map((r) => r.detail.slice(0, 500))]);
  }
}
export async function finishAudit(bid: number, audit: number, d: { pages: number; pass: number; warn: number; fail: number; summary?: string; doc?: string }) {
  await q(`UPDATE seo_audits SET pages = $3, pass = $4, warn = $5, fail = $6, summary = coalesce($7, summary), doc = coalesce($8, doc), finished_at = now()
           WHERE business_id = $1 AND id = $2`, [bid, audit, d.pages, d.pass, d.warn, d.fail, d.summary ?? null, d.doc ?? null]);
}
/** What the crawl read on each page (title, description, words…), kept on the page's row. */
export async function savePageFacts(bid: number, pages: { path: string; title: string; status: number; facts: Record<string, unknown> }[]) {
  for (const p of pages) {
    await q(`UPDATE seo_pages SET title = $3, status = $4, facts = $5 WHERE business_id = $1 AND path = $2`,
      [bid, p.path, p.title.slice(0, 300), String(p.status), JSON.stringify(p.facts)]);
  }
}
/** The last finished audit, and the one before it (to say what changed). */
export async function audits(bid: number, limit = 12) {
  return q(`SELECT id, pages, pass, warn, fail, summary, doc, started_at, finished_at FROM seo_audits
            WHERE business_id = $1 AND finished_at IS NOT NULL ORDER BY id DESC LIMIT $2`, [bid, limit]);
}
export async function checksOf(bid: number, audit: number) {
  return q(`SELECT check_id AS check, page, status, detail FROM seo_checks WHERE business_id = $1 AND audit_id = $2`, [bid, audit]);
}

// ---------------------------------------------------------------- the Game plan
export type PlanTask = {
  id?: number; title: string; why: string; steps: [string, string][]; proof: string;
  who: 'flash' | 'you' | 'both'; kind: string; impact: 'high' | 'medium' | 'low'; pages: string[]; check_id: string; due: string | null;
};
/** Is this a new site still before its first report? Then improvement tasks are written down as 'noted', not worked. */
export async function holdingTasks(bid: number) {
  const [r] = await q(`SELECT first_pass, first_report_at FROM seo_sites WHERE business_id = $1`, [bid]);
  return (r?.first_pass ?? 'report') === 'report' && !r?.first_report_at;
}
/**
 * Put tasks on the Game plan. `from` is the step that found them. A new site before its first report (1.5.0) keeps them
 * as 'noted': written in full, not scheduled, never worked, until the first report decides (lib/first-report.ts). Tasks
 * from the owner's own comments (`from: 'followup'`) are never held.
 */
export async function addTasks(bid: number, tasks: PlanTask[], o: { item?: string; audit?: number; from?: string }) {
  const hold = o.from !== 'followup' && (await holdingTasks(bid));
  let pos = Number((await q('SELECT coalesce(max(position), -1) + 1 AS next FROM seo_tasks WHERE business_id=$1', [bid]))[0].next);
  for (const t of tasks) {
    await q(`INSERT INTO seo_tasks (business_id, title, why, steps, proof, who, kind, impact, pages, check_id, due, item_id, audit_id, position, status, found_by)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)`,
    [bid, t.title, t.why, JSON.stringify(t.steps), t.proof, t.who, t.kind, t.impact, JSON.stringify(t.pages), t.check_id, t.due, o.item ?? null, o.audit ?? null, pos++, hold ? 'noted' : 'todo', o.from ?? (o.audit ? 'audit' : '')]);
  }
  if (!hold) await scheduleTasks(bid);
}
/** The tasks written down during the first pass, for the first report. */
export async function notedTasks(bid: number) {
  return q(`SELECT id, title, why, steps, proof, who, kind, impact, pages, check_id, found_by, to_char(created_at, 'YYYY-MM-DD') AS found_on
            FROM seo_tasks WHERE business_id = $1 AND status = 'noted' ORDER BY id`, [bid]);
}

// ---------------------------------------------------------------- working the plan (phase 5)
/** Slots are earliest starts. Keep assigned times across sleep, delays and later audits. */
export async function scheduleTasks(bid: number, now = new Date()) {
  await tx(async c => {
    const [b] = (await c.query('SELECT settings FROM businesses WHERE id=$1 FOR UPDATE', [bid])).rows;
    if (!b) return;
    const loop = businessLoop(b.settings);
    const rows = (await c.query(`SELECT id, run_at FROM seo_tasks WHERE business_id=$1
      AND status IN ('todo','doing','you') AND check_id NOT LIKE 'followup:%' AND check_id NOT LIKE 'backlinks:%'
      ORDER BY position, id FOR UPDATE`, [bid])).rows;
    const fresh = rows.filter(r => !r.run_at);
    if (!fresh.length) return;
    const taken = new Set(rows.filter(r => r.run_at).map(r => +r.run_at));
    const clock = new Intl.DateTimeFormat('en-GB', { timeZone: loop.tz, hourCycle: 'h23', hour: '2-digit', minute: '2-digit' });
    const { on, from, to } = loop.quiet;
    const minute = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3));
    const anchor = on ? minute(to) : 0;
    // Walk actual minutes so skipped and repeated local hours work across daylight saving changes.
    let at = Math.ceil(now.getTime() / 60000) * 60000;
    for (const task of fresh) {
      for (;; at += 60000) {
        const hm = clock.format(at);
        const quiet = on && from !== to && (from < to ? hm >= from && hm < to : hm >= from || hm < to);
        if (!quiet && (minute(hm) - anchor) % 15 === 0 && !taken.has(at)) break;
      }
      await c.query('UPDATE seo_tasks SET run_at=$2 WHERE id=$1', [task.id, new Date(at)]);
      at += 15 * 60000;
    }
  });
}
// ---------------------------------------------------------------- History (the History tab)
const STEP_WORDS: Record<string, string> = {
  audit: 'Site audit', research: 'Keyword research', questions: 'Buyer questions', ai_check: 'AI answers check', work_task: 'Game plan task',
  gsc_sync: 'Search Console', gsc_chrome: 'Search Console', planner_volumes: 'Keyword Planner', planner_check: 'Keyword Planner', kw_volumes: 'Search sizes',
  publish: 'Publishing', verify_live: 'Live check', check_chrome: 'Chrome check', debug_chrome: 'Debug Chrome', compare: 'Data sources',
  gsc_read: 'Search Console', research_seeds: 'Keyword research: seeds', kw_planner: 'Keyword Planner', serp_read: 'Google results', first_report: 'Your action plan',
  backlink_kit: 'Directory submission kit', backlink_qualify: 'Directory matching', backlink_submit: 'Directory submissions', backlink_badge_fix: 'Directory site badge', backlink_verify: 'Live backlink check',
  rank_watch: 'Ranking watch', serp_study: 'Competitor study', index_watch: 'Google indexing', review: 'Weekly review', trust_review: 'Trust review', summarize: 'Short versions of fixes', backlink_find: 'Directory listings',
};
export const stepWords = (step: string) => STEP_WORDS[step] ?? step.replace(/_/g, ' ');
/** Never "done work" (1.19.0): setup checks, and runs whose result is its own entry (a publish, its live check). */
const NOT_WORK = new Set(['check_chrome', 'debug_chrome', 'google_download', 'planner_check', 'publish', 'verify_live', 'summarize']);
/** Everything SEO & AEO did and the owner decided, newest first, built from the records themselves (runs, approvals,
 *  answers, publishes), so it can't drift from what happened. who: 'flash' or 'you'. */
export async function history(bid: number, limit = 200) {
  const [runs, items, asks, closed] = await Promise.all([
    q(`SELECT id, step, status, why, summary, error, coalesce(ended_at, started_at, created_at) AS at,
         coalesce(output ? 'carried', false) OR output->>'waitingFor' IS NOT NULL AS partial,
         CASE WHEN step = 'work_task' THEN (SELECT t.title FROM seo_tasks t WHERE t.business_id = runs.business_id AND t.id::text = runs.input->>'task') END AS task FROM runs
       WHERE business_id = $1 AND tool = 'seo' AND status IN ('done', 'failed') ORDER BY at DESC LIMIT $2`, [bid, limit]),
    q(`SELECT id, status, title, decided_at, payload FROM items WHERE business_id = $1 AND tool = 'seo' AND decided_at IS NOT NULL ORDER BY decided_at DESC LIMIT $2`, [bid, limit]),
    q(`SELECT id, title, ask FROM seo_tasks WHERE business_id = $1 AND ask->>'answer' IS NOT NULL AND ask->>'settled' IS NULL`, [bid]), // settled: given by the site's one byline answer, not typed again
    // Closed Game plan tasks: they leave the Game plan, so their details live here. A task that came with a plan the
    // owner discarded is already in History as that discard.
    q(`SELECT t.title, t.status, t.note, t.updated_at AS at FROM seo_tasks t LEFT JOIN items i ON i.id = t.item_id AND i.business_id = t.business_id
       WHERE t.business_id = $1 AND t.status IN ('done', 'dropped') AND (i.status IS NULL OR i.status <> 'discarded') ORDER BY t.updated_at DESC LIMIT $2`, [bid, limit]),
  ]);
  const ev: { at: string; who: 'flash' | 'you'; text: string; kind: string; ref?: string; undo?: string; report?: string; done?: { title: string; detail: string } }[] = [];
  for (const r of runs) {
    if (r.step === 'verify_live' && /Nothing to check/.test(r.summary)) continue;
    if (r.step === 'publish' && /Nothing approved/.test(r.summary)) continue;
    const head = STEP_WORDS[r.step] ?? r.step;
    const text = r.status === 'failed' ? `${head} didn’t finish: ${String(r.error).split('\n')[0].slice(0, 200)}` : (r.summary || head);
    // Flash did the work even when the owner started it; say so instead of crediting the owner.
    // An audit or research that finished links to its report (reports live under Research).
    const report = r.status === 'done' && (r.step === 'audit' || r.step === 'research' || r.step === 'first_report') ? '#/research' : undefined;
    ev.push({ at: r.at, who: 'flash', text: /^You /.test(r.why) ? `${text} (you started it)` : text, kind: r.step, report,
      // Finished work only: not a run that stopped part-way and carries on, a failure, or a setup check.
      ...(r.status === 'done' && !r.partial && !NOT_WORK.has(r.step) && !/^Skipped/.test(r.summary) && { done: { title: r.task ?? head, detail: String(r.summary ?? '').replace(new RegExp(`^${head}: `), '') } }) });
  }
  for (const i of items) {
    const p = i.payload ?? {}, fb = p.feedback;
    if (fb) ev.push({ at: fb.at ?? i.decided_at, who: 'you', kind: 'decide', text: fb.kind === 'edit' ? `Asked for edits on ${p.page ?? i.title}: “${fb.text}”` : `Discarded ${p.page ?? i.title}${fb.text ? `: “${fb.text}”` : ''}${fb.next === 'redo' ? ' (redo it)' : fb.next === 'later' ? ' (try next week)' : ''}` });
    else if (i.status !== 'ready') ev.push({ at: i.decided_at, who: 'you', kind: 'decide', text: `${i.status === 'discarded' ? 'Discarded' : 'Approved'} ${p.page ? `the fix for ${p.page}` : i.title}${p.changes?.length ? ` (${p.changes.length} change${p.changes.length > 1 ? 's' : ''})` : ''}` });
    if (p.publish?.at && p.publish.status !== 'error') ev.push({ at: p.publish.at, who: 'flash', kind: 'publish', ref: i.id, undo: p.publish.status === 'done' && p.publish.mode === 'live' ? i.id : undefined,
      ...(p.publish.status !== 'failed' && { done: { title: `Published ${p.page ?? i.title}`, detail: p.publish.mode === 'pr' ? 'As a pull request' : 'On your website' } }),
      text: p.publish.status === 'failed' ? `Couldn’t publish ${p.page}: ${p.publish.why}` : `Published ${p.page}${p.publish.commit ? ` (commit ${String(p.publish.commit).slice(0, 7)})` : ''}${p.publish.mode === 'pr' ? ' as a pull request' : ''}` });
    if (p.live?.at && ['ok', 'missing', 'unchecked'].includes(p.live.status)) ev.push({ at: p.live.at, who: 'flash', kind: 'live', ...(p.live.status === 'ok' && { done: { title: `Checked ${p.page} on the live site`, detail: 'The change is there' } }), text: p.live.status === 'ok' ? `Checked ${p.page} on the live site: the change is there` : p.live.status === 'missing' ? `${p.page}: the live page still doesn’t show the change` : `${p.page}: published, couldn’t check it by its words` });
    if (p.publish?.reverted) ev.push({ at: p.publish.reverted, who: 'you', kind: 'undo', text: `Undid the fix for ${p.page}: the old version is back` });
  }
  for (const t of closed) {
    const note = String(t.note ?? '').trim();
    const yours = /^You |your comment|You discarded/i.test(note);
    const head = t.status === 'done' ? `Done: ${t.title}` : `${yours ? 'Dropped' : 'Flash dropped'}: ${t.title}`;
    ev.push({ at: t.at, who: yours ? 'you' : 'flash', kind: t.status === 'done' ? 'task_done' : 'task_dropped', text: note && note !== 'Done' ? `${head} · ${note.slice(0, 300)}` : head });
  }
  for (const t of asks) ev.push({ at: t.ask.at, who: 'you', kind: 'answer', text: `Answered Flash: “${String(t.ask.q).slice(0, 120)}” → “${String(t.ask.answer).slice(0, 200)}”` });
  return ev.filter((e) => e.at).sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime()).slice(0, limit);
}

/** A published fix is waiting for its live check. */
export async function liveCheckDue(bid: number) {
  const [r] = await q(`SELECT 1 FROM items WHERE business_id = $1 AND tool = 'seo' AND status = 'posted' AND payload->'live'->>'status' = 'pending'
                       AND (payload->'live'->>'next')::timestamptz <= now() LIMIT 1`, [bid]);
  return !!r;
}
/** New pages: every target search whose page is "new" (research found no page meant to rank for it) gets one Game
 *  plan task, `kind: 'page'`, `check_id: 'newpage:<search>'`. Flash decides this itself (no approval): the page it
 *  drafts is what the owner approves. A task that was dropped isn't made again. Returns how many were added. */
export async function ensureNewPageTasks(bid: number) {
  const ks = await q(`SELECT k.keyword, k.volume, k.why FROM seo_keywords k WHERE k.business_id = $1 AND k.status = 'target' AND k.page = 'new'
                      AND NOT EXISTS (SELECT 1 FROM seo_tasks t WHERE t.business_id = k.business_id AND t.check_id = 'newpage:' || k.keyword)`, [bid]);
  if (!ks.length) return 0;
  const due = new Date(); due.setDate(due.getDate() + 14);
  await addTasks(bid, ks.map((k: any) => ({
    title: `Write a new page for “${k.keyword}”`,
    why: k.why || `People search “${k.keyword}”${k.volume ? ` about ${k.volume} times a month` : ''} and the site has no page for it, so it can’t rank.`,
    steps: [['flash', 'Flash drafts the page the way your site makes pages like it, with links from related pages'], ['you', 'You read it and approve it, or ask for changes'], ['flash', 'Flash publishes it and checks it’s live']],
    proof: 'The page is live and Ranking watch finds it on Google for the search',
    who: 'flash' as const, kind: 'page', impact: (k.volume ?? 0) >= 1000 ? 'high' as const : (k.volume ?? 0) >= 100 ? 'medium' as const : 'low' as const,
    pages: [], check_id: `newpage:${k.keyword}`, due: due.toISOString().slice(0, 10),
  })), { from: 'research' });
  return ks.length;
}

// A success starts a new failure history. Stops, sleep requeues and provider limits do not use a day.
export async function checkFailedDays(bid: number) {
  const rows = await q(`SELECT t.id, t.title, r.error, coalesce(r.ended_at,r.run_at) AS at, b.settings->>'tz' AS tz
    FROM seo_tasks t JOIN businesses b ON b.id=t.business_id
    JOIN runs r ON r.business_id=t.business_id AND r.input->>'task'=t.id::text
    WHERE t.business_id=$1 AND t.status IN ('todo','doing') AND t.replied_at IS NULL
      AND r.tool='seo' AND r.step='work_task' AND r.status='failed'
      AND NOT EXISTS (SELECT 1 FROM runs x WHERE x.business_id=$1 AND x.tool='seo' AND x.step='work_task'
        AND x.input->>'task'=t.id::text AND x.status IN ('done','running','queued') AND x.id > r.id)
    ORDER BY r.id DESC`, [bid]);
  const days = new Map<string, Set<number>>();
  for (const r of rows) {
    if (agentLimit(r.error, r.at)) continue;
    const failed = days.get(r.id) ?? new Set<number>();
    days.set(r.id, failed);
    if (failed.size >= 3) continue;
    failed.add(+startOfDay(businessLoop({ tz: r.tz }).tz, r.at));
    if (failed.size < 3) continue;
    const id = `t-seo-retry-${bid}-${r.id}`;
    await putTask(bid, { id, kind: 'fix', title: `${r.title} keeps failing`, tool: 'seo',
      flow: 'retry_step', step: 'work_task', input: { task: Number(r.id), retry: true }, mins: 2,
      sub: 'Flash tried on three different days. Check the task and try again when ready.' });
    await setTask(bid, id, 'open');
    await q(`UPDATE seo_tasks SET status='you', note='Waiting for you to retry in Ready for you'
      WHERE business_id=$1 AND id=$2 AND status IN ('todo','doing') AND replied_at IS NULL`, [bid,r.id]);
  }
}

// A job explicitly moved by the owner owns its new time, but only occupies the lane once due.
export async function gameTaskBusy(bid: number) {
  const [busy] = await q(`SELECT 1 FROM runs WHERE business_id=$1 AND tool='seo' AND step='work_task'
    AND (status='running' OR (status='queued' AND run_at <= now())) LIMIT 1`, [bid]);
  return Boolean(busy);
}

/** The next open task whose time has come (one tied to an approval still waiting isn't). */
export async function dueTask(bid: number) {
  await q(`UPDATE seo_tasks t SET run_at=r.run_at, status='todo', replied_at=NULL, note='Rescheduled by you'
    FROM runs r WHERE r.business_id=$1 AND t.business_id=r.business_id AND r.tool='seo' AND r.step='work_task'
      AND r.input->>'task'=t.id::text AND r.input->>'now'='true' AND r.status='queued' AND r.run_at > now()
      AND t.status IN ('todo','doing') AND t.run_at IS DISTINCT FROM r.run_at`, [bid]);
  // A terminal job keeps its queue key forever. Move its original due slot aside once.
  // A sleep retry is still queued, and a later reply or explicit postponement owns its new time.
  await q(`WITH last_job AS (
    SELECT DISTINCT ON (input->>'task') input->>'task' AS task, status, created_at, coalesce(ended_at, run_at) AS ended
    FROM runs WHERE business_id = $1 AND tool = 'seo' AND step = 'work_task'
    ORDER BY input->>'task', id DESC
  )
  UPDATE seo_tasks t SET status = 'todo', updated_at = now(), replied_at = NULL,
    run_at = (date_trunc('day', j.ended AT TIME ZONE coalesce(b.settings->>'tz','Asia/Kolkata')) + interval '1 day')
      AT TIME ZONE coalesce(b.settings->>'tz','Asia/Kolkata'),
    note = CASE WHEN j.status = 'skipped' THEN 'Stopped' ELSE 'Interrupted' END || ': waiting until the next day'
  FROM last_job j, businesses b
  WHERE t.business_id = $1 AND b.id = $1 AND t.id::text = j.task AND j.status IN ('skipped','failed')
    AND t.status IN ('todo','doing') AND t.run_at <= j.ended AND (t.replied_at IS NULL OR t.replied_at <= j.created_at) AND t.note <> 'Waiting for the agent usage limit to reset'
    AND t.check_id NOT LIKE 'followup:%' AND t.check_id NOT LIKE 'backlinks:%'`, [bid]);
  // A task left 'doing' by a run that didn't finish (a restart) goes back to the queue.
  // (Follow-ups on the owner's comments are run by core.follow_up, not here: check_id 'followup:<id>'.)
  if (!(await gameTaskBusy(bid))) await q(`UPDATE seo_tasks SET status = 'todo' WHERE business_id = $1 AND status = 'doing' AND check_id NOT LIKE 'followup:%' AND check_id NOT LIKE 'backlinks:%'`, [bid]);
  const [r] = await q(`SELECT t.id, t.worked, t.ask, t.run_at, t.title,
            (SELECT max(id) FROM runs WHERE business_id = $1 AND tool = 'seo' AND step = 'work_task'
              AND status NOT IN ('queued','running') AND input->>'task' = t.id::text) AS last_job FROM seo_tasks t LEFT JOIN items i ON i.id = t.item_id AND i.business_id = t.business_id
            WHERE t.business_id = $1 AND t.status = 'todo' AND t.check_id NOT LIKE 'followup:%' AND t.check_id NOT LIKE 'backlinks:%' AND t.run_at <= now() AND (t.item_id IS NULL OR i.status IS NULL OR i.status NOT IN ('ready', 'discarded'))
            ORDER BY t.replied_at NULLS LAST, t.run_at, t.position, t.id LIMIT 1`, [bid]);
  return r ?? null;
}
export async function getTask(bid: number, id: number) {
  const [r] = await q(`SELECT *, to_char(due, 'YYYY-MM-DD') AS due FROM seo_tasks WHERE business_id = $1 AND id = $2`, [bid, id]);
  return r ?? null;
}
type TaskPatch = { status?: string; ask?: unknown; worked?: string[]; note?: string; run_at?: Date | null; feedback?: unknown[]; replied_at?: Date | null };

export async function patchTask(bid: number, id: number, p: TaskPatch) {
  await writeTask(bid, id, p, q);
}

/** Read and merge under the same row lock so a progress save and an owner decision cannot overwrite each other. */
export async function mergeTask(bid: number, id: number, change: (current: any) => TaskPatch) {
  return tx(async c => {
    const [current] = (await c.query('SELECT * FROM seo_tasks WHERE business_id=$1 AND id=$2 FOR UPDATE', [bid, id])).rows;
    if (current) await writeTask(bid, id, change(current), (sql, args) => c.query(sql, args));
  });
}

async function writeTask(bid: number, id: number, p: TaskPatch, write: (sql: string, args: unknown[]) => Promise<unknown>) {
  const sets: string[] = [];
  const vals: unknown[] = [bid, id];
  for (const [k, v] of Object.entries(p)) {
    if (v === undefined) continue;
    vals.push(k === 'ask' || k === 'worked' || k === 'feedback' ? JSON.stringify(v) : v);
    sets.push(`${k} = $${vals.length}`);
  }
  if (sets.length) await write(`UPDATE seo_tasks SET ${sets.join(', ')}, updated_at = now() WHERE business_id = $1 AND id = $2`, vals);
}
/**
 * The Game plan. A task that came with a plan approval is a draft while that approval waits in Ready for you, and
 * leaves the plan if the approval is discarded. `draft` is true for those. Only open work (to do, in progress, waiting
 * for the owner): a task that is done, dropped or discarded leaves the Game plan and shows in History (the owner's rule
 * of 2026-12-05).
 */
export async function planTasks(bid: number) {
  return q(`SELECT t.id, t.title, t.why, t.steps, t.proof, t.who, t.kind, t.impact, t.pages, t.check_id,
                   to_char(t.due, 'YYYY-MM-DD') AS due, t.status, t.item_id, t.audit_id, t.updated_at, t.run_at, t.replied_at, t.ask, t.worked, t.note,
                   (i.status = 'ready') AS draft
            FROM seo_tasks t LEFT JOIN items i ON i.id = t.item_id AND i.business_id = t.business_id
            WHERE t.business_id = $1 AND t.status IN ('todo', 'doing', 'you') AND (t.item_id IS NULL OR i.status IS NULL OR i.status <> 'discarded')
            ORDER BY t.replied_at NULLS LAST, t.run_at NULLS LAST, t.position, t.id`, [bid]);
}
export async function setTaskStatus(bid: number, id: number, status: 'todo' | 'doing' | 'you' | 'done' | 'dropped', note?: string) {
  const r = await q(`UPDATE seo_tasks SET status = $3, note = coalesce($4, note), updated_at = now() WHERE business_id = $1 AND id = $2 RETURNING id`, [bid, id, status, note ?? null]);
  return r.length > 0;
}
/** Has an audit ever started for this business (finished or not)? */
export async function audited(bid: number) {
  return (await q(`SELECT 1 FROM seo_audits WHERE business_id = $1 LIMIT 1`, [bid])).length > 0;
}
/** The audit that's queued or running now, if any (its run id). */
export async function auditRunning(bid: number): Promise<number | null> {
  const [r] = await q(`SELECT id FROM runs WHERE business_id = $1 AND tool = 'seo' AND step = 'audit' AND status IN ('queued', 'running') ORDER BY id DESC LIMIT 1`, [bid]);
  return r ? Number(r.id) : null;
}
/** The latest run of one SEO step (its status and output), for showing a result again after a reload. */
export async function lastRun(bid: number, step: string) {
  const [r] = await q(`SELECT id, status, summary, error, output, ended_at FROM runs WHERE business_id = $1 AND tool = 'seo' AND step = $2 ORDER BY id DESC LIMIT 1`, [bid, step]);
  return r ?? null;
}

// ---------------------------------------------------------------- keywords, buyer questions, AI answers (phase 4)
export type Keyword = {
  keyword: string; volume?: number | null; vol_range?: string; cpc?: number | null; competition?: string | null; difficulty?: number | null;
  source?: string; found_via?: string; market?: string; serp?: Record<string, unknown>; fetched_at?: string | null;
};
/** Add keywords as ideas, or update the numbers of ones we have. Never turns a target back into an idea. */
export async function saveKeywords(bid: number, rows: Keyword[]) {
  for (const r of rows) {
    const k = r.keyword.trim().toLowerCase().slice(0, 200);
    if (!k) continue;
    await q(`INSERT INTO seo_keywords (business_id, keyword, volume, vol_range, cpc, competition, difficulty, source, found_via, market, serp, fetched_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
             ON CONFLICT (business_id, keyword) DO UPDATE SET
               volume = CASE WHEN $3::int IS NULL AND $4 = '' THEN seo_keywords.volume ELSE $3::int END,
               vol_range = CASE WHEN $3::int IS NULL AND $4 = '' THEN seo_keywords.vol_range ELSE $4 END,
               cpc = coalesce($5, seo_keywords.cpc), competition = CASE WHEN $6 = '' THEN seo_keywords.competition ELSE $6 END,
               difficulty = coalesce($7, seo_keywords.difficulty),
               source = CASE WHEN $3::int IS NULL AND $4 = '' THEN seo_keywords.source ELSE $8 END,
               market = CASE WHEN $10 = '' THEN seo_keywords.market ELSE $10 END,
               serp = CASE WHEN $11::jsonb = '{}'::jsonb THEN seo_keywords.serp ELSE $11::jsonb END,
               fetched_at = coalesce($12, seo_keywords.fetched_at), updated_at = now()`,
    [bid, k, r.volume ?? null, r.vol_range ?? '', r.cpc ?? null, r.competition ?? '', r.difficulty ?? null, r.source ?? '', r.found_via ?? '', r.market ?? '', JSON.stringify(r.serp ?? {}), r.fetched_at ?? null]);
  }
}
/** Make keywords targets: proposed with an approval (item), or straight away when the owner adds one. */
export async function setTargets(bid: number, rows: { keyword: string; page?: string; intent?: string; why?: string; score?: number | null }[], item: string | null) {
  for (const r of rows) {
    await q(`INSERT INTO seo_keywords (business_id, keyword, status, page, intent, why, score, item_id, found_via) VALUES ($1, $2, 'target', $3, $4, $5, $6, $7, 'you')
             ON CONFLICT (business_id, keyword) DO UPDATE SET status = 'target', page = $3, intent = $4, why = $5, score = $6, item_id = $7, updated_at = now()`,
    [bid, r.keyword.trim().toLowerCase().slice(0, 200), r.page ?? '', r.intent ?? '', r.why ?? '', r.score ?? null, item]);
  }
}
export async function setKeywordStatus(bid: number, keyword: string, status: 'idea' | 'target' | 'dropped') {
  const r = await q(`UPDATE seo_keywords SET status = $3, item_id = CASE WHEN $3 = 'target' THEN NULL ELSE item_id END, updated_at = now()
                     WHERE business_id = $1 AND keyword = $2 RETURNING keyword`, [bid, keyword.trim().toLowerCase(), status]);
  return r.length > 0;
}
/**
 * Every keyword. A target that came with an approval still waiting in Ready for you is a draft; if that approval was
 * discarded the keyword goes back to being an idea.
 */
export async function keywords(bid: number) {
  const rows = await q(`SELECT k.keyword, k.status, k.volume, k.vol_range, k.cpc, k.competition, k.difficulty, k.source, k.found_via, k.market,
                               k.intent, k.page, k.why, k.score, k.serp, k.item_id, k.fetched_at, i.status AS item_status
                        FROM seo_keywords k LEFT JOIN items i ON i.id = k.item_id AND i.business_id = k.business_id
                        WHERE k.business_id = $1 ORDER BY k.score DESC NULLS LAST, k.volume DESC NULLS LAST, k.keyword`, [bid]);
  return rows.map((r: any) => {
    const lost = r.status === 'target' && r.item_status === 'discarded';
    return { ...r, status: lost ? 'idea' : r.status, draft: r.status === 'target' && r.item_status === 'ready' };
  });
}
/** Buyer questions, same rule as targets: drafts while their approval waits, gone if it's discarded. */
export async function questions(bid: number) {
  return q(`SELECT s.id, s.question, s.kind, s.status, s.item_id, s.position, s.source, (i.status = 'ready') AS draft
            FROM seo_questions s LEFT JOIN items i ON i.id = s.item_id AND i.business_id = s.business_id
            WHERE s.business_id = $1 AND (s.item_id IS NULL OR i.status IS NULL OR i.status <> 'discarded')
            ORDER BY s.status, s.position, s.id`, [bid]);
}
/** `source`: the real search a question comes from (research, since 1.3.0), kept with its numbers. */
export async function addQuestions(bid: number, qs: { question: string; kind: string; source?: Record<string, unknown> }[], item: string | null) {
  const [m] = await q(`SELECT coalesce(max(position), 0) AS p FROM seo_questions WHERE business_id = $1`, [bid]);
  let pos = Number(m.p) + 1;
  for (const x of qs) {
    await q(`INSERT INTO seo_questions (business_id, question, kind, item_id, position, source) VALUES ($1, $2, $3, $4, $5, $6)
             ON CONFLICT (business_id, question) DO UPDATE SET status = 'active', item_id = coalesce($4, seo_questions.item_id), source = coalesce($6, seo_questions.source)`,
    [bid, x.question.trim().slice(0, 300), x.kind, item, pos++, x.source ? JSON.stringify(x.source) : null]);
  }
}
export async function setQuestionStatus(bid: number, id: number, status: 'active' | 'dropped') {
  const r = await q(`UPDATE seo_questions SET status = $3, item_id = CASE WHEN $3 = 'active' THEN NULL ELSE item_id END WHERE business_id = $1 AND id = $2 RETURNING id`, [bid, id, status]);
  return r.length > 0;
}
/** The questions the AI check asks: active, and not waiting for approval. */
export async function liveQuestions(bid: number) {
  return (await questions(bid)).filter((x: any) => x.status === 'active' && !x.draft);
}
export type AiRun = {
  question_id: number; engine: string; source: string; answered: boolean; grounded: boolean; named: boolean; cited: boolean; position?: number | null; items?: { t: string; k: string }[];
  rivals: string[]; links: string[]; answer: string; error: string; cost: number; run_id: number | null;
  /** It failed (our glitch, a timeout, a block): kept, but not a result, so left out of the numbers (SEO 1.2.0). */
  failed?: boolean;
};
export async function saveAiRun(bid: number, r: AiRun) {
  await q(`INSERT INTO seo_ai_runs (business_id, question_id, engine, source, answered, grounded, named, cited, rivals, links, answer, error, cost, run_id, position, items, failed)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)`,
  [bid, r.question_id, r.engine, r.source, r.answered, r.grounded, r.named, r.cited, JSON.stringify(r.rivals), JSON.stringify(r.links), r.answer.slice(0, 20000), r.error.slice(0, 500), r.cost, r.run_id, r.position ?? null, JSON.stringify(r.items ?? []), !!r.failed]);
}
/** Score the saved AI answers again with the current names (no engine is asked again). Returns how many changed. */
export async function rescoreAi(bid: number) {
  const { mentions } = await import('./data.ts');
  const [names, site] = await Promise.all([brandNames(bid), getSite(bid)]);
  const rows = await q(`SELECT id, answer, links, items, named, cited, position FROM seo_ai_runs WHERE business_id = $1 AND answered`, [bid]);
  let changed = 0;
  for (const r of rows) {
    const m = mentions({ text: r.answer ?? '', links: r.links ?? [], items: r.items ?? [] }, names, site.url);
    if (m.named === r.named && m.cited === r.cited && (m.position ?? null) === (r.position ?? null)) continue;
    await q('UPDATE seo_ai_runs SET named = $2, cited = $3, position = $4 WHERE id = $1', [r.id, m.named, m.cited, m.position]);
    changed++;
  }
  return { changed, of: rows.length, names };
}

/** The names Flash looks for in AI answers: the owner's list (Setup → Settings), else made from the business name and
 *  domain: "Pillar", "Pillar AI", "Pillar app", "pillarapp.site". A name that is a domain ("Pillarapp.site") counts as
 *  its domain only. */
export async function brandNames(bid: number): Promise<string[]> {
  const [s, [b]] = await Promise.all([getSite(bid), q('SELECT name, site FROM businesses WHERE id = $1', [bid])]);
  if (s.brand_names?.length) return s.brand_names;
  const host = String(s.url || b?.site || '').replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');
  const name = String(b?.name ?? '').trim();
  const isDomain = /^[\w-]+\.[a-z]{2,}$/i.test(name);
  return [...new Set([...(name && !isDomain ? [name, `${name} AI`, `${name} app`] : []), ...(host ? [host] : [])])];
}

/** The AI answers of the last `days` days, per question and engine: runs, how many named or cited, and who's cited instead. */
export async function aiStats(bid: number, days = 28) {
  const rows = await q(`SELECT question_id, engine, source, answered, grounded, named, cited, rivals, links, position, at FROM seo_ai_runs
                        WHERE business_id = $1 AND at > now() - make_interval(days => $2) AND NOT failed ORDER BY at DESC`, [bid, days]);
  const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
  const out: Record<string, Record<string, any>> = {};
  for (const r of rows) {
    const e = ((out[r.question_id] ??= {})[r.engine] ??= { runs: 0, answered: 0, grounded: 0, named: 0, cited: 0, best: 0, last: r.at, sources: {} as Record<string, number>, rivals: {} as Record<string, number>, via: r.source });
    e.runs++;
    if (!r.answered) continue;
    e.answered++;
    if (!r.grounded) continue;
    e.grounded++; if (r.named) e.named++; if (r.cited) e.cited++;
    if (r.position && (!e.best || r.position < e.best)) e.best = r.position; // its best place in a list
    for (const d of new Set((r.links as string[]).map(host).filter(Boolean))) e.sources[d] = (e.sources[d] ?? 0) + 1;
    for (const n of r.rivals as string[]) e.rivals[n] = (e.rivals[n] ?? 0) + 1;
  }
  const top = (o: Record<string, number>) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, n]) => ({ k, n }));
  for (const qid of Object.keys(out)) for (const e of Object.values(out[qid])) { e.sources = top(e.sources); e.rivals = top(e.rivals); }
  return out;
}
/** Is a step of SEO queued or running now (its run id)? */
export async function stepRunning(bid: number, step: string): Promise<number | null> {
  const [r] = await q(`SELECT id FROM runs WHERE business_id = $1 AND tool = 'seo' AND step = $2 AND status IN ('queued', 'running') ORDER BY id DESC LIMIT 1`, [bid, step]);
  return r ? Number(r.id) : null;
}

/** Is a publish running or about to? One booked for later (approved changes going live together) isn't. */
export async function publishBusy(bid: number): Promise<number | null> {
  const [r] = await q(`SELECT id FROM runs WHERE business_id = $1 AND tool = 'seo' AND step = 'publish' AND (status = 'running' OR (status = 'queued' AND run_at <= now())) ORDER BY id DESC LIMIT 1`, [bid]);
  return r ? Number(r.id) : null;
}

/** Plans and targets used to be approvals. One still waiting goes live: its rows lose the link, the item leaves Ready for you. */
export async function retireApprovals(bid: number, kind: 'plan' | 'targets') {
  const items = await q(`SELECT id FROM items WHERE business_id = $1 AND tool = 'seo' AND kind = $2 AND status = 'ready'`, [bid, kind]);
  for (const { id } of items) {
    if (kind === 'plan') await q(`UPDATE seo_tasks SET item_id = NULL WHERE business_id = $1 AND item_id = $2`, [bid, id]);
    else {
      await q(`UPDATE seo_keywords SET item_id = NULL WHERE business_id = $1 AND item_id = $2`, [bid, id]);
      await q(`UPDATE seo_questions SET item_id = NULL WHERE business_id = $1 AND item_id = $2`, [bid, id]);
    }
    await q(`DELETE FROM items WHERE business_id = $1 AND id = $2 AND status = 'ready'`, [bid, id]);
  }
  return items.length;
}

/** The site's stage this month, from its pages and Search Console (lib/stage.ts); the owner's new-pages setting wins. */
export async function stageOf(bid: number, site?: Site) {
  const s = site ?? await getSite(bid);
  const [p] = await q(`SELECT count(*)::int AS n FROM seo_pages WHERE business_id = $1 AND (status IS NULL OR status < 400)`, [bid]);
  const t = s.gsc_totals ?? {};
  let imp: number | null = t.impressions != null ? Math.round(Number(t.impressions) * 28 / (Number(t.days) || 28)) : null;
  if (imp == null) { const [g] = await q(`SELECT sum(impressions)::int AS n, count(*)::int AS c FROM seo_gsc_top WHERE business_id = $1 AND kind = 'query'`, [bid]); imp = g?.c ? Number(g.n) : null; }
  const own = s.new_pages_month;
  return siteStage({ pages: p?.n ?? 0, impressions28: imp, ownerNewPages: own == null ? null : Number(own) });
}
