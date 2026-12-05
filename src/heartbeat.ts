// FROZEN LOOP CORE — DO NOT EDIT WITHOUT EXPLICIT OWNER APPROVAL (see AGENTS.md → The loop & RELEASING.md).
// Modules customize scheduling, lanes, timeouts, and retries in modules/<id>/module.ts (`steps` and `plan()`)
// or via runtime settings in src/loop-settings.ts — never by altering this scheduler.
//
// The heartbeat: FlashForward's one loop, shared by every business.
//
// Every tick (30 s by default) it starts jobs that are due. Every 15 minutes it also asks each tool what is due (plan),
// which is plain code and costs nothing. Jobs live in Postgres, so a crash, a restart or a laptop going to sleep loses
// nothing:
//   - a job is claimed with FOR UPDATE SKIP LOCKED and a lease, so it is never run twice at once;
//   - a job whose lease ran out (the process died) goes back in the queue;
//   - a failed job is retried once after a pause, then shown in Activity as failed;
//   - every step has a time limit, counting only time the computer was awake;
//   - a laptop that wakes for a few seconds with the lid closed (macOS "dark wakes") starts nothing: jobs wait until it
//     has been awake for 2 minutes, and a job that sleep interrupts goes back in the queue instead of failing
//     (src/wake.ts).
//
// Two lanes, so quick jobs never wait behind long ones (Step.lane): `quick` (posting, reading results: seconds) and
// `long` (Claude, research, Reels: minutes). Each lane runs up to its number of jobs at once (app-wide engine settings,
// 1 + 1 by default), and at most one per business, so one business can't fill the machine.
//
// Which job goes next, within a lane:
//   1. jobs the owner started from the dashboard;
//   2. jobs booked for a set time (a scheduled post), once due;
//   3. the rest in turn by business: the business that started a job least recently goes first.
// Each business's own settings (src/loop-settings.ts) decide what may run: a paused business runs nothing; in its quiet
// hours (on its own clock) only "anytime" steps run; once it has used its Claude runs for the day, thinking steps wait.
// Jobs the owner started skip quiet hours and the daily limit.
import { q, tx } from './db.ts';
import { think } from './brain.ts';
import { withLabel } from './usage.ts';
import { getSettings, listBusinesses } from './store.ts';
import { TOOLS as ALL_TOOLS, KNOWN_STEPS as ALL_KNOWN } from './tools/index.ts';
import { APP_VERSION, moduleVersion } from './version.ts';
import type { Planned, Step, Tool } from './tools/types.ts';
import { startWatch, stopWatch, justWoke, sleptMs, onSleep } from './wake.ts';
import { businessLoop, engineOf, inQuiet, startOfDay } from './loop-settings.ts';

// The tools the loop runs: every loaded module. Tests give it their own (useTools). Read only when used, never at
// load time: modules import this file, so the module list may not exist yet while it loads.
let testTools: Tool[] | null = null;
const tools = () => testTools ?? ALL_TOOLS;
const knownSteps = () => testTools ? testTools.flatMap((t) => Object.keys(t.steps).map((s) => `${t.id}.${s}`)) : ALL_KNOWN;
/** A tool by id, from the same list the loop runs (so tests' fake tools count too). */
export const toolById = (id: string) => tools().find((t) => t.id === id);
/** For tests: run these tools instead of the real modules. */
export function useTools(list: Tool[]) { testTools = list; }

const LEASE_MINUTES = 15;
const LEASE_RENEW_MS = 5 * 60_000;
const DEFAULT_TIMEOUT_MS = 10 * 60_000;
/** Postgres advisory lock taken while claiming, so two claims never both see a free slot. */
const CLAIM_LOCK = 4390;

export type Lane = 'quick' | 'long';
export const LANES: Lane[] = ['quick', 'long'];
export const laneOf = (s: Step): Lane => s.lane ?? (s.thinks || (s.timeoutMs ?? DEFAULT_TIMEOUT_MS) > 5 * 60_000 ? 'long' : 'quick');
/** "tool.step" of every loaded step that matches. */
const stepsWhere = (f: (s: Step) => boolean) => tools().flatMap((t) => Object.entries(t.steps).filter(([, s]) => f(s)).map(([id]) => `${t.id}.${id}`));
export const laneOfRun = (tool: string, step: string): Lane | null => { const s = toolById(tool)?.steps[step]; return s ? laneOf(s) : null; };

/**
 * Work the owner asked for from the dashboard: it starts now, any hour, past the daily limit (it still
 * counts toward it), and is tried once.
 */
export async function startNow(bid: number, tool: string, step: string, input: Record<string, unknown>, why: string) {
  const key = `${tool}.${step}:${bid}:${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const id = await enqueue(tool, { step, why, key, input: { ...input, now: true }, business: bid, maxAttempts: 1 });
  nudge();
  return id!;
}

export async function enqueue(tool: string, p: Planned) {
  const [r] = await q(`INSERT INTO runs (tool, step, why, dedupe_key, input, run_at, business_id, max_attempts) VALUES ($1, $2, $3, $4, $5, coalesce($6, now()), $7, $8)
                       ON CONFLICT (dedupe_key) DO NOTHING RETURNING id`,
  [tool, p.step, p.why, p.key, JSON.stringify(p.input ?? {}), p.runAt ?? null, p.business ?? null, p.maxAttempts ?? 2]);
  return r?.id as number | undefined;
}

/** Put runs whose process died back in the queue (or fail them if they've used their attempts). */
async function recover() {
  justWoke(); // notice any sleep gap (and fire lease renewals) before checking expired leases
  const runningIds = [...active.keys()];
  await q(`UPDATE runs SET status = CASE WHEN attempts < max_attempts THEN 'queued' ELSE 'failed' END,
                           error = CASE WHEN attempts < max_attempts THEN error ELSE 'Stopped part-way (FlashForward was closed or crashed).' END,
                           run_at = now(), lease_until = NULL
           WHERE status = 'running' AND lease_until < now() AND NOT (id = ANY($1::bigint[]))`, [runningIds]);
  // A queued run for a step that no longer exists (renamed or removed) would otherwise wait forever. A step of a module
  // skipped for its version still exists: its runs wait for the module to fit again.
  const known = knownSteps();
  await q(`UPDATE runs SET status = 'failed', error = 'This step no longer exists in FlashForward.', summary = tool || '.' || step || ' failed', ended_at = now()
           WHERE status = 'queued' AND NOT (tool || '.' || step = ANY($1))`, [known]);
}

/** Claude runs each business has started today, on its own clock. A retry is the same job, so it's counted once. */
export async function usedToday(businesses: { id: number; settings: Record<string, any> }[], now = new Date()) {
  if (!businesses.length) return new Map<number, number>();
  const rows = await q(`SELECT b.id, count(x.id)::int AS n
                          FROM unnest($1::bigint[], $2::timestamptz[]) AS b(id, since)
                          LEFT JOIN runs x ON x.business_id = b.id AND x.started_at >= b.since AND x.status <> 'queued'
                                          AND x.tool || '.' || x.step = ANY($3)
                         GROUP BY b.id`,
  [businesses.map((b) => b.id), businesses.map((b) => startOfDay(businessLoop(b.settings).tz, now)), stepsWhere((s) => !!s.thinks)]);
  return new Map(rows.map((r) => [Number(r.id), r.n as number]));
}

/** Which businesses can't run what, right now, by their own settings. */
async function blocked(now: Date) {
  const all = await q(`SELECT id, settings FROM businesses`);
  const used = await usedToday(all, now);
  const paused: number[] = [], quiet: number[] = [], over: number[] = [];
  for (const b of all) {
    const l = businessLoop(b.settings);
    if (l.paused) paused.push(b.id);
    if (inQuiet(l, now)) quiet.push(b.id);
    if ((used.get(b.id) ?? 0) >= l.dailyLimit) over.push(b.id);
  }
  return { paused, quiet, over };
}

/** Take the next job for a lane, if the lane has a free slot. */
async function claim(lane: Lane, slots: number, block: Awaited<ReturnType<typeof blocked>>) {
  const laneSteps = stepsWhere((s) => laneOf(s) === lane);
  if (!laneSteps.length) return null;
  return tx(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock($1)', [CLAIM_LOCK]);
    const { rows } = await c.query(`
      UPDATE runs SET status = 'running', attempts = attempts + 1, started_at = now(), ended_at = NULL,
                      lease_until = now() + make_interval(mins => $2)
       WHERE id = (
         SELECT r.id FROM runs r
          WHERE r.status = 'queued' AND r.run_at <= now()
            AND r.tool || '.' || r.step = ANY($1)
            AND (SELECT count(*) FROM runs x WHERE x.status = 'running' AND x.tool || '.' || x.step = ANY($1)) < $3
            AND NOT coalesce(r.business_id = ANY($4), false)
            AND ((r.input->>'now') = 'true' OR (
                  NOT coalesce(r.business_id = ANY($5) AND NOT (r.tool || '.' || r.step = ANY($7)), false)
              AND NOT coalesce(r.business_id = ANY($6) AND r.tool || '.' || r.step = ANY($8), false)))
            AND (r.business_id IS NULL OR NOT EXISTS (
                  SELECT 1 FROM runs x WHERE x.status = 'running' AND x.business_id = r.business_id AND x.tool || '.' || x.step = ANY($1)))
          ORDER BY coalesce((r.input->>'now') = 'true', false) DESC,
                   (r.attempts = 0 AND r.run_at > r.created_at + interval '1 minute') DESC,
                   (SELECT max(x.started_at) FROM runs x WHERE x.business_id = r.business_id) ASC NULLS FIRST,
                   r.run_at, r.id
          FOR UPDATE OF r SKIP LOCKED LIMIT 1)
      RETURNING *`,
    [laneSteps, LEASE_MINUTES, slots, block.paused, block.quiet, block.over, stepsWhere((s) => !!s.anytime), stepsWhere((s) => !!s.thinks)]);
    return rows[0] ?? null;
  });
}

// Runs in progress here, so you can stop one from the dashboard.
const live = new Map<number, AbortController>();
const stopped = new Set<number>();

/** A date and time the owner picked, which must be in the future (ISO with a zone, as the dashboard sends it). */
export function futureRunDate(raw: unknown): Date {
  const at = typeof raw === 'string' && /(?:Z|[+-]\d{2}:\d{2})$/.test(raw) ? new Date(raw) : new Date(NaN);
  if (!Number.isFinite(+at) || +at <= Date.now()) throw new Error('Choose a future date and time.');
  return at;
}

/**
 * Stop a run: a queued one never starts; a running one is stopped where it is and keeps what it saved.
 * With `at` (Stop and run again at…): the same step, with the same input, is also queued for that time. The owner
 * picked the time, so it runs then like work they started (any hour, past the daily limit) and is tried once.
 * A run that already ended (failed, say) can be booked again the same way.
 */
export async function stopRun(id: number, bid: number, at?: Date): Promise<{ ok: boolean; next?: { id: number; run_at: Date } }> {
  const [run] = await q('SELECT id, tool, step, why, input, status FROM runs WHERE id = $1 AND business_id = $2', [id, bid]);
  if (!run) return { ok: false };
  let ok = !!at;
  const [r] = await q(`UPDATE runs SET status = 'skipped', summary = $3, ended_at = now()
                       WHERE id = $1 AND business_id = $2 AND status = 'queued' RETURNING id`,
  [id, bid, at ? 'Stopped and moved' : 'Stopped before it started']);
  if (r) ok = true;
  else if (live.has(id)) { stopped.add(id); live.get(id)!.abort(); ok = true; }
  else if (run.status === 'queued' || run.status === 'running') {
    // A queued run may have been claimed between SELECT and UPDATE just before live.set() ran.
    await new Promise((res) => setTimeout(res, 10));
    if (live.has(id)) { stopped.add(id); live.get(id)!.abort(); ok = true; }
    else return { ok: false }; // running in another process
  }
  if (!at) return { ok };
  const step = toolById(run.tool)?.steps[run.step];
  if (!step) throw new Error('This step is no longer in FlashForward.');
  const { now: _now, ...input } = run.input ?? {};
  const nextId = await enqueue(run.tool, { step: run.step, why: run.why, key: `${run.tool}.${run.step}:${bid}:again:${id}:${+at}`,
    input: { ...input, now: true }, business: bid, runAt: at, maxAttempts: 1 });
  nudge();
  return { ok: true, next: nextId ? { id: nextId, run_at: at } : undefined };
}

async function execute(run: any) {
  const step: Step | undefined = toolById(run.tool)?.steps[run.step];
  const t0 = Date.now();
  if (!step) {
    await q(`UPDATE runs SET status = 'failed', error = $2, ended_at = now(), lease_until = NULL WHERE id = $1`, [run.id, `No step ${run.tool}.${run.step}`]);
    return;
  }
  const ctl = new AbortController();
  live.set(run.id, ctl);
  const timeout = step.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  // Progress is written at most every 400 ms, and drained once at the end before final status is written.
  let ended = false;
  let pending: unknown;
  let flushT: NodeJS.Timeout | null = null;
  let flushing: Promise<void> = Promise.resolve();
  const flush = () => {
    flushT = null;
    if (pending === undefined) return;
    const o = JSON.stringify(pending);
    pending = undefined;
    flushing = flushing.then(() => q('UPDATE runs SET output = $2 WHERE id = $1', [run.id, o]).then(() => {}, () => {}));
  };
  const progress = (o: unknown) => { if (!ended) { pending = o; flushT ??= setTimeout(flush, 400); } };
  const drainFlush = async () => { ended = true; if (flushT) { clearTimeout(flushT); flush(); } await flushing; };
  // Renew the lease while awake so steps longer than 15 min aren't swept by recover(); count only awake time for timeouts.
  let timedOut = false;
  let lastLease = t0;
  const renewLease = () => {
    lastLease = Date.now();
    void q(`UPDATE runs SET lease_until = now() + make_interval(mins => $2) WHERE id = $1 AND status = 'running'`, [run.id, LEASE_MINUTES]).catch(() => {});
  };
  const timer = setInterval(() => {
    if (Date.now() - t0 - sleptMs(t0) > timeout) { timedOut = true; ctl.abort(); }
    else if (!ended && Date.now() - lastLease >= LEASE_RENEW_MS) renewLease();
  }, 5_000);
  // Waking up: keep this run's lease, so it isn't taken for a dead run while it carries on.
  const offSleep = onSleep(renewLease);
  let abortT: NodeJS.Timeout | null = null;
  console.log(`[heartbeat] ${run.tool}.${run.step} #${run.id}: ${step.label}`);
  await q('UPDATE runs SET app_version = $2, module_version = $3 WHERE id = $1', [run.id, APP_VERSION, moduleVersion(run.tool)]).catch(() => {});
  try {
    const result = await Promise.race([
      // Every paid call inside the run (Claude, pictures, posting) is labelled with this run for the Usage page.
      withLabel({ business: run.business_id ?? null, module: run.tool, step: run.step, run: Number(run.id) }, () =>
        step.run({ business: run.business_id ?? null, run: run.id, progress, input: run.input, signal: ctl.signal, think: (o) => think({ ...o, signal: ctl.signal }), log: (m) => console.log(`[${run.tool}.${run.step}] ${m}`) })),
      new Promise<never>((_, rej) => ctl.signal.addEventListener('abort', () => {
        // Stopped by you: give the step a moment to save what it has, then stop waiting.
        if (stopped.has(run.id)) abortT = setTimeout(() => rej(new Error('Stopped by you.')), 3000);
        else rej(new Error(`Took longer than ${Math.round(timeout / 1000)} s, so it was stopped.`));
      }, { once: true })),
    ]);
    if (abortT) clearTimeout(abortT);
    await drainFlush();
    if (stopped.has(run.id)) {
      await q(`UPDATE runs SET status = 'skipped', summary = $2, output = coalesce($3::jsonb, output), error = '', ended_at = now(), ms = $4, lease_until = NULL WHERE id = $1 AND status = 'running'`,
        [run.id, `${step.label}: stopped by you`, result.output === undefined ? null : JSON.stringify(result.output), Date.now() - t0]);
    } else {
      await q(`UPDATE runs SET status = 'done', summary = $2, output = $3, error = '', ended_at = now(), ms = $4, lease_until = NULL WHERE id = $1 AND status = 'running'`,
        [run.id, result.summary, JSON.stringify(result.output ?? null), Date.now() - t0]);
    }
  } catch (e: any) {
    if (abortT) clearTimeout(abortT);
    await drainFlush();
    const msg = (timedOut ? `Took longer than ${Math.round(timeout / 1000)} s, so it was stopped.` : String(e?.message ?? e)).slice(0, 500);
    if (stopped.has(run.id)) {
      await q(`UPDATE runs SET status = 'skipped', summary = $2, error = '', ended_at = now(), ms = $3, lease_until = NULL WHERE id = $1 AND status = 'running'`,
        [run.id, `${step.label}: stopped by you`, Date.now() - t0]);
      return;
    }
    // The computer slept during the run and it then failed (Claude's connection dropped, say): that's the sleep, not the
    // step. Back in the queue without using an attempt, to start again 2 minutes after the computer is awake.
    const slept = sleptMs(t0);
    if (slept > 0 && !timedOut) {
      console.log(`[heartbeat] ${run.tool}.${run.step} #${run.id} was interrupted by sleep (${Math.round(slept / 60_000)} min); queued again`);
      await q(`UPDATE runs SET status = 'queued', attempts = greatest(attempts - 1, 0), error = '', ended_at = NULL, started_at = NULL, lease_until = NULL,
                      run_at = now() + interval '2 minutes', output = NULL WHERE id = $1 AND status = 'running'`, [run.id]);
      return;
    }
    const retry = run.attempts < run.max_attempts;
    console.error(`[heartbeat] ${run.tool}.${run.step} #${run.id} failed${retry ? ', will retry' : ''}: ${msg}`);
    await q(`UPDATE runs SET status = $2, error = $3, ended_at = now(), ms = $4, lease_until = NULL,
                    run_at = CASE WHEN $2 = 'queued' THEN now() + interval '5 minutes' ELSE run_at END,
                    summary = CASE WHEN $2 = 'failed' THEN $5 ELSE summary END
             WHERE id = $1 AND status = 'running'`, [run.id, retry ? 'queued' : 'failed', msg, Date.now() - t0, `${step.label} failed`]);
  } finally {
    clearInterval(timer);
    offSleep();
    live.delete(run.id);
    stopped.delete(run.id);
  }
}

// Jobs running in this process, by run id.
const active = new Map<number, Promise<void>>();
let lastPlan = 0;

/** Start due jobs in every lane's free slots, up to `max`. Returns the jobs it started. */
async function fill(now: Date, max: number): Promise<Promise<void>[]> {
  // Just woke from sleep (maybe only for a few seconds, lid closed): start nothing until it's been awake 2 minutes.
  if (stopping || max <= 0 || justWoke()) return [];
  const engine = engineOf(await getSettings());
  const started: Promise<void>[] = [];
  for (const lane of LANES) {
    while (!stopping && started.length < max) {
      // Judged afresh for every job: one just started (or already finished) may have used a business's last Claude run.
      const run = await claim(lane, engine[lane], await blocked(now));
      if (!run || stopping) {
        if (run) await q(`UPDATE runs SET status = 'queued', attempts = greatest(attempts - 1, 0), started_at = NULL, lease_until = NULL WHERE id = $1 AND status = 'running'`, [run.id]).catch(() => {});
        break;
      }
      const p = execute(run).then(() => planAfter(run)).catch((e) => console.error(`[heartbeat] #${run.id}: ${e.message}`))
        .finally(() => { active.delete(run.id); nudge(); });
      active.set(run.id, p);
      started.push(p);
    }
  }
  return started;
}

/** Ask the tools what's due for these businesses (not paused, the tool switched on), and queue it. */
async function planFor(businesses: Awaited<ReturnType<typeof listBusinesses>>, only?: string) {
  for (const t of tools()) {
    if (!t.plan || (only && t.id !== only)) continue;
    // A tool switched off for a business isn't asked about that business.
    const list = businesses.filter((b) => !businessLoop(b.settings).paused && b.settings.tools?.[t.id] !== false);
    if (!list.length) continue;
    try { for (const p of await t.plan({ businesses: list })) await enqueue(t.id, p); } catch (e: any) { console.error(`[heartbeat] ${t.id}.plan: ${e.message}`); }
  }
}

/** A job finished: ask its tool again, for its business, so a step that waited for this one starts now, not at the
 *  next plan (up to `planMinutes` later). */
async function planAfter(run: any) {
  if (!run.business_id) return;
  const b = (await listBusinesses()).filter((x) => x.id === Number(run.business_id));
  await planFor(b, run.tool);
}

/**
 * One heartbeat: plan if it's time, then start what's due. Returns how many jobs it started.
 * `wait` (the CLI, tests): wait for those jobs, start the next ones as slots free up, up to `maxRuns`.
 * Without it (the server's loop) it returns at once and the jobs carry on; a finished job starts the next.
 * `now` is for tests: the clock quiet hours and the daily limit are judged by.
 */
export async function tick({ forcePlan = false, maxRuns, now = new Date(), wait = true }: { forcePlan?: boolean; maxRuns?: number; now?: Date; wait?: boolean } = {}): Promise<number> {
  const limit = maxRuns ?? (wait ? 5 : Infinity);
  await recover();
  const engine = engineOf(await getSettings());
  if (forcePlan || Date.now() - lastPlan >= engine.planMinutes * 60_000) {
    lastPlan = Date.now();
    await planFor(await listBusinesses());
  }
  let total = 0;
  for (;;) {
    const started = await fill(now, limit - total);
    total += started.length;
    if (!wait) return total;
    await Promise.all(started);
    if (!started.length || total >= limit) return total;
  }
}

/** For tests: wait for every job this process is running. */
export const idle = () => Promise.all(active.values());

let timer: NodeJS.Timeout | null = null;
let ticking = false;
let nudged = false;
let stopping = false;
let loopFn: (() => Promise<void>) | null = null;

/**
 * Start the loop. Ticks are short and chained (setTimeout, not one long wait), so after a laptop
 * sleeps the loop is back within one tick of waking up. A tick doesn't wait for its jobs.
 */
export function start() {
  stopping = false;
  nudged = false;
  startWatch();
  // Runs left 'running' by a crash or restart can't still be running: free them before the first recover().
  let freedStale = false;
  const loop = async () => {
    if (stopping) return;
    if (timer) clearTimeout(timer);
    ticking = true;
    nudged = false;
    let every = 30;
    try {
      if (!freedStale) {
        freedStale = true;
        await q(`UPDATE runs SET lease_until = now() - interval '1 second' WHERE status = 'running'`).catch(() => {});
      }
      every = engineOf(await getSettings()).tickSeconds;
      await tick({ wait: false });
    } catch (e: any) { console.error(`[heartbeat] ${e.message}`); }
    ticking = false;
    if (!stopping) timer = setTimeout(loop, nudged ? 0 : every * 1000);
  };
  timer = setTimeout(loop, 1000);
  loopFn = loop;
}

/** Start what's due now instead of at the next tick (after you start something, or a job finishes). */
export function nudge() {
  if (stopping || !loopFn) return;
  if (ticking) { nudged = true; return; }
  if (timer) clearTimeout(timer);
  timer = setTimeout(loopFn, 0);
}

/** Stop starting jobs, and wait for the ones running to finish. */
export async function stop() {
  stopping = true;
  stopWatch();
  if (timer) clearTimeout(timer);
  while (ticking) await new Promise((r) => setTimeout(r, 200));
  await idle();
}

// ---------------------------------------------------------------- what the loop is doing (Settings → Loop, `ff loop`)

const dayTime = (d: Date | string, tz: string) => new Date(d).toLocaleString('en-GB', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const hm = (d: Date | string, tz: string) => new Date(d).toLocaleTimeString('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit' });

/**
 * One business's loop: its settings, Claude runs used today, what's running (for every business: they share the
 * machine) and each of its waiting jobs with the reason it's waiting. `now` is for tests: the clock quiet hours and the
 * daily limit are judged by (as in tick). `only`: just that waiting job (a run card asking why it waits).
 */
export async function loopState(bid: number, now = new Date(), only?: number) {
  const [b] = await q('SELECT id, name, settings FROM businesses WHERE id = $1', [bid]);
  if (!b) return null;
  const l = businessLoop(b.settings);
  const engine = engineOf(await getSettings());
  const used = (await usedToday([b], now)).get(Number(b.id)) ?? 0;
  const quietNow = inQuiet(l, now);
  const wokeNow = justWoke();
  const label = (tool: string, step: string) => toolById(tool)?.steps[step]?.label ?? `${tool}.${step}`;

  const runningRows = await q(`SELECT r.id, r.tool, r.step, r.business_id, r.started_at, coalesce(b.name, '') AS business
                                 FROM runs r LEFT JOIN businesses b ON b.id = r.business_id
                                WHERE r.status = 'running' ORDER BY r.started_at`);
  const running = runningRows.map((r) => ({
    id: Number(r.id), tool: r.tool, step: r.step, label: label(r.tool, r.step), lane: laneOfRun(r.tool, r.step),
    business: r.business || 'FlashForward', mine: Number(r.business_id) === bid, started_at: r.started_at,
  }));

  const queued = await q(`SELECT id, tool, step, why, run_at, input, attempts, error FROM runs
                           WHERE business_id = $1 AND status = 'queued' AND ($2::bigint IS NULL OR id = $2) ORDER BY run_at, id LIMIT 100`, [bid, only ?? null]);
  const waiting = queued.map((r) => {
    const s = toolById(r.tool)?.steps[r.step];
    const lane = s ? laneOf(s) : null;
    const yours = r.input?.now === true;
    const base = { id: Number(r.id), tool: r.tool, step: r.step, label: label(r.tool, r.step), why: r.why, lane, run_at: r.run_at };
    const say = (kind: string, text: string) => ({ ...base, kind, reason: text });
    if (!s) return say('module', 'Waiting for its module to load (Settings → Versions says why it isn’t)');
    if (new Date(r.run_at) > new Date()) { // due is judged by the real clock, as claim() does; `now` is for quiet hours and the day
      return r.attempts > 0 ? say('retry', `Trying again at ${hm(r.run_at, l.tz)} after an error: ${String(r.error).slice(0, 120)}`)
        : say('scheduled', `Scheduled for ${dayTime(r.run_at, l.tz)}`);
    }
    if (l.paused) return say('paused', 'Paused: nothing runs for this business until you resume');
    if (!yours && quietNow && !s.anytime) return say('quiet', `Paused for quiet hours until ${l.quiet.to}`);
    if (!yours && s.thinks && used >= l.dailyLimit) return say('limit', `Today’s Claude runs are used (${used} of ${l.dailyLimit}); starts tomorrow`);
    const inLane = running.filter((x) => x.lane === lane);
    const own = inLane.find((x) => x.mine);
    if (own) return say('behind', `Waiting behind “${own.label}” (one ${lane} job at a time per business)`);
    if (inLane.length >= engine[lane!]) return say('behind', `Waiting behind “${inLane[0].label}” for ${inLane[0].business}`);
    if (wokeNow) return say('woke', 'Waiting briefly after your computer woke up');
    return say('next', 'Starts at the next check');
  });

  return {
    business: { id: Number(b.id), name: b.name }, settings: l, engine, used, quietNow, now: now.toISOString(),
    nextPlan: lastPlan ? new Date(lastPlan + engine.planMinutes * 60_000).toISOString() : null,
    running, waiting,
  };
}
