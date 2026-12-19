// The Overview's "Next 5" (SEO 1.19.0, owner's call 2026-12-15): what Flash does next and when, from every source in
// one list: jobs running or queued, the first pass's steps, Game plan tasks with a time, approved changes to publish,
// and the routines at their next real run. The routine times follow module.ts → plan(): change them together.
// This file reads no database, so its test needs none.
import { inQuiet, type BusinessLoop } from '../../../src/loop-settings.ts';
import { localDay, type PassRow, type PassStep } from './first-pass.ts';
import type { Up } from './up-when.ts';

export type Job = { step: string; status: 'queued' | 'running'; run_at: Date | string; title: string; detail?: string; now?: boolean; task?: number; thinks?: boolean };
export type Routine = { step: string; title: string; every: string; at: Date; thinks?: boolean; after?: string };
export type UpInput = {
  now: Date; loop: BusinessLoop; used: number; off?: boolean; jobs: Job[]; pass: PassRow[] | null; passSteps: PassStep[]; alias?: Record<string, string[]>;
  tasks: { id: number; title: string; status: string; who?: string; schedule?: Up; run_at?: string | Date | null }[];
  publish?: { waiting: { page: string }[]; checking: { page: string; next?: string }[] };
  routines: Routine[]; max?: number;
};

const STEP = 5 * 60_000;
/** When a job due at `at` may really start: past quiet hours, and on another day when today's agent runs are used. */
export function allowedAt(at: Date, o: { now: Date; loop: BusinessLoop; used: number; thinks?: boolean }) {
  const today = localDay(o.loop.tz, o.now).day, over = !!o.thinks && o.used >= o.loop.dailyLimit;
  const bad = (d: Date) => (over && localDay(o.loop.tz, d).day === today) || inQuiet(o.loop, d);
  if (!bad(at)) return at;
  let t = Math.ceil(at.getTime() / STEP) * STEP;
  for (let i = 0; i < 600 && bad(new Date(t)); i++) t += STEP;
  return new Date(t);
}

/** The next day `fits`, at `hour`: now when today's time has passed and it hasn't run (`ran`); `until`: too late after. */
export function nextDay(now: Date, hour: number, fits: (d: Date) => boolean, ran = false, until = 24): Date | null {
  for (let i = 0; i < 100; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, hour);
    if (!fits(d) || (i === 0 && (ran || now.getHours() >= until))) continue;
    return d < now ? now : d;
  }
  return null;
}

/** A first-pass step: what it's for, and how far it got. */
const passDetail = (r: PassRow) => r.about || 'First pass';

// Shared by the Game plan and Overview. A slot is the earliest start, including after wake.
export function taskTime(t: UpInput['tasks'][number], o: Pick<UpInput, 'loop' | 'now' | 'used'>, resume?: Date): Up {
  const base = { title: t.title, detail: 'Game plan' };
  if (t.status === 'doing') return { ...base, state: 'running' };
  if (t.status === 'you') return { ...base, state: 'you' };
  const thinks = t.who !== 'you';
  const earliest = Math.max(+o.now, t.run_at ? +new Date(t.run_at) : 0, thinks && resume ? +resume : 0);
  const at = allowedAt(new Date(earliest), { ...o, thinks });
  if (+at <= +o.now) return { ...base, state: 'next' };
  return { ...base, state: 'timed', at: at.toISOString() };
}

export function nextUp(o: UpInput): Up[] {
  if (o.off || o.loop.paused) return [];
  const rows: (Up & { t: number; ref?: string })[] = [], now = o.now.getTime();
  const time = (at: Date, thinks?: boolean, yours?: boolean) => yours ? at : allowedAt(at < o.now ? o.now : at, { now: o.now, loop: o.loop, used: o.used, thinks });
  const add = (title: string, detail: string, at: Date, ref?: string, progress?: string) => rows.push({ title, detail, ref, progress, t: Math.max(at.getTime(), now), ...(at.getTime() > now ? { state: 'timed' as const, at: at.toISOString() } : { state: 'next' as const }) });
  const has = new Set<string>(), tasks = new Set<number>();
  for (const j of o.jobs) {
    if (j.step !== 'work_task') has.add(j.step);
    if (j.task) tasks.add(j.task);
    const p = o.pass?.find((r) => r.status !== 'done' && (r.step === j.step || o.alias?.[r.step]?.includes(j.step)));
    if (p) has.add(p.step);
    const title = p?.label ?? j.title, detail = p ? passDetail(p) : j.detail ?? '';
    if (j.status === 'running') rows.push({ title, detail, progress: p?.progress, state: 'running', t: 0, ref: p?.step ?? j.step });
    else add(title, detail, time(new Date(j.run_at), j.thinks, j.now), p?.step ?? j.step, p?.progress);
  }
  // Approving is the go-ahead: these start by themselves, any hour.
  if (o.publish && !has.has('publish')) for (const x of o.publish.waiting) add(`Publish ${x.page || 'an approved change'}`, 'You approved it', o.now, 'publish');
  if (o.publish && !has.has('verify_live')) for (const x of o.publish.checking) add(`Check ${x.page || 'a change'} on the live site`, 'Published', x.next ? new Date(x.next) : o.now, 'verify_live');
  // The first pass, in order, so a step's time follows the steps it comes after.
  for (const r of o.pass ?? []) {
    if (r.status === 'done' || has.has(r.step)) continue;
    const deps = (o.passSteps.find((s) => s.step === r.step)?.after ?? []).filter((a) => o.pass!.some((x) => x.step === a && x.status !== 'done'));
    const base = { title: r.label, detail: passDetail(r), progress: r.progress, ref: r.step };
    if (r.status === 'you') rows.push({ ...base, detail: r.detail || base.detail, state: 'you', t: now });
    else if (deps.length) {
      const last = deps.map((d) => rows.find((x) => x.ref === d)).filter((x) => !!x).sort((a, b) => b.t - a.t)[0];
      rows.push({ ...base, state: 'after', after: last?.title ?? '', t: Math.max(last?.t ?? now, now) + 1 });
    } else if (r.status === 'retry') add(base.title, `${base.detail} · trying again`, time(nextDay(o.now, 9, (d) => d > o.now)!, false), r.step);
    else add(base.title, base.detail, time(r.next ? new Date(r.next) : o.now), r.step, r.progress);
    has.add(r.step);
  }
  for (const t of o.tasks) {
    if (tasks.has(Number(t.id))) continue;
    if (t.status === 'doing') rows.push({ title: t.title, detail: 'Game plan', state: 'running', t: 0 });
    else if (t.status === 'todo' && t.run_at) {
      const slot = t.schedule ?? taskTime(t, o);
      rows.push({ ...slot, t: slot.at ? +new Date(slot.at) : now });
    }
  }
  for (const r of o.routines) {
    if (has.has(r.step)) continue;
    const at = time(r.at, r.thinks);
    const late = localDay(o.loop.tz, at).day !== localDay(o.loop.tz, r.at).day && r.thinks && o.used >= o.loop.dailyLimit;
    const detail = late ? `${r.every} · today’s agent runs are used` : r.every;
    if (r.after) rows.push({ title: r.title, detail, state: 'after', ref: r.step, after: r.after, at: at.toISOString(), t: at.getTime() + 1 });
    else add(r.title, detail, at, r.step);
  }
  return rows.map((r, i) => ({ r, i })).sort((a, b) => a.r.t - b.r.t || a.i - b.i).slice(0, o.max ?? 5).map(({ r: { t: _t, ref: _r, ...up } }) => up);
}
