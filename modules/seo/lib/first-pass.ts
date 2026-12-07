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

export type PassStep = { step: string; after: string[]; label: string; why: string; input?: Record<string, unknown> };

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
 * with the reason, is tried again each morning, becomes a Flash task after 3 failed days, and the rest waits for it.
 *
 *   audit → gsc_read → research_seeds → kw_planner → serp_read → research ─┬→ questions → ai_check ──┐
 *                                                                          ├→ rank_watch → serp_study ┼→ first_report
 *                                                                          └→ index_watch ────────────┘
 */
export const REPORT_PASS: PassStep[] = [
  { step: 'audit', after: [], label: 'Site audit', why: 'First audit of your site' },
  { step: 'gsc_read', after: ['audit'], label: 'Search Console', why: 'Search Console first: what people already search to find you' },
  { step: 'research_seeds', after: ['gsc_read'], label: 'Seed searches and autocomplete', why: 'Keyword research: seed searches, autocomplete and Search Console' },
  { step: 'kw_planner', after: ['research_seeds'], label: 'Keyword Planner', why: 'Keyword research: Keyword Planner’s related searches and monthly searches' },
  { step: 'serp_read', after: ['kw_planner'], label: 'Google results and “People also ask”', why: 'Keyword research: who ranks on Google, and “People also ask”' },
  { step: 'research', after: ['serp_read'], label: 'Targets and buyer questions', why: 'Keyword research: choosing the targets and buyer questions' },
  { step: 'questions', after: ['research'], label: 'Buyer questions', why: 'Buyer questions, after the research', input: { onlyIfMissing: true } },
  { step: 'ai_check', after: ['questions'], label: 'AI answers check', why: 'First AI answers check, after the buyer questions', input: { fill: true } },
  { step: 'rank_watch', after: ['research'], label: 'Ranking watch', why: 'First ranking watch, after the research' },
  { step: 'serp_study', after: ['rank_watch'], label: 'Competitor study', why: 'Why the top pages rank (first briefs)' },
  { step: 'index_watch', after: ['research'], label: 'Google indexing', why: 'First Google indexing check' },
  { step: 'first_report', after: ['ai_check', 'serp_study', 'index_watch'], label: 'The first report', why: 'The first report: what to do first, and the Game plan' },
];

/** Where each step of a pass is, for the Game plan before the first report. */
export type PassRow = { step: string; label: string; status: 'done' | 'running' | 'queued' | 'retry' | 'you' | 'waiting'; detail: string; at: string | null };
export function passRows(steps: PassStep[], last: Record<string, { status: string; error?: string; summary?: string; at?: string } | null | undefined>, failing: Set<string>): PassRow[] {
  const done = new Set(steps.filter((s) => last[s.step]?.status === 'done').map((s) => s.step));
  const ever = (s: string) => done.has(s);
  return steps.map((s) => {
    const r = last[s.step];
    if (r?.status === 'done') return { step: s.step, label: s.label, status: 'done', detail: r.summary ?? '', at: r.at ?? null };
    if (r?.status === 'running') return { step: s.step, label: s.label, status: 'running', detail: '', at: r.at ?? null };
    if (r?.status === 'queued') return { step: s.step, label: s.label, status: 'queued', detail: '', at: r.at ?? null };
    if (failing.has(s.step)) return { step: s.step, label: s.label, status: 'you', detail: r?.error ?? '', at: r?.at ?? null };
    if (r && (r.status === 'failed' || r.status === 'stopped')) return { step: s.step, label: s.label, status: 'retry', detail: r.error ?? '', at: r.at ?? null };
    const wait = s.after.filter((a) => !ever(a)).map((a) => steps.find((x) => x.step === a)?.label ?? a);
    return { step: s.step, label: s.label, status: 'waiting', detail: wait.length ? `After ${wait.join(' and ')}` : 'Next', at: null };
  });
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
    if (!ready || held(s.step)) { state.set(s.step, false); continue; }
    const r = await first(s.step, s.label, s.why, s.input);
    state.set(s.step, r === 'done');
    if (r && r !== 'done') due.push({ ...r, maxAttempts: 1 });
  }
  return due;
}
