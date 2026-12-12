// Reading Google gently in Debug Chrome (SEO 1.16.1, owner's call 2026-12-11). Google answered the first pass's
// rankings with "403. That's an error. Your client does not have permission…" after about 20 searches in 6 minutes,
// and Flash took the empty page for "not in the top 20". Now:
//   - that page is a block (debug-chrome.ts → blocked), never a result;
//   - after one, Google gets a break: no Google read from this computer for PAUSE_MS, then Flash carries on by itself
//     (nothing for the owner to click, so no task);
//   - a search read in the last CACHE_MS is reused, not read again (the ranking watch right after "Google results");
//   - the first pass leaves GAP_MS between two steps that read Google (until 1.17.0: the pace below took its place).
// SEO 1.17.0 (owner's call, 2026-12-12): Google is read at most PACE_MAX pages in any PACE_WINDOW_MS, from every step
// and every business together. On 12 Dec Google showed its robot check at the 26th page in about 40 minutes. A step
// that reaches the limit keeps what it read and carries on by itself when a page is free again (lib/carry.ts).
// Debug Chrome is one per computer, so all of this is too (the settings table, not one business).
import { q, tx } from '../../../src/db.ts';
export { FORBIDDEN_RE } from './debug-chrome.ts';

export const PAUSE_MS = 2 * 60 * 60_000;
export const CACHE_MS = 6 * 60 * 60_000;
export const GAP_MS = 30 * 60_000; // no longer used by the first pass (1.17.0): PACE_MAX is
export const PACE_MAX = 10;
export const PACE_WINDOW_MS = 60 * 60_000;
const CACHE_MAX = 80;
/** The first pass's steps that read Google in Debug Chrome. */
export const GOOGLE_READERS = new Set(['serp_read', 'rank_watch', 'ai_check']);

/** An error that came from that page, or from the break after it. */
export const PAUSED_RE = /403 Forbidden|Google is refusing Debug Chrome/i;

/** Until when Google gets a break (null: no break now). */
export async function pausedUntil(now = Date.now()): Promise<Date | null> {
  const [r] = await q(`SELECT value FROM settings WHERE key = 'seo_google_pause'`);
  const until = r?.value?.until ? new Date(r.value.until) : null;
  return until && until.getTime() > now ? until : null;
}
/** When the last break ended, if it has (a step that failed for it runs again then). */
export async function pauseEnded(now = Date.now()): Promise<Date | null> {
  const [r] = await q(`SELECT value FROM settings WHERE key = 'seo_google_pause'`);
  const until = r?.value?.until ? new Date(r.value.until) : null;
  return until && until.getTime() <= now ? until : null;
}
export async function pauseGoogle(why: string, ms = PAUSE_MS) {
  const value = { until: new Date(Date.now() + ms).toISOString(), at: new Date().toISOString(), why: why.slice(0, 200) };
  await q(`INSERT INTO settings (key, value) VALUES ('seo_google_pause', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [JSON.stringify(value)]);
}
export const pausedMessage = (until: Date) =>
  `Google is refusing Debug Chrome for now (it showed a “403 Forbidden” page), so Flash gives it a break until ${until.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} and then carries on by itself.`;

/** A Google read from the last CACHE_MS, if there is one. */
export async function cached<T>(key: string, now = Date.now()): Promise<T | null> {
  const [r] = await q(`SELECT value->'entries'->$1 AS e FROM settings WHERE key = 'seo_serp_cache'`, [key]);
  return r?.e && now - Date.parse(r.e.at) < CACHE_MS ? (r.e.data as T) : null;
}
export async function remember(key: string, data: unknown, now = Date.now()) {
  const [r] = await q(`SELECT value FROM settings WHERE key = 'seo_serp_cache'`);
  const entries: Record<string, { at: string; data: unknown }> = { ...(r?.value?.entries ?? {}), [key]: { at: new Date(now).toISOString(), data } };
  const keep = Object.entries(entries).filter(([, e]) => now - Date.parse(e.at) < CACHE_MS).sort((a, b) => Date.parse(b[1].at) - Date.parse(a[1].at)).slice(0, CACHE_MAX);
  await q(`INSERT INTO settings (key, value) VALUES ('seo_serp_cache', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [JSON.stringify({ entries: Object.fromEntries(keep) })]);
}

// ---------------------------------------------------------------- the pace (1.17.0)
/** A Google read that has to wait for the pace: when the next page is free. Not a failure: the step carries on then. */
export class PaceError extends Error {
  until: Date;
  constructor(until: Date) { super(paceMessage(until)); this.until = until; }
}
const hm = (d: Date) => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
export const paceMessage = (until: Date) =>
  `Flash reads Google at most ${PACE_MAX} pages an hour, so Google doesn’t show its robot check; the next page is free at ${hm(until)}.`;
export const PACE_RE = /reads Google at most \d+ pages an hour/;
export const isPace = (e: unknown) => e instanceof PaceError || PACE_RE.test(String((e as any)?.message ?? e ?? ''));
/** Pure: with Google read at `times` (ms), when is the next page free? null: now. */
export function paceFree(times: number[], now = Date.now(), max = PACE_MAX, windowMs = PACE_WINDOW_MS): Date | null {
  const inWindow = times.filter((t) => now - t < windowMs).sort((a, b) => a - b);
  return inWindow.length < max ? null : new Date(inWindow[inWindow.length - max] + windowMs);
}
const readsNow = async () => ((await q(`SELECT value FROM settings WHERE key = 'seo_google_reads'`))[0]?.value?.at ?? []).map((x: string) => Date.parse(x)).filter(Number.isFinite) as number[];
/** When the next Google page is free (null: now). */
export async function paceUntil(now = Date.now()): Promise<Date | null> { return paceFree(await readsNow(), now); }
/** Take a Google page: null when one was free (it's counted), else when the next one is. One at a time (a lock). */
export async function takeGoogleRead(now = Date.now()): Promise<Date | null> {
  return tx(async (c) => {
    await c.query(`SELECT pg_advisory_xact_lock(hashtext('seo_google_reads'))`);
    const r = await c.query(`SELECT value FROM settings WHERE key = 'seo_google_reads'`);
    const times = ((r.rows[0]?.value?.at ?? []) as string[]).map((x) => Date.parse(x)).filter((t) => Number.isFinite(t) && now - t < PACE_WINDOW_MS);
    const until = paceFree(times, now);
    if (until) return until;
    const at = [...times, now].map((t) => new Date(t).toISOString());
    await c.query(`INSERT INTO settings (key, value) VALUES ('seo_google_reads', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [JSON.stringify({ at })]);
    return null;
  });
}

/**
 * Whether the first pass's Google steps wait now, and until when: Google's break, or the pace (1.17.0; it took the
 * place of the 30-minute gap between steps). Any business: it's the same Chrome.
 */
export async function googleWait(now = Date.now()): Promise<{ until: Date; why: string } | null> {
  const p = await pausedUntil(now);
  if (p) return { until: p, why: 'Google refused Debug Chrome for a while (a “403 Forbidden” page), so Flash gives it a break' };
  const free = await paceUntil(now);
  if (free) return { until: free, why: `Flash reads Google at most ${PACE_MAX} pages an hour, so Google doesn’t show its robot check` };
  return null;
}
