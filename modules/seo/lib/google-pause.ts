// Reading Google gently in Debug Chrome (SEO 1.16.1, owner's call 2026-12-11). Google answered the first pass's
// rankings with "403. That's an error. Your client does not have permission…" after about 20 searches in 6 minutes,
// and Flash took the empty page for "not in the top 20". Now:
//   - that page is a block (debug-chrome.ts → blocked), never a result;
//   - after one, Google gets a break: no Google read from this computer for PAUSE_MS, then Flash carries on by itself
//     (nothing for the owner to click, so no task);
//   - a search read in the last CACHE_MS is reused, not read again (the ranking watch right after "Google results");
//   - the first pass leaves GAP_MS between two steps that read Google.
// Debug Chrome is one per computer, so all of this is too (the settings table, not one business).
import { q } from '../../../src/db.ts';
export { FORBIDDEN_RE } from './debug-chrome.ts';

export const PAUSE_MS = 2 * 60 * 60_000;
export const CACHE_MS = 6 * 60 * 60_000;
export const GAP_MS = 30 * 60_000;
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

/**
 * Whether the first pass's Google steps wait now, and until when: Google's break, or GAP_MS after the last step that
 * read Google ended (any business: it's the same Chrome).
 */
export async function googleWait(now = Date.now()): Promise<{ until: Date; why: string } | null> {
  const p = await pausedUntil(now);
  if (p) return { until: p, why: 'Google refused Debug Chrome for a while (a “403 Forbidden” page), so Flash gives it a break' };
  const [r] = await q(`SELECT max(ended_at) AS at FROM runs WHERE tool = 'seo' AND step = ANY($1) AND ended_at IS NOT NULL`, [[...GOOGLE_READERS]]);
  const last = r?.at ? new Date(r.at).getTime() : 0;
  if (last && now - last < GAP_MS) return { until: new Date(last + GAP_MS), why: 'a short gap between Google reads, so Google doesn’t block Flash' };
  return null;
}
