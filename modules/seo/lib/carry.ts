// A step that reads Google or ChatGPT finishes everything it set out to do (SEO 1.17.0, owner's call 2026-12-12), even
// when it has to stop part-way: at Google's pace (lib/google-pause.ts, at most 10 pages an hour) it keeps what it read
// and the same step is queued for when the next page is free; at a robot check it keeps what it read and carries on
// once the owner has solved it (lib/robot.ts → carryOn). Either way the next run starts where this one stopped.
//
// `input.carry` is the run the chain started with (the first run of this piece of work). A step reads it to skip what
// any run of the chain already did: the AI answers check asks only the questions nobody answered since that run, the
// Ranking watch reads only the searches not read since then, Google results keeps the searches it already has.
// A run that stopped for the pace ends 'done' with `output.carried`: it isn't complete, so the first pass doesn't count
// it (module.ts → passRun, everDoneAny), and the run queued after it is the one that is.
import type { StepContext } from '../../../src/tools/types.ts';
import { enqueue, nudge } from '../../../src/heartbeat.ts';
import { q } from '../../../src/db.ts';
import { PACE_MAX } from './google-pause.ts';

/** The run this piece of work started with. */
export const chainOf = (ctx: StepContext): number | null => Number((ctx.input as any)?.carry) || ctx.run || null;

/** When the chain started (its first run's created_at), for "what was done since". null: no chain (a test). */
export async function chainStart(ctx: StepContext): Promise<Date | null> {
  const id = chainOf(ctx);
  if (!id) return null;
  const [r] = await q(`SELECT created_at FROM runs WHERE id = $1`, [id]);
  return r?.created_at ? new Date(r.created_at) : null;
}

const hm = (d: Date) => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

/** Queue the same step for `until`, carrying on this chain. Returns what to put on the run (`output.carried`). */
export async function carryLater(ctx: StepContext, step: string, until: Date) {
  const input = { ...((ctx.input as Record<string, unknown>) ?? {}), carry: chainOf(ctx) };
  const id = await enqueue('seo', {
    step, why: `Carrying on at ${hm(until)}: Flash reads Google at most ${PACE_MAX} pages an hour`, key: `seo.${step}:${ctx.business}:carry:${ctx.run ?? Date.now()}`,
    business: ctx.business!, runAt: until, input, maxAttempts: 2,
  });
  nudge();
  return { at: until.toISOString(), run: id ?? null };
}
/** The run's summary when it stopped for the pace. */
export const carriedText = (did: string, until: Date) =>
  `${did}. Flash reads Google at most ${PACE_MAX} pages an hour, so it carries on at ${hm(until)} by itself`;
