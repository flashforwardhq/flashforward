// FROZEN LOOP CORE — DO NOT EDIT WITHOUT EXPLICIT OWNER APPROVAL (see AGENTS.md → The loop & RELEASING.md).
//
// A step that must succeed once before the work after it can start (SEO's first keyword research, say). From a
// tool's plan(): `firstRun(business, tool, step, why)` says whether it has ever finished, and if not, what to queue.
// The order of steps stays in plan(): the next step is planned only once this one is done, so nothing waits in the
// queue on another job and a failure can't strand the rest (GAMEPLAN Phase 6D).
//
//   never tried                 queue it now
//   stopped or failed           queue it again the next morning (RETRY_HOUR on the business's clock), once a day
//   failed on FAIL_DAYS days    stop trying: a Flash task "<label> keeps failing" with the last error and Try again
import { q } from './db.ts';
import * as store from './store.ts';
import { businessLoop } from './loop-settings.ts';
import type { Planned } from './tools/types.ts';

export const RETRY_HOUR = 9;
export const FAIL_DAYS = 3;

/** The date (YYYY-MM-DD) and hour of `at` on a business's clock. */
function local(tz: string, at: Date) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit' })
    .formatToParts(at).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
}

/** The Flash task's id for a step that keeps failing (one per business and step). */
export const failingTaskId = (bid: number, tool: string, step: string) => `t-failing-${tool}-${step}-${bid}`;

/**
 * For a step that must finish once: 'done' if it has; otherwise the job to queue now, or null (one is waiting or
 * running, it's not the morning yet, or it has failed too often and a Flash task asks the owner).
 */
export async function firstRun(b: { id: number; settings: Record<string, any> }, tool: string, step: string, label: string, why: string,
  input?: Record<string, unknown>, now = new Date()): Promise<'done' | Planned | null> {
  const runs = await q(`SELECT id, status, error, coalesce(ended_at, created_at) AS at FROM runs
                         WHERE business_id = $1 AND tool = $2 AND step = $3 ORDER BY id DESC LIMIT 100`, [b.id, tool, step]);
  const id = failingTaskId(b.id, tool, step);
  if (runs.some((r) => r.status === 'done')) {
    await q(`UPDATE tasks SET status = 'done', note = 'It ran', done_at = now() WHERE business_id = $1 AND id = $2 AND status <> 'done'`, [b.id, id]);
    return 'done';
  }
  if (runs.some((r) => r.status === 'queued' || r.status === 'running')) return null;
  const base = { step, input, business: b.id, maxAttempts: 2 };
  if (!runs.length) return { ...base, why, key: `${tool}.${step}:${b.id}:first` };
  const { tz } = businessLoop(b.settings);
  const failed = runs.filter((r) => r.status === 'failed');
  const failDays = new Set(failed.map((r) => local(tz, new Date(r.at)).day));
  if (failDays.size >= FAIL_DAYS) {
    // Ask the owner once; after their Try again (which closes the task), a new failure opens it again.
    const [task] = await q(`SELECT status, done_at FROM tasks WHERE business_id = $1 AND id = $2`, [b.id, id]);
    const sub = `It failed on ${failDays.size} different days. Last time: ${String(failed[0].error || 'no reason given').slice(0, 300)}`;
    if (!task) {
      await store.putTask(b.id, { id, kind: 'fix', title: `${label} keeps failing`, flow: 'retry_step', tool, step, input, mins: 2, sub,
        unblocks: 'The work that comes after it' });
    } else if (task.status === 'done' && ['failed', 'skipped'].includes(runs[0].status) && new Date(runs[0].at) > new Date(task.done_at)) {
      await store.patchTask(b.id, id, { sub: runs[0].status === 'skipped' ? `You stopped the last retry. ${sub}` : sub });
      await store.setTask(b.id, id, 'open');
    }
    return null;
  }
  const today = local(tz, now);
  const last = local(tz, new Date(runs[0].at));
  if (last.day === today.day || today.hour < RETRY_HOUR) return null;
  return { ...base, why: `${why} (trying again)`, key: `${tool}.${step}:${b.id}:retry:${today.day}` };
}
