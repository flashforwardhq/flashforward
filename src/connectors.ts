// Connectors that work today, and how each one is set up. A tool lists what it needs (Tool.needs); a need
// that isn't connected becomes a Flash task, "Connect … for <tool>", where Flash explains the steps and
// takes the key. Keys go straight to the `connectors.secret` column: never into a chat, a log or the browser.
//
//   key     an API key you paste once; Flash checks it works before saving it
//   chrome  the agent's Chrome (Claude in Chrome, or FlashForward's own Chrome window for Codex and Antigravity),
//           signed in to the site; Flash checks it can open the page
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as store from './store.ts';
import { ROOT } from './config.ts';
import { q } from './db.ts';
import { TOOLS } from './tools/index.ts';
import { siteCallWith } from './online.ts';

export type ConnectorDef = {
  id: string;
  name: string;
  kind: 'key' | 'chrome';
  /** What FlashForward uses it for, one line. */
  what: string;
  /** How to get it set up, one step per line. */
  steps: string[];
  link?: string;
  /** Placeholder for the key box, like "AIza…". */
  hint?: string;
  /** Check a key; returns what to show as the account. Throws a plain message when it doesn't work. */
  test?: (key: string) => Promise<{ account: string; data?: Record<string, unknown> }>;
  /** A Chrome connector: the module step that checks it (given `{ handle }`), and what the run says ("You connected …"). */
  check?: { tool: string; step: string; label: string };
};

const last4 = (k: string) => `…${k.slice(-4)}`;
async function getJson(url: string, headers: Record<string, string>) {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(15_000) });
  const body: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error?.message || body?.error || `The service answered ${res.status}.`);
  return body;
}
const pick = (have: string[], want: string[]) => want.find((w) => have.includes(w)) ?? have[0];
/** Instagram API with Instagram Login. */
export const IG = process.env.FF_IG_API ?? 'https://graph.instagram.com/v27.0';
/** Instagram API with Unified login (newer apps): a system-user token on graph.facebook.com. */
export const FB = process.env.FF_FB_API ?? 'https://graph.facebook.com/v27.0';
/** ImgBB's upload address (tests point both at a fake). */
export const IMGBB = process.env.FF_IMGBB_API ?? 'https://api.imgbb.com/1/upload';

export const CONNECTORS: ConnectorDef[] = [
  {
    id: 'gemini', name: 'Google Gemini', kind: 'key',
    what: 'Makes the pictures for your posts with Gemini’s image model (Nano Banana). Billed per image to your Google account.',
    link: 'https://aistudio.google.com/apikey', hint: 'AIza…',
    steps: [
      'Open Google AI Studio (link below) and sign in with your Google account.',
      'Click “Create API key”. Pick or create a Google Cloud project when it asks.',
      'Image models need billing turned on for that project: AI Studio shows a “Set up billing” link if it isn’t.',
      'Copy the key and paste it in the box below.',
    ],
    async test(key) {
      const body = await getJson('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000', { 'x-goog-api-key': key });
      const names: string[] = (body.models ?? []).map((m: any) => String(m.name).replace(/^models\//, ''));
      const image = names.filter((n) => /image/.test(n) && /gemini/.test(n));
      if (!image.length) throw new Error('The key works, but it has no Gemini image model. Check that the project has the Gemini API turned on.');
      const model = pick(image, ['gemini-3-pro-image-preview', 'gemini-2.5-flash-image', 'gemini-2.5-flash-image-preview']);
      return { account: `Key ${last4(key)} · ${model}`, data: { model } };
    },
  },
  {
    id: 'openrouter', name: 'OpenRouter', kind: 'key',
    what: 'One key for many image models, Gemini’s included. Billed from your OpenRouter credits.',
    link: 'https://openrouter.ai/settings/keys', hint: 'sk-or-…',
    steps: [
      'Open OpenRouter (link below) and sign in.',
      'Add a few dollars of credits under Settings → Credits.',
      'Under Keys, click “Create key” and copy it.',
      'Paste it in the box below.',
    ],
    async test(key) {
      const me = await getJson('https://openrouter.ai/api/v1/key', { Authorization: `Bearer ${key}` });
      const models = await getJson('https://openrouter.ai/api/v1/models', {}).catch(() => ({ data: [] }));
      const image = (models.data ?? []).filter((m: any) => (m.architecture?.output_modalities ?? []).includes('image')).map((m: any) => String(m.id));
      const model = pick(image.length ? image : ['google/gemini-2.5-flash-image'], ['google/gemini-3-pro-image-preview', 'google/gemini-2.5-flash-image', 'google/gemini-2.5-flash-image-preview']);
      return { account: `${me.data?.label || 'Key'} ${last4(key)} · ${model}`, data: { model } };
    },
  },
  {
    id: 'instagram_api', name: 'Instagram posting', kind: 'key',
    what: 'Posts what you approve to your Instagram, through Instagram’s own API. Needs a professional (Business or Creator) account.',
    link: 'https://developers.facebook.com/apps/', hint: 'EAA… (or IGAA… from an older app)',
    steps: [
      'The Instagram account must be a public professional account (in the app: Settings → Account type and tools).',
      'On developers.facebook.com, open your app (it must belong to your business portfolio). Go to Use cases → Instagram API → “API setup with Unified login”.',
      'In “1. Configure your app”, click “Create new configuration”: pick your Instagram account, keep instagram_basic and instagram_content_publish, and choose “Never” for expiry if it asks. Then save a redirect URL (your website’s address works).',
      'Under App roles → Roles → Add people, pick “Instagram Tester” and your Instagram handle. Accept it on instagram.com: Settings → Website permissions → Apps and websites → Tester invites.',
      'Back in “API setup with Unified login”, under “2. Generate access tokens”, click “Generate token”, log in, and copy the token (Meta shows it only once).',
      'Paste it in the box below. FlashForward checks which Instagram account it can post to.',
    ],
    async test(key) {
      // Older apps (“API setup with Instagram login”) give an Instagram user token; it lasts 60 days and is refreshed weekly.
      if (/^IG/.test(key)) {
        const me = await getJson(`${IG}/me?fields=user_id,username,account_type&access_token=${encodeURIComponent(key)}`, {});
        if (!me.user_id && !me.id) throw new Error('Instagram didn’t say which account this is.');
        if (me.account_type && !/BUSINESS|CREATOR|MEDIA_CREATOR/i.test(me.account_type)) throw new Error(`@${me.username} is a personal account. Switch it to a professional account first.`);
        return { account: `@${me.username}`, data: { api: 'instagram', userId: String(me.user_id ?? me.id), username: me.username, refreshedAt: new Date().toISOString() } };
      }
      // Unified login: a system-user token; /me is the system user, so ask which Instagram accounts it was given.
      const r = await getJson(`${FB}/me/assigned_instagram_accounts?fields=id,username`, { Authorization: `Bearer ${key}` });
      const accounts = (r.data ?? []).filter((a: any) => a?.id).map((a: any) => ({ id: String(a.id), username: String(a.username ?? '') }));
      if (!accounts.length) throw new Error('The token works, but no Instagram account is assigned to it. Edit the configuration and pick your Instagram account, then generate a new token.');
      const a = accounts[0];
      return { account: `@${a.username}${accounts.length > 1 ? ` (+${accounts.length - 1} more)` : ''}`, data: { api: 'unified', userId: a.id, username: a.username, accounts } };
    },
  },
  {
    id: 'imgbb', name: 'ImgBB (image host)', kind: 'key',
    what: 'Instagram fetches each picture from a web address, and FlashForward runs on your computer. Each slide is put on ImgBB for an hour while it posts, then deleted.',
    link: 'https://api.imgbb.com/', hint: 'a 32-character key',
    steps: [
      'Open ImgBB’s API page (link below) and sign in (a free account is enough).',
      'Click “Get API key” and copy it.',
      'Paste it in the box below.',
    ],
    async test(key) {
      // FlashForward's logo (240×240), deleted after a minute. ImgBB refuses a blank 1×1 picture as "forbidden".
      const form = new FormData();
      form.set('image', readFileSync(join(ROOT, 'assets/imgbb-check.jpg')).toString('base64'));
      const res = await fetch(`${IMGBB}?expiration=60&key=${encodeURIComponent(key)}`, { method: 'POST', body: form, signal: AbortSignal.timeout(20_000) });
      const body: any = await res.json().catch(() => ({}));
      if (!res.ok || !body?.data?.url) throw new Error(body?.error?.message || `ImgBB answered ${res.status}.`);
      return { account: `Key ${last4(key)}` };
    },
  },
  {
    id: 'instagram', name: 'Instagram in Chrome', kind: 'chrome',
    check: { tool: 'social', step: 'check_instagram', label: 'Instagram' },
    what: 'Flash reads your competitors’ posts and how yours do, in the Chrome connected to your agent. It never likes, follows or comments.',
    steps: [
      'Connect Chrome in Settings → Agent and Chrome (Claude Code uses the Claude in Chrome extension; Codex and Antigravity use FlashForward’s own Chrome window).',
      'In that Chrome, log in to Instagram with your business account.',
      'Type your Instagram handle below. Flash opens your profile in Chrome to check it works (about 30 seconds).',
    ],
  },
  // SEO & AEO connects these in its own Ready for you tasks (modules/seo/module.ts): a key file and a folder don't fit a
  // one-line key box. They're listed here so Connectors shows them and Disconnect deletes what was saved.
  {
    id: 'gsc', name: 'Google Search Console', kind: 'key',
    what: 'How your site does on Google: clicks, impressions and positions, read-only, through a service account key.',
    link: 'https://search.google.com/search-console',
    steps: ['Connect it in the SEO & AEO task “Connect Google” in Ready for you. It takes the key file.'],
    async test() { throw new Error('Connect Search Console in the SEO & AEO task “Connect Google” in Ready for you.'); },
  },
  {
    id: 'dataforseo', name: 'DataForSEO', kind: 'key',
    what: 'Paid keyword, ranking and AI-answer data for SEO & AEO: search volumes, Google results, AI Mode and ChatGPT answers. Billed per call by DataForSEO, on your own account.',
    link: 'https://app.dataforseo.com/api-access', hint: 'your API login and password, as login:password',
    steps: [
      'Sign in at DataForSEO (link below), or create an account and add a little balance.',
      'Open API Access and copy your API login (an email) and API password (not your account password).',
      'Paste them in the box below as login:password, with a colon between them.',
    ],
    async test(key) {
      const i = key.indexOf(':');
      if (i < 1) throw new Error('Paste it as login:password, with a colon between them.');
      const base = process.env.FF_DATAFORSEO_API || 'https://api.dataforseo.com/v3';
      const res = await fetch(`${base}/appendix/user_data`, { headers: { Authorization: `Basic ${Buffer.from(key).toString('base64')}` }, signal: AbortSignal.timeout(20_000) });
      const j: any = await res.json().catch(() => ({}));
      if (res.status === 401 || j.status_code === 40100) throw new Error('the login or password is wrong.');
      if (!res.ok || j.status_code !== 20000) throw new Error(j.status_message || `it answered ${res.status}`);
      const u = j.tasks?.[0]?.result?.[0] ?? {};
      return { account: `${u.login ?? key.slice(0, i)}${u.money?.balance != null ? ` · $${Number(u.money.balance).toFixed(2)} left` : ''}`, data: { balance: u.money?.balance ?? null } };
    },
  },
  {
    id: 'treg', name: 'treg', kind: 'key',
    what: 'One key for many data providers, including DataForSEO’s keyword, ranking and AI-answer data for SEO & AEO. Billed per call from your treg balance.',
    link: 'https://treg.to', hint: 'a treg team token',
    steps: [
      'Sign in at treg.to (link below), or create an account.',
      'Create a team token (or an agent token, which you can cap), and copy it.',
      'Paste it in the box below.',
    ],
    async test(key) {
      const base = process.env.FF_TREG_API || 'https://treg.to';
      const res = await fetch(`${base}/tools`, { headers: { 'X-Treg-Token': key }, signal: AbortSignal.timeout(20_000) });
      if (res.status === 401 || res.status === 403) throw new Error('the token is wrong or has been revoked.');
      if (!res.ok) throw new Error(`it answered ${res.status}`);
      return { account: 'treg token' };
    },
  },
  {
    id: 'deploy_hook', name: 'Deploy hook', kind: 'key',
    what: 'A private link from your host (Vercel, Netlify, Cloudflare Pages) that starts a deploy. When the host blocks or skips a deploy of Flash’s commits, Flash starts it with this.',
    hint: 'https://api.vercel.com/v1/integrations/deploy/…',
    steps: [
      'Open your site’s project on your host. Vercel: Settings → Git → Deploy Hooks. Netlify: Site configuration → Build & deploy → Build hooks. Cloudflare Pages: Settings → Builds → Deploy hooks.',
      'Create a hook for the branch your site deploys from (usually main). Name it FlashForward.',
      'Copy the link and paste it below. Flash only checks it looks right; it doesn’t start a deploy now.',
    ],
    async test(key) {
      let u: URL;
      try { u = new URL(key.trim()); } catch { throw new Error('That isn’t a link. Paste the whole deploy hook address.'); }
      const host = /vercel\.com$/.test(u.hostname) ? 'Vercel' : /netlify\.com$/.test(u.hostname) ? 'Netlify' : /cloudflare\.com$/.test(u.hostname) ? 'Cloudflare Pages' : '';
      if (u.protocol !== 'https:' || !host) throw new Error('That doesn’t look like a Vercel, Netlify or Cloudflare deploy hook.');
      return { account: `${host} hook ${last4(key.trim())}` };
    },
  },
  {
    id: 'flashforward_site', name: 'FlashForward Creators', kind: 'key',
    what: 'Lists your styles on flashforward.site so people can order them from your link, and brings their orders here. You accept every order and approve every result; the work runs on this computer.',
    link: 'https://flashforward.site', hint: 'ffc_…',
    steps: [
      'Creators is invite only for now: the FlashForward team sends you a creator token (it starts with ffc_).',
      'Paste it below. Only this computer keeps it.',
      'Then open Creators → Sell, and put a style online.',
    ],
    async test(key) {
      const me = await siteCallWith(key.trim(), 'me');
      return { account: `${me.name || me.handle}${me.x ? ` · @${me.x}` : ''}`, data: { handle: me.handle, x: me.x, site: me.site } };
    },
  },
  {
    id: 'website', name: 'Your website', kind: 'key',
    what: 'Where your site’s code is (a folder on this computer, or GitHub), so approved SEO changes can go live.',
    steps: ['Connect it in the SEO & AEO task “Connect your website and set your goals” in Ready for you.'],
    async test() { throw new Error('Connect your website in the SEO & AEO task in Ready for you.'); },
  },
];
export const connectorById = (id: string) => CONNECTORS.find((c) => c.id === id);
/** What the dashboard needs to show a connector's setup (never the test, never a secret). */
export const publicDefs = () => CONNECTORS.map(({ test: _t, ...d }) => d);

// ---------------------------------------------------------------- keys
export async function connectKey(bid: number, id: string, raw: string) {
  const def = connectorById(id);
  if (!def || def.kind !== 'key' || !def.test) throw new Error(`${id} isn’t connected with a key.`);
  const key = String(raw ?? '').trim();
  if (key.length < 20 || /\s/.test(key)) throw new Error('That doesn’t look like a whole key. Copy it again and paste all of it.');
  const { account, data } = await def.test(key).catch((e: any) => { throw new Error(`${def.name} didn’t accept the key: ${e.message}`); });
  await store.setConnector(bid, id, { status: 'on', account, secret: { key }, data: data ?? {} });
  await completeSetup(bid);
  return { account };
}
export async function disconnect(bid: number, id: string) {
  await q(`UPDATE connectors SET status = 'off', secret = NULL, account = '', updated_at = now() WHERE business_id = $1 AND id = $2`, [bid, id]);
}
/** A connector's saved secret and data, for the code that uses it. Never send this to the browser. */
export async function secretOf(bid: number, id: string): Promise<{ key?: string; data: any } | null> {
  const [r] = await q(`SELECT secret, data FROM connectors WHERE business_id = $1 AND id = $2 AND status = 'on'`, [bid, id]);
  return r ? { ...(r.secret ?? {}), data: r.data ?? {} } : null;
}
/** Save a new secret for a connector that's on (a refreshed token), keeping its status and account. */
export async function setSecret(bid: number, id: string, secret: Record<string, unknown>, data?: Record<string, unknown>) {
  await q(`UPDATE connectors SET secret = $3, data = data || coalesce($4::jsonb, '{}'::jsonb), updated_at = now() WHERE business_id = $1 AND id = $2`,
    [bid, id, JSON.stringify(secret), data ? JSON.stringify(data) : null]);
}
export async function isOn(bid: number, ids: string[]) {
  const [r] = await q(`SELECT count(*)::int AS n FROM connectors WHERE business_id = $1 AND id = ANY($2) AND status = 'on'`, [bid, ids]);
  return r.n > 0;
}

// ---------------------------------------------------------------- setup tasks
/**
 * Make sure every tool that's on has a Flash task for each need that isn't connected yet. Runs once the
 * business has a profile (before that, the profile is the only thing to do), and again every heartbeat plan.
 */
export async function ensureSetup(bid: number) {
  const b = await store.getBusinessRow(bid);
  if (!b) return;
  const [{ n }] = await q('SELECT count(*)::int AS n FROM facts WHERE business_id = $1', [bid]);
  if (!n) return;
  const tasks = await store.listTasks(bid);
  let pos = 2;
  for (const tool of TOOLS) {
    if (!tool.needs?.length || b.settings.tools?.[tool.id] === false) continue;
    for (const need of tool.needs) {
      pos++;
      const key = `${tool.id}.${need.id}`;
      if (tasks.some((t) => t.flow === 'connect' && t.need === key)) continue;
      if (await isOn(bid, need.any)) continue;
      await store.putTask(bid, {
        kind: 'do', title: need.task, position: pos,
        flow: 'connect', need: key, tool: tool.id, conns: need.any, optional: !!need.optional,
        mins: need.mins ?? 3, sub: need.why, unblocks: need.unblocks,
      });
    }
  }
}
/** Close setup tasks whose need is now connected. */
export async function completeSetup(bid: number) {
  for (const t of await store.listTasks(bid)) {
    if (t.flow !== 'connect' || t.status === 'done') continue;
    if (await isOn(bid, t.conns ?? [])) {
      const [c] = await q(`SELECT c.id, c.account FROM connectors c WHERE c.business_id = $1 AND c.id = ANY($2) AND c.status = 'on' LIMIT 1`, [bid, t.conns]);
      await store.setTask(bid, t.id, 'done', `Connected ${connectorById(c.id)?.name ?? c.id}${c.account ? ` (${c.account})` : ''}.`);
    }
  }
}
