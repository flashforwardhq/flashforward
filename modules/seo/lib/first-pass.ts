// The first pass after the first keyword research: which step comes after which (1.4.0, restoring the order of Harsh's
// scheduleResearchAndChecks without runs.depends_on, which the loop doesn't have). plan() walks this list: a step is
// queued only once every step in its `after` has finished, through firstRun() (src/first-run.ts), so nothing is
// skipped. A step that's stopped or fails is tried again the next morning, after 3 failed days it becomes a Flash
// task, and every step after it waits.
//
//   research → questions → ai_check ──────────┐
//            ├→ rank_watch → serp_study ───────┴→ review (the first game plan)
//            └→ index_watch
//
// The audit and research themselves stay in plan(): research has its own conditions (the profile, Search Console first).
// This file imports no app code, so its test needs no database.
import type { Planned } from '../../../src/tools/types.ts';

export type PassStep = { step: string; after: string[]; label: string; why: string; /** What the step is for, in the owner's words (1.19.1). */ about?: string; input?: Record<string, unknown> };

export const FIRST_PASS: PassStep[] = [
  { step: 'questions', after: ['research'], label: 'Buyer questions', why: 'Buyer questions, after the research', input: { onlyIfMissing: true } },
  { step: 'ai_check', after: ['questions'], label: 'The first AI answers check', why: 'First AI answers check, after the buyer questions', input: { fill: true } },
  { step: 'index_watch', after: ['research'], label: 'The first indexing check', why: 'First Google indexing check' },
  { step: 'rank_watch', after: ['research'], label: 'The first ranking watch', why: 'First ranking watch, after the research' },
  { step: 'serp_study', after: ['rank_watch'], label: 'The first competitor study', why: 'Why the top pages rank (first briefs)' },
  { step: 'review', after: ['ai_check', 'serp_study'], label: 'The first review', why: 'First review: the game plan from the research, rankings, competitors and AI answers' },
];

/**
 * A new site's first pass (1.5.0, seo_sites.first_pass = 'report'): every research step, none skipped, and the first
 * report only once all of them are done. It waits for as long as a step needs: a step that can't do its part fails
 * with the reason, and the rest waits for it. Since 1.16.0 (owner's call, 2026-12-11): only the audit starts before
 * everything the pass reads is connected (setup.ts → passGate); a failed step is tried once more 5 minutes later, then
 * one task, "Your first plan is stuck", asks the owner at once; it runs again as soon as its cause is fixed
 * (FIX_SIGNALS), else each morning.
 *
 *   audit → gsc_read → research_seeds → kw_planner → serp_read → research ─┬→ questions → ai_check ──┐
 *                                                                          ├→ rank_watch → serp_study ┼→ first_report
 *                                                                          └→ index_watch ────────────┘
 */
export const REPORT_PASS: PassStep[] = [
  { step: 'audit', after: [], label: 'Site audit',
    about: 'Reads every page of your site to find what holds it back on Google', why: 'First audit of your site' },
  { step: 'gsc_read', after: ['audit'], label: 'Search Console',
    about: 'Reads what people already search to find you, and which pages they land on', why: 'Search Console first: what people already search to find you' },
  { step: 'research_seeds', after: ['gsc_read'], label: 'Seed searches and autocomplete',
    about: 'Collects the searches your buyers might type, from your business and Google’s suggestions', why: 'Keyword research: seed searches, autocomplete and Search Console' },
  { step: 'kw_planner', after: ['research_seeds'], label: 'Keyword Planner',
    about: 'Finds how many people search for each one every month', why: 'Keyword research: Keyword Planner’s related searches and monthly searches' },
  { step: 'serp_read', after: ['kw_planner'], label: 'Google results and “People also ask”',
    about: 'Reads who ranks on Google for the best searches, and what people also ask', why: 'Keyword research: who ranks on Google, and “People also ask”' },
  { step: 'research', after: ['serp_read'], label: 'Targets and buyer questions',
    about: 'Chooses the searches worth going after, and the questions your buyers ask AI', why: 'Keyword research: choosing the targets and buyer questions' },
  { step: 'questions', after: ['research'], label: 'Buyer questions',
    about: 'Gets those questions ready to ask ChatGPT and Google AI', why: 'Buyer questions, after the research', input: { onlyIfMissing: true } },
  { step: 'ai_check', after: ['questions'], label: 'AI answers check',
    about: 'Checks if ChatGPT and Google AI name you', why: 'First AI answers check, after the buyer questions', input: { fill: true } },
  { step: 'rank_watch', after: ['research'], label: 'Ranking watch',
    about: 'Finds where you rank on Google', why: 'First ranking watch, after the research' },
  { step: 'serp_study', after: ['rank_watch'], label: 'Competitor study',
    about: 'Learns why other pages outrank you', why: 'Why the top pages rank (first briefs)' },
  { step: 'index_watch', after: ['research'], label: 'Google indexing',
    about: 'Checks which of your pages Google shows, and why it leaves others out', why: 'First Google indexing check' },
  { step: 'first_report', after: ['ai_check', 'serp_study', 'index_watch'], label: 'Your action plan',
    about: 'Decides what to fix first, and why', why: 'The first report: what to do first, and the Game plan' },
];

/** Where each step of a pass is, for the Game plan before the first report. */
export type PassRow = { step: string; label: string; status: 'done' | 'running' | 'queued' | 'retry' | 'you' | 'waiting'; detail: string; at: string | null;
  /** 1.19.0: when its queued job runs, and how far it got when it stopped for Google's pace ("25 of 45 answers in"). */
  next?: string; progress?: string; about?: string };
type PassLast = { status: string; error?: string; summary?: string; at?: string; next?: string; progress?: string };
/**
 * What else the Game plan knows (1.16.0): `gate`, the setup tasks the pass still waits for (the audit doesn't);
 * `reasons`, why a queued step hasn't started (the loop's words); `stuck`, failed steps the "Your first plan is stuck"
 * task asks the owner about; `quietUntil`, when quiet hours end if they hold the next step.
 */
export type PassRowsMore = { gate?: string; reasons?: Record<string, string>; stuck?: Set<string>; quietUntil?: string; pauses?: Record<string, string>;
  /** When a paused step carries on (1.20.0), for the Overview's to-do list. */
  pauseUntil?: Record<string, string> };
export function passRows(steps: PassStep[], last: Record<string, PassLast | null | undefined>, failing: Set<string>, more: PassRowsMore = {}): PassRow[] {
  const done = new Set(steps.filter((s) => last[s.step]?.status === 'done').map((s) => s.step));
  const ever = (s: string) => done.has(s);
  const gated = (s: PassStep) => !!more.gate && s.step !== 'audit';
  return steps.map((s) => {
    const r = last[s.step];
    const row = (status: PassRow['status'], detail: string, at: string | null = r?.at ?? null): PassRow => ({ step: s.step, label: s.label, status, detail, at,
      ...(status !== 'done' && s.about && { about: s.about }), ...(status === 'queued' && r?.next && { next: r.next }), ...(status !== 'done' && r?.progress && { progress: r.progress }) });
    if (r?.status === 'done') return row('done', r.summary ?? '');
    if (r?.status === 'running') return row('running', '');
    if (r?.status === 'queued') return row('queued', more.reasons?.[s.step] ?? '');
    if (failing.has(s.step)) return row('you', r?.error ?? '');
    const waitDeps = s.after.some((a) => !ever(a));
    // A pause is Flash's (Google's break or pace: 'waiting') or the owner's (a robot check to solve, 1.17.0: 'you').
    if (!waitDeps && !gated(s) && more.pauses?.[s.step] && !more.stuck?.has(s.step) && r?.status !== 'skipped') return { ...row(/^Waiting for you/.test(more.pauses[s.step]) ? 'you' : 'waiting', more.pauses[s.step], null), ...(more.pauseUntil?.[s.step] && { next: more.pauseUntil[s.step] }) };
    if (more.stuck?.has(s.step)) return row('you', `${String(r?.error ?? 'It failed.').replace(/\s+$/, '')} Fix it, then press Try again on “Your first plan is stuck” in Ready for you.`);
    const wait = s.after.filter((a) => !ever(a)).map((a) => steps.find((x) => x.step === a)?.label ?? a);
    if (!wait.length && gated(s)) return row('you', `Waiting for you: ${more.gate}`, null);
    if (r?.status === 'skipped') return row('retry', 'You stopped it. Flash tries again tomorrow morning.');
    if (r?.status === 'failed') return row('retry', r.error ?? '');
    if (wait.length) return row('waiting', `After ${wait.join(' and ')}`, null);
    return row('waiting', more.quietUntil ? `Starts at ${more.quietUntil}, after quiet hours` : 'Next: Flash starts it at its next check, within 15 minutes', null);
  });
}

/** One step in the owner's words (1.19.0): what it's doing and when, the same in the Overview card and the Game plan. */
export function passSays(r: PassRow, now = new Date(), clock = (d: Date) => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })): { when: string; detail: string } {
  if (r.status === 'done') return { when: 'Done', detail: r.detail };
  if (r.status === 'running') return { when: 'Running now', detail: r.progress ? `${r.progress} so far` : 'Flash is on it now' };
  if (r.status === 'you') return { when: 'Needs you', detail: r.detail };
  if (r.status === 'retry') return { when: 'Trying again tomorrow', detail: r.detail };
  if (r.status === 'queued') {
    const next = r.next ? new Date(r.next) : null;
    const later = !!next && next > now;
    const day = later && next.toDateString() !== now.toDateString() ? `${next.toLocaleDateString('en-GB', { weekday: 'short' })} ` : '';
    return { when: later ? `${r.progress ? 'Continues' : 'Starts'} ${day}${clock(next)}` : 'Up next',
      detail: r.progress ? `${r.progress}. Flash reads Google a few pages at a time, so Google doesn’t block it` : r.detail };
  }
  const next = r.detail.match(/^Next(?:: (.*))?$/); // passRows' words for a step nothing holds (1.20.0: with when it starts)
  return next ? { when: 'Up next', detail: next[1] ?? '' } : { when: 'Waiting', detail: r.detail };
}

// ---------------------------------------------------------------- a new site's pass, step by step (1.16.0)
/**
 * What can fix a failed step: a check that passed, a task that closed, or a read that worked, after the failure. Each
 * step listens only to what can break it, so an unrelated fix never costs an agent run.
 *   agent         the agent CLI's "Sign in … again" task closed
 *   chrome        the connected Chrome works again (SEO's Chrome check, or the Chrome tasks closed)
 *   google        the "Sign in to Google" task closed
 *   gsc           Search Console connected, or read, again
 *   planner       the Keyword Planner check passed
 *   debug_chrome  the Debug Chrome check passed
 *   robot         the owner solved a robot check
 */
export type FixSignal = 'agent' | 'chrome' | 'google' | 'gsc' | 'planner' | 'debug_chrome' | 'robot';
export const FIX_SIGNALS: Record<string, FixSignal[]> = {
  audit: ['agent'],
  gsc_read: ['agent', 'chrome', 'google', 'gsc'],
  research_seeds: ['agent'],
  kw_planner: ['agent', 'chrome', 'google', 'planner'],
  serp_read: ['debug_chrome', 'robot'],
  research: ['agent'],
  questions: ['agent'],
  ai_check: ['debug_chrome', 'robot'],
  rank_watch: ['debug_chrome', 'robot'],
  serp_study: ['agent'],
  index_watch: ['agent', 'chrome', 'google', 'gsc'],
  first_report: ['agent'],
};

/** The date (YYYY-MM-DD) and hour of `at` on a business's clock (as src/first-run.ts judges a day). */
export function localDay(tz: string, at: Date) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit' })
    .formatToParts(at).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
}

export type PassNext = 'done' | null | { kind: 'first' } | { kind: 'fixed'; at: string } | { kind: 'retry'; day: string };
/**
 * One step of a new site's pass: done, nothing to queue (waiting, running, or not its time), or what to queue. Like
 * firstRun() (src/first-run.ts): never tried, now; failed or stopped, the next morning, once a day, up to `failDays`
 * days. Added: a step that failed and whose cause was fixed afterwards (`fixedAt`) runs again at once. After 3 failed
 * days the owner's "Your first plan is stuck" task is what's left, not a task of its own.
 * `runs` are the step's runs, newest first.
 */
export function passNext(runs: { status: string; at: Date | string }[], o: { fixedAt: Date | null; now: Date; tz: string; retryHour: number; failDays: number }): PassNext {
  if (runs.some((r) => r.status === 'done')) return 'done';
  if (runs.some((r) => r.status === 'queued' || r.status === 'running')) return null;
  if (!runs.length) return { kind: 'first' };
  const last = runs[0];
  if (last.status === 'failed' && o.fixedAt && o.fixedAt > new Date(last.at)) return { kind: 'fixed', at: o.fixedAt.toISOString() };
  const failDays = new Set(runs.filter((r) => r.status === 'failed').map((r) => localDay(o.tz, new Date(r.at)).day));
  if (failDays.size >= o.failDays) return null;
  const today = localDay(o.tz, o.now);
  if (localDay(o.tz, new Date(last.at)).day === today.day || today.hour < o.retryHour) return null;
  return { kind: 'retry', day: today.day };
}

/** The "Your first plan is stuck" task's words: each failed step with why, and what happens next. */
export function stuckText(failed: { label: string; error: string }[]) {
  const lines = failed.map((f) => `${f.label}: ${String(f.error || 'it failed without saying why').replace(/\s+/g, ' ').slice(0, 300)}`);
  return `${failed.length === 1 ? 'This step failed' : `${failed.length} steps failed`}, so the steps after ${failed.length === 1 ? 'it wait' : 'them wait'}. ${lines.join(' · ')}. `
    + 'Fix what it says, then press Try again. Flash also tries again by itself tomorrow morning, and right away once the cause is fixed. This task closes by itself once it works.';
}

/** firstRun() from src/first-run.ts, bound to one business and tool. */
export type FirstRun = (step: string, label: string, why: string, input?: Record<string, unknown>) => Promise<'done' | Planned | null>;

/**
 * What to queue now. `done(step)` answers for steps outside the list (research); steps in the list ask `first`.
 * The list is in order, so a step's `after` is always known by the time it's reached.
 */
export async function firstPass(first: FirstRun, done: (step: string) => Promise<boolean>, steps: PassStep[] = FIRST_PASS, held: (step: string) => boolean = () => false): Promise<Planned[]> {
  const state = new Map<string, boolean>();
  const isDone = async (s: string) => state.has(s) ? state.get(s)! : done(s);
  const due: Planned[] = [];
  for (const s of steps) {
    let ready = true;
    for (const a of s.after) if (!(await isDone(a))) { ready = false; break; }
    if (!ready) { state.set(s.step, false); continue; }
    // Held (quiet hours, setup, Google's break): nothing new starts, but a step that already finished still counts,
    // so the step after it isn't held up too (SEO 1.16.2: a done Ranking watch held up the Competitor study).
    if (held(s.step)) { state.set(s.step, await done(s.step)); continue; }
    const r = await first(s.step, s.label, s.why, s.input);
    state.set(s.step, r === 'done');
    if (r && r !== 'done') due.push({ ...r, maxAttempts: 1 });
  }
  return due;
}
