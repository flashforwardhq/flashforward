// The rules for "is this target search moving?" (SEO 1.5.0): pure, no database, so they're tested on their own.
// The data and what uses it: ./stuck.ts.
export const PROTECT_TOP = 5;
export const MIN_IMPRESSIONS = 50;
export { NEW_PAGE_GRACE_DAYS } from './stage.ts';
import { NEW_PAGE_GRACE_DAYS } from './stage.ts';
const r1 = (n: number) => Math.round(n * 10) / 10;

export type Window = { impressions: number; clicks: number; position: number | null };
export type Trend = { now: Window | null; before: Window | null; from: 'weekly' | 'quarter' | null; google: { first: number | null; last: number | null; weeks: number } | null };
export type Verdict = 'protect' | 'improving' | 'stuck' | 'dropped' | 'waiting';

/**
 * The verdict for one target search, from its numbers. Pure, so it's tested without a database.
 * `newPageDays`: how long ago Flash published the page as a new page (null: not a new page of Flash's). A new page
 * isn't "stuck" or "dropped" before NEW_PAGE_GRACE_DAYS: a new page often needs 2–3 months before Google ranks it.
 * (A page Google hasn't indexed is a gate, fixed at once, whatever its age.)
 */
export function judge(t: Trend, waiting = false, newPageDays: number | null = null): { verdict: Verdict; why: string } {
  const v = judgeNumbers(t, waiting);
  if (newPageDays != null && newPageDays < NEW_PAGE_GRACE_DAYS && (v.verdict === 'stuck' || v.verdict === 'dropped'))
    return { verdict: 'waiting', why: `a new page, live ${Math.max(0, Math.floor(newPageDays))} days: judged from day ${NEW_PAGE_GRACE_DAYS} (${v.why})` };
  return v;
}

function judgeNumbers(t: Trend, waiting: boolean): { verdict: Verdict; why: string } {
  if (waiting) return { verdict: 'waiting', why: 'its page changed in the last 30 days; the day-30 result judges it' };
  const n = t.now, b = t.before;
  const g = t.google, gl = g?.last ?? null;
  const fewData = !n || n.impressions < MIN_IMPRESSIONS || n.position == null;
  if (!fewData && n!.position! <= PROTECT_TOP) {
    if (b && b.impressions > 0 && n!.impressions < 0.7 * b.impressions)
      return { verdict: 'dropped', why: `place ${r1(n!.position!)}, but impressions fell ${Math.round((1 - n!.impressions / b.impressions) * 100)}% (${b.impressions} → ${n!.impressions})` };
    return { verdict: 'protect', why: `average place ${r1(n!.position!)} in the last 28 days: in the top ${PROTECT_TOP}, left as it is` };
  }
  if (fewData) {
    // Search Console's average place is noisy with few impressions: Flash's own Google read decides.
    const tail = n ? ` (${n.impressions} Search Console impressions)` : ' (no Search Console data)';
    if (gl != null && gl <= PROTECT_TOP) return { verdict: 'protect', why: `place ${gl} on Google${tail}: in the top ${PROTECT_TOP}, left as it is` };
    if (g && g.weeks >= 2) {
      const f = g.first ?? 30, l = gl ?? 30;
      if (f - l >= 1) return { verdict: 'improving', why: `Google ${g.first ?? 'not in top 20'} → ${gl ?? 'not in top 20'} over ${g.weeks} weeks${tail}` };
      return { verdict: 'stuck', why: `Google ${g.first ?? 'not in top 20'} → ${gl ?? 'not in top 20'} over ${g.weeks} weeks, no better${tail}` };
    }
    return { verdict: 'stuck', why: `not in the top ${PROTECT_TOP} as far as Flash can see, and no month to compare yet${tail}` };
  }
  if (!b || b.position == null) return { verdict: 'stuck', why: `average place ${r1(n!.position!)}, below the top ${PROTECT_TOP}, and no earlier month to compare yet` };
  const better = b.position - n!.position!, grew = b.impressions ? n!.impressions / b.impressions - 1 : (n!.impressions > 0 ? 1 : 0);
  const line = `place ${r1(b.position)} → ${r1(n!.position!)}, impressions ${b.impressions} → ${n!.impressions} (last 28 days against the 28 before)`;
  if (better >= 1 || grew >= 0.1) return { verdict: 'improving', why: line };
  return { verdict: 'stuck', why: `${line}: neither moved enough` };
}

/** Impressions-weighted window over Search Console rows. */
const windowOf = (rows: { impressions: number; clicks: number; position: number }[]): Window | null => {
  if (!rows.length) return null;
  const imp = rows.reduce((a, r) => a + Number(r.impressions), 0);
  const pos = imp ? rows.reduce((a, r) => a + Number(r.position) * Number(r.impressions), 0) / imp : null;
  return { impressions: imp, clicks: rows.reduce((a, r) => a + Number(r.clicks), 0), position: pos == null ? null : r1(pos) };
};

/** The last 28 days and the 28 before for one search: from the weekly snapshots once there are enough of them, else
 *  from Search Console's 3-month export (the 28 before ≈ the 3 months minus the last 28 days, scaled to 28 days). */
export function windows(weekly: { week: string; days: number; impressions: number; clicks: number; position: number }[], q28: Window | null, q90: Window | null): Pick<Trend, 'now' | 'before' | 'from'> {
  const w = [...weekly].sort((a, b) => b.week.localeCompare(a.week));
  const sevens = w.filter((r) => r.days === 7);
  if (sevens.length >= 6) return { now: windowOf(sevens.slice(0, 4)), before: windowOf(sevens.slice(4, 8)), from: 'weekly' };
  const twenty8 = w.filter((r) => r.days === 28);
  if (twenty8.length >= 2) {
    const latest = twenty8[0], ago = twenty8.find((r) => (Date.parse(latest.week) - Date.parse(r.week)) / 864e5 >= 27);
    if (ago) return { now: windowOf([latest]), before: windowOf([ago]), from: 'weekly' };
  }
  if (q28 && q90 && q90.impressions > q28.impressions) {
    const imp = q90.impressions - q28.impressions;
    const pos = q90.position != null && q28.position != null ? (q90.position * q90.impressions - q28.position * q28.impressions) / imp : null;
    return { now: q28, before: { impressions: Math.round(imp * 28 / 62), clicks: Math.round((q90.clicks - q28.clicks) * 28 / 62), position: pos == null ? null : r1(pos) }, from: 'quarter' };
  }
  return { now: q28, before: null, from: q28 ? 'quarter' : null };
}

