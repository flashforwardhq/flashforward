// The online link (app 1.19.0): FlashForward talking to flashforward.site for a business that connected it.
//
// Only for businesses that connected "FlashForward Creators" (connector `flashforward_site`, a creator token from the
// site); nothing happens for anyone else. This computer only ever calls out (it never opens a port), so it works
// behind any home router. What it sends, by feature, is listed in modules/creators/README.md → "What goes online".
//
// Modules use it through:
//   siteCall(bid, action, body?)   one call to the site's API as this business (GET without a body, POST with one)
//   siteUpload(bid, file)          upload a file this business made (a sample, a finished order) → its public URL
//   onlinePoll(name, fn)           fn(bids) every 10 s with the businesses that are connected (a module can't run
//                                  its own timer; this is the one timer for everything online)
import { readFileSync, statSync } from 'node:fs';
import { basename, extname } from 'node:path';
import { q } from './db.ts';
import { secretOf } from './connectors.ts';

export const SITE = (process.env.FF_SITE_URL || 'https://flashforward.site').replace(/\/+$/, '');
export const SITE_CONNECTOR = 'flashforward_site';

/** One call to the creators API with a token (also used by the connector's key check). */
export async function siteCallWith(token: string, action: string, body?: unknown, timeoutMs = 20_000): Promise<any> {
  const res = await fetch(`${SITE}/api/creators?a=${encodeURIComponent(action)}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const out: any = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(out?.error || `flashforward.site answered ${res.status}.`), { status: res.status });
  return out;
}

export async function siteCall(bid: number, action: string, body?: unknown): Promise<any> {
  const s = await secretOf(bid, SITE_CONNECTOR);
  if (!s?.key) throw new Error('Connect FlashForward Creators first (Connectors).');
  return siteCallWith(s.key, action, body);
}

const TYPES: Record<string, string> = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.pdf': 'application/pdf', '.zip': 'application/zip',
};
export const typeOf = (file: string) => TYPES[extname(file).toLowerCase()] ?? '';

/** Upload a file from this computer to the site's storage, as this business. Returns its public URL. */
export async function siteUpload(bid: number, file: string, name = basename(file)): Promise<{ url: string; name: string }> {
  const type = typeOf(file);
  if (!type) throw new Error(`${name}: that kind of file can't go online (pictures, videos, sound, PDF or ZIP).`);
  const size = statSync(file).size;
  const up = await siteCall(bid, 'upload-own', { name, type, size });
  const res = await fetch(up.url, { method: 'PUT', headers: up.headers, body: readFileSync(file), signal: AbortSignal.timeout(10 * 60_000) });
  const out: any = await res.json().catch(() => ({}));
  if (!res.ok || !out.url) throw new Error(`Couldn't upload ${name}: ${out?.error?.message || out?.error || res.status}.`);
  return { url: String(out.url), name };
}

// ---------------------------------------------------------------- the poll
const polls = new Map<string, (bids: number[]) => Promise<void>>();
export function onlinePoll(name: string, fn: (bids: number[]) => Promise<void>) { polls.set(name, fn); }

let timer: NodeJS.Timeout | null = null;
let busy = false;
const lastError = new Map<string, string>();
async function tick() {
  if (busy || !polls.size) return;
  busy = true;
  try {
    const rows = await q(`SELECT business_id FROM connectors WHERE id = $1 AND status = 'on'`, [SITE_CONNECTOR]);
    const bids = rows.map((r: any) => Number(r.business_id));
    if (!bids.length) return;
    for (const [name, fn] of polls) {
      try { await fn(bids); lastError.delete(name); }
      catch (e: any) {
        // Said once per new error, not every 10 s while the site or the network is down.
        const m = String(e?.message ?? e);
        if (lastError.get(name) !== m) console.error(`[online] ${name}: ${m}`);
        lastError.set(name, m);
      }
    }
  } catch { /* the database is restarting: next tick */ } finally { busy = false; }
}
/** One poll now (tests, and "check now"). */
export const pollOnce = () => tick();
export function startOnline(seconds = Number(process.env.FF_ONLINE_SECONDS || 10)) {
  if (timer || process.env.FF_ONLINE === '0') return;
  timer = setInterval(() => void tick(), Math.max(5, seconds) * 1000);
  timer.unref();
}
export function stopOnline() { if (timer) clearInterval(timer); timer = null; }
