// Usage: what FlashForward spends on services that cost money or have limits (Claude, Gemini, OpenRouter,
// Instagram, ImgBB), so the Usage page can show it by module, step, service and business.
//
// Each call is recorded with a label: which business, module and step asked for it. The heartbeat sets the label
// around every run, and the server sets it around chat and uploads, so code deep inside (brain.ts, media.ts) never
// needs to be told. Recording never fails the work: an error here is logged and dropped.
import { AsyncLocalStorage } from 'node:async_hooks';
import { q } from './db.ts';

export type Label = { business: number | null; module: string; step: string; run: number | null };
const scope = new AsyncLocalStorage<Label>();

/** Run `fn` with every call inside it labelled (business, module, step, run). */
export const withLabel = <T>(label: Label, fn: () => T): T => scope.run(label, fn);
export const currentLabel = (): Label | undefined => scope.getStore();

export type Service = 'claude' | 'codex' | 'agy' | 'gemini' | 'openrouter' | 'instagram' | 'imgbb';
export type Use = {
  service: Service; model?: string; ok?: boolean;
  input?: number; output?: number; cacheRead?: number; cacheWrite?: number; turns?: number; units?: number; ms?: number;
  cost?: number; costKind?: 'reported' | 'estimated' | 'free' | 'unreported';
  /** Overrides the current label (e.g. publishing, which knows its business). */
  label?: Partial<Label>;
};

const int = (n: unknown) => (Number.isFinite(Number(n)) ? Math.max(0, Math.round(Number(n))) : 0);

export async function recordUse(u: Use): Promise<void> {
  const l = { business: null, module: 'app', step: '', run: null, ...currentLabel(), ...u.label };
  try {
    await q(`INSERT INTO usage (business_id, run_id, service, module, step, model, ok, input_tokens, output_tokens, cache_read, cache_write, turns, units, ms, cost_usd, cost_kind)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)`,
      [l.business, l.run, u.service, l.module, l.step, u.model ?? '', u.ok ?? true, int(u.input), int(u.output), int(u.cacheRead), int(u.cacheWrite),
        int(u.turns), int(u.units), int(u.ms), Number.isFinite(Number(u.cost)) ? Math.max(0, Number(u.cost)) : 0, u.costKind ?? 'reported']);
  } catch (e: any) {
    console.error(`[usage] couldn't record ${u.service}: ${e.message}`);
  }
}

/** Price list for services that don't report a cost, in US dollars per unit. Estimates: check the service's own page. */
export const PRICES: Record<string, { per: string; usd: number }> = {
  'gemini-2.5-flash-image': { per: 'picture', usd: 0.039 },
  // Up to 2K; Google's pricing page, checked 2026-11-28. Its thinking can add a little.
  'gemini-3-pro-image-preview': { per: 'picture', usd: 0.134 },
};

// ---------------------------------------------------------------- the Usage page
const TOKENS = 'input_tokens + output_tokens + cache_read + cache_write';
/** A run with several calls (make, then check) counts once; a call outside any run counts on its own. */
const runsOf = (t = '') => `count(DISTINCT coalesce('r' || ${t}run_id::text, 'c' || ${t}id::text))`;
const RUNS = runsOf();

type Totals = { claudeCalls: number; agentCalls: number; tokens: number; claudeUsd: number; pictures: number; pictureUsd: number; posts: number; hosted: number; usd: number };
const AGENT_SERVICES = "('claude', 'codex', 'agy')";
async function totals(since: string): Promise<Totals> {
  const [r] = await q(`SELECT
      count(*) FILTER (WHERE service = 'claude')::int AS "claudeCalls",
      count(*) FILTER (WHERE service IN ${AGENT_SERVICES})::int AS "agentCalls",
      coalesce(sum(${TOKENS}) FILTER (WHERE service IN ${AGENT_SERVICES}), 0)::float AS tokens,
      coalesce(sum(cost_usd) FILTER (WHERE service = 'claude'), 0)::float AS "claudeUsd",
      coalesce(sum(units) FILTER (WHERE service IN ('gemini', 'openrouter')), 0)::int AS pictures,
      coalesce(sum(cost_usd) FILTER (WHERE service IN ('gemini', 'openrouter')), 0)::float AS "pictureUsd",
      coalesce(sum(units) FILTER (WHERE service = 'instagram'), 0)::int AS posts,
      coalesce(sum(units) FILTER (WHERE service = 'imgbb'), 0)::int AS hosted,
      coalesce(sum(cost_usd), 0)::float AS usd
    FROM usage WHERE at >= ${since}`);
  return r as Totals;
}

/**
 * Everything the Usage page shows, across all businesses. `expected` gives each business's expected runs per step
 * for the next 7 days (from each tool's `expect`); steps it leaves out are forecast from the last 7 days.
 */
export async function usageSummary(expected: (bid: number, module: string) => Promise<Record<string, number> | null>) {
  const [today, week, month] = await Promise.all([
    totals(`date_trunc('day', now())`), totals(`now() - interval '7 days'`), totals(`now() - interval '30 days'`)]);
  const W = `at >= now() - interval '30 days'`;
  const [byModule, bySteps, byService, byBusiness, daily, recent, posts24, first] = await Promise.all([
    q(`SELECT module, ${RUNS}::int AS runs, count(*)::int AS calls, coalesce(sum(${TOKENS}), 0)::float AS tokens, coalesce(sum(cost_usd), 0)::float AS usd,
         coalesce(sum(units), 0)::int AS units, coalesce(sum(ms), 0)::float AS ms
       FROM usage WHERE ${W} GROUP BY module ORDER BY usd DESC, tokens DESC`),
    q(`SELECT module, step, ${RUNS}::int AS runs, count(*)::int AS calls, count(*) FILTER (WHERE NOT ok)::int AS failed,
         coalesce(sum(${TOKENS}), 0)::float AS tokens, coalesce(sum(output_tokens), 0)::float AS output, coalesce(sum(cost_usd), 0)::float AS usd,
         coalesce(sum(units), 0)::int AS units, coalesce(sum(ms), 0)::float AS ms, coalesce(sum(turns), 0)::int AS turns,
         string_agg(DISTINCT service, ',') AS services
       FROM usage WHERE ${W} GROUP BY module, step ORDER BY usd DESC, tokens DESC`),
    q(`SELECT service, count(*)::int AS calls, coalesce(sum(units), 0)::int AS units, coalesce(sum(${TOKENS}), 0)::float AS tokens,
         coalesce(sum(cost_usd), 0)::float AS usd, string_agg(DISTINCT cost_kind, ',') AS kinds
       FROM usage WHERE ${W} GROUP BY service ORDER BY usd DESC, calls DESC`),
    q(`SELECT u.business_id AS id, coalesce(b.name, 'No business') AS name, ${runsOf('u.')}::int AS runs, coalesce(sum(${TOKENS}), 0)::float AS tokens,
         coalesce(sum(u.cost_usd), 0)::float AS usd
       FROM usage u LEFT JOIN businesses b ON b.id = u.business_id WHERE u.${W} GROUP BY u.business_id, b.name ORDER BY usd DESC`),
    q(`SELECT to_char(d, 'YYYY-MM-DD') AS day,
         coalesce((SELECT sum(cost_usd) FROM usage WHERE at >= d AND at < d + interval '1 day'), 0)::float AS usd,
         coalesce((SELECT sum(${TOKENS}) FROM usage WHERE at >= d AND at < d + interval '1 day' AND service IN ${AGENT_SERVICES}), 0)::float AS tokens,
         coalesce((SELECT count(*) FROM usage WHERE at >= d AND at < d + interval '1 day' AND service IN ${AGENT_SERVICES}), 0)::int AS calls
       FROM generate_series(date_trunc('day', now()) - interval '29 days', date_trunc('day', now()), interval '1 day') AS d ORDER BY d`),
    q(`SELECT u.at, u.service, u.module, u.step, u.model, u.ok, (${TOKENS})::float AS tokens, u.output_tokens AS output, u.units, u.ms,
         u.cost_usd::float AS usd, u.cost_kind AS kind, coalesce(b.name, '') AS business
       FROM usage u LEFT JOIN businesses b ON b.id = u.business_id ORDER BY u.at DESC LIMIT 30`),
    q(`SELECT u.business_id AS id, b.name, coalesce(sum(u.units), 0)::int AS posts FROM usage u JOIN businesses b ON b.id = u.business_id
       WHERE u.service = 'instagram' AND u.at >= now() - interval '24 hours' GROUP BY u.business_id, b.name`),
    q(`SELECT min(at) AS at FROM usage`),
  ]);

  // Forecast: the average run of each step (last 30 days) × how many runs are expected in the next 7 days.
  const avg = new Map(bySteps.map((s: any) => [`${s.module}.${s.step}`, s]));
  const pace = await q(`SELECT business_id AS bid, module, step, ${RUNS}::int AS runs FROM usage
                        WHERE at >= now() - interval '7 days' GROUP BY business_id, module, step`);
  const counts = new Map<string, { n: number; basis: Set<string> }>();
  const add = (k: string, n: number, basis: string) => { const c = counts.get(k) ?? { n: 0, basis: new Set() }; c.n += n; c.basis.add(basis); counts.set(k, c); };
  const planned = new Map<string, Record<string, number> | null>();
  for (const r of pace as any[]) {
    const key = `${r.bid}:${r.module}`;
    if (r.bid != null && !planned.has(key)) planned.set(key, await expected(r.bid, r.module).catch(() => null));
    if (r.bid != null && planned.get(key)?.[r.step] != null) continue; // the tool's own number wins
    add(`${r.module}.${r.step}`, r.runs, 'pace');
  }
  // Tools' own expectations, for every business (including steps that haven't run this week).
  const bids = (await q(`SELECT id FROM businesses`)).map((r: any) => Number(r.id));
  for (const bid of bids) for (const module of ['social', 'seo']) {
    const key = `${bid}:${module}`;
    if (!planned.has(key)) planned.set(key, await expected(bid, module).catch(() => null));
    for (const [step, n] of Object.entries(planned.get(key) ?? {})) if (n > 0) add(`${module}.${step}`, n, 'plan');
  }
  const forecast = [...counts.entries()].map(([k, c]) => {
    const [module, step] = k.split('.');
    const a: any = avg.get(k);
    const per = a && a.runs ? { tokens: a.tokens / a.runs, usd: a.usd / a.runs, units: a.units / a.runs } : null;
    return { module, step, runs: c.n, basis: c.basis.has('plan') ? 'plan' : 'pace', known: !!per,
      tokens: per ? per.tokens * c.n : 0, usd: per ? per.usd * c.n : 0, units: per ? Math.round(per.units * c.n) : 0 };
  }).sort((x, y) => y.usd - x.usd || y.runs - x.runs);

  return { today, week, month, byModule, bySteps, byService, byBusiness, daily, recent, forecast, prices: PRICES,
    instagram: { limit: 50, last24: posts24 }, since: first[0]?.at ?? null };
}
