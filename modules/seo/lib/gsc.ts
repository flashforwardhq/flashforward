// Google Search Console by key: a service account's JSON key file, read-only (webmasters.readonly).
// Signs its own token with node:crypto, so there's no Google library to install.
import { createSign } from 'node:crypto';

/** Google's token address and the Search Console API (tests point both at a fake). */
export const GOOGLE_TOKEN = process.env.FF_GOOGLE_TOKEN ?? 'https://oauth2.googleapis.com/token';
export const GSC = process.env.FF_GSC_API ?? 'https://www.googleapis.com/webmasters/v3';
const SCOPE = 'https://www.googleapis.com/auth/webmasters.readonly';

export type ServiceKey = { client_email: string; private_key: string; project_id?: string };

/** The key file's text → the parts we use. Throws a plain message for anything that isn't one. */
export function parseKey(raw: string): ServiceKey {
  let k: any;
  try { k = JSON.parse(String(raw ?? '').trim()); } catch { throw new Error('That isn’t the key file. Choose the .json file Google Cloud downloaded, or paste all of it.'); }
  if (k?.type !== 'service_account' || !k.client_email || !/BEGIN PRIVATE KEY/.test(k.private_key ?? '')) throw new Error('That JSON isn’t a service account key. In Google Cloud, create a key for the service account (Keys → Add key → JSON).');
  return { client_email: k.client_email, private_key: k.private_key, project_id: k.project_id };
}

const b64u = (s: string | Buffer) => Buffer.from(s).toString('base64url');
export async function accessToken(k: ServiceKey): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const head = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64u(JSON.stringify({ iss: k.client_email, scope: SCOPE, aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
  let sig: string;
  try { sig = createSign('RSA-SHA256').update(`${head}.${claim}`).sign(k.private_key).toString('base64url'); } catch { throw new Error('The key file’s private key is damaged. Download a new key.'); }
  const res = await fetch(GOOGLE_TOKEN, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${claim}.${sig}` }),
    signal: AbortSignal.timeout(15_000),
  });
  const body: any = await res.json().catch(() => ({}));
  if (!res.ok || !body.access_token) throw new Error(body.error_description || body.error || `Google answered ${res.status}.`);
  return body.access_token;
}

async function api(tok: string, path: string, body?: unknown) {
  const res = await fetch(`${GSC}${path}`, {
    method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${tok}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(30_000),
  });
  const r: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 403 && /has not been used|disabled/i.test(r?.error?.message ?? '')) throw new Error('The Search Console API is off for that Google Cloud project. Turn on “Google Search Console API” in the project, wait a minute, and try again.');
    throw new Error(r?.error?.message || `Search Console answered ${res.status}.`);
  }
  return r;
}

/** The sitemaps submitted for a property (1.18.0): read-only, so the audit can say whether Google has the sitemap. */
export async function sitemaps(tok: string, property: string) {
  const r = await api(tok, `/sites/${encodeURIComponent(property)}/sitemaps`);
  return (r.sitemap ?? []).map((x: any) => ({ path: String(x.path ?? ''), lastDownloaded: x.lastDownloaded || undefined, errors: Number(x.errors ?? 0) || 0, warnings: Number(x.warnings ?? 0) || 0, pending: !!x.isPending }));
}
/** The properties the service account was added to. */
export async function listSites(tok: string): Promise<{ siteUrl: string; permissionLevel: string }[]> {
  return ((await api(tok, '/sites')).siteEntry ?? []).filter((s: any) => s.permissionLevel !== 'siteUnverifiedUser');
}
/** The property for a site: the domain property first, then a URL-prefix one. */
export function pickProperty(sites: { siteUrl: string }[], url: string) {
  const host = new URL(url).hostname.replace(/^www\./, '');
  const want = [`sc-domain:${host}`, `https://${host}/`, `https://www.${host}/`, `http://${host}/`, `http://www.${host}/`];
  return want.find((w) => sites.some((s) => s.siteUrl === w)) ?? '';
}

const day = (d: Date) => d.toISOString().slice(0, 10);
const ago = (n: number) => { const d = new Date(); d.setUTCDate(d.getUTCDate() - n); return d; };
type Row = { keys?: string[]; clicks: number; impressions: number; ctr: number; position: number };

/** The last 90 days by day, the 28-day totals, and the top 50 searches and pages of those 28 days. */
export async function pull(tok: string, property: string) {
  const p = `/sites/${encodeURIComponent(property)}/searchAnalytics/query`;
  const end = day(ago(1)), from28 = day(ago(28)), from90 = day(ago(90));
  const [daily, total, queries, pages] = await Promise.all([
    api(tok, p, { startDate: from90, endDate: end, dimensions: ['date'], rowLimit: 1000 }),
    api(tok, p, { startDate: from28, endDate: end }),
    api(tok, p, { startDate: from28, endDate: end, dimensions: ['query'], rowLimit: 50 }),
    api(tok, p, { startDate: from28, endDate: end, dimensions: ['page'], rowLimit: 50 }),
  ]);
  const t: Row = (total.rows ?? [])[0] ?? { clicks: 0, impressions: 0, ctr: 0, position: 0 };
  return {
    daily: (daily.rows ?? []) as Row[],
    totals: { clicks: t.clicks, impressions: t.impressions, ctr: t.ctr, position: t.position, days: 28, from: from28, to: end },
    queries: (queries.rows ?? []) as Row[],
    pages: (pages.rows ?? []) as Row[],
  };
}
