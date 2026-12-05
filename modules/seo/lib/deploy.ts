// Did the host actually deploy what Flash pushed? Read the host's own verdict for the pushed commit on GitHub (Vercel,
// Netlify, Cloudflare Pages, Render and GitHub Pages all report there), find the reason when it didn't, and say what fixes
// it. Plain code, read-only (`gh api`); the only thing it ever starts is the owner's own deploy hook, when they connected
// one and the reason is one a hook fixes.
//
// Known reasons (REASONS) carry a plain explanation and the fix, Flash's recommendation first. Anything else is passed to
// the owner as the host said it, with "Flash can look into it with you": never a guessed fix. No verdict on GitHub at all
// (a host that doesn't report there, or `gh` missing): the live-page check in publish.ts stays the judge.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { secretOf } from '../../../src/connectors.ts';

const run = promisify(execFile);

export type HostCheck = { context: string; state: 'success' | 'pending' | 'failure'; description: string; url: string };
export type Verdict = { state: 'success' | 'pending' | 'failure' | 'none'; sha: string; checks: HostCheck[]; reason?: Reason };
export type Reason = { key: string; host: string; plain: string; fixes: string[]; hookFixes: boolean; raw: string };

const HOSTS = /vercel|netlify|cloudflare|pages|render|deploy/i;
const hostName = (c: string) => /vercel/i.test(c) ? 'Vercel' : /netlify/i.test(c) ? 'Netlify' : /cloudflare/i.test(c) ? 'Cloudflare Pages' : /render/i.test(c) ? 'Render' : /pages/i.test(c) ? 'GitHub Pages' : 'your host';

/** The host's verdicts for one commit. Statuses (Vercel, Netlify, Cloudflare) and check runs (GitHub Pages, others). */
export async function hostChecks(repo: string, sha: string, siteUrl = ''): Promise<HostCheck[] | null> {
  if (!repo || !sha) return null;
  const gh = async (path: string) => JSON.parse((await run('gh', ['api', path], { timeout: 20_000, maxBuffer: 8 << 20 })).stdout || '{}');
  let all: HostCheck[] = [];
  try {
    const s = await gh(`repos/${repo}/commits/${sha}/status`);
    all = (s.statuses ?? []).map((x: any) => ({ context: String(x.context), state: x.state === 'success' ? 'success' : x.state === 'pending' ? 'pending' : 'failure', description: String(x.description ?? ''), url: String(x.target_url ?? '') }));
    const c = await gh(`repos/${repo}/commits/${sha}/check-runs`).catch(() => ({}));
    for (const r of c.check_runs ?? []) all.push({ context: String(r.name), state: r.status !== 'completed' ? 'pending' : ['success', 'neutral', 'skipped'].includes(r.conclusion) ? 'success' : 'failure', description: String(r.output?.title ?? r.conclusion ?? ''), url: String(r.details_url ?? '') });
  } catch { return null; } // gh missing, not signed in, or no access: no verdict
  return siteChecks(all, siteUrl);
}

/** Only hosting. A repo with several projects on one host (two Vercel projects, say): prefer the one named like the site. */
export function siteChecks(all: HostCheck[], siteUrl = ''): HostCheck[] {
  const hosting = all.filter((x) => HOSTS.test(x.context) && !/railway|backend|api\./i.test(`${x.context} ${x.description}`));
  // The site's own name: https://www.pillarapp.site → "pillar" (without dropping "www." every www site matched nothing,
  // and another project's blocked deploy on the same repo decided for the site's).
  const name = siteUrl.replace(/^https?:\/\//, '').split('/')[0].toLowerCase().replace(/^www\./, '').split('.')[0].replace(/app$/, '');
  const mine = name ? hosting.filter((x) => `${x.context} ${x.url}`.toLowerCase().includes(name)) : [];
  return mine.length ? mine : hosting;
}

/** Known reasons a deploy doesn't happen, and what fixes each. The first fix is Flash's recommendation. */
const REASONS: { key: string; test: RegExp; host?: RegExp; plain: (h: string) => string; fixes: (h: string) => string[]; hookFixes?: boolean }[] = [
  { key: 'author', test: /deployment (was|has been) blocked|blocked/i, host: /vercel/i, hookFixes: true,
    plain: (h) => `${h} only deploys commits written by members of the ${h} account the site belongs to, and Flash commits with your name, which isn't a member.`,
    fixes: (h) => [
      `Create a Deploy Hook in ${h} (project → Settings → Git → Deploy Hooks, branch main) and paste it in Connectors → Deploy hook. Flash then starts each deploy itself, whoever wrote the commit. Whoever owns the ${h} account does this once.`,
      `Or the ${h} account owner adds you as a member (on ${h} that needs a paid team plan).`,
      `Or, this time only, the ${h} account owner presses Redeploy on the latest deployment of main.`] },
  { key: 'skipped', test: /ignored build step|skipped|canceled/i,
    plain: (h) => `${h} skipped the build on purpose: a rule in the project ("Ignored Build Step", or a newer commit replaced this one) said there was nothing to build.`,
    fixes: (h) => [`Check the project's Ignored Build Step setting in ${h}; if a newer commit was deployed instead, nothing is needed and Flash checks the live pages.`] },
  { key: 'build', test: /build failed|failed to build|error|exited with|command failed/i,
    plain: (h) => `${h} tried to build the site and the build failed, so the old version stays live.`,
    fixes: (h) => [`Open the chat: Flash builds the site on this computer to find the error and drafts the fix for your approval.`, `Or open the build log in ${h} (link above) and fix the error there.`] },
  { key: 'env', test: /environment variable|env var|missing secret/i,
    plain: (h) => `${h} needs a setting (an environment variable) the build can't find.`,
    fixes: (h) => [`Add the missing environment variable in ${h} → project → Settings → Environment Variables, then redeploy.`] },
  { key: 'limits', test: /limit|quota|exceeded|paused|suspended|payment|billing/i,
    plain: (h) => `${h} stopped deploying because of the account: a usage limit, a pause, or billing.`,
    fixes: (h) => [`Whoever owns the ${h} account checks its usage and billing page; Flash checks again once it's sorted.`] },
];

export function reasonOf(checks: HostCheck[]): Reason | undefined {
  const bad = checks.find((c) => c.state === 'failure');
  if (!bad) return undefined;
  const h = hostName(bad.context), raw = `${bad.context}: ${bad.description}`.trim();
  const k = REASONS.find((r) => r.test.test(bad.description) && (!r.host || r.host.test(bad.context)));
  if (k) return { key: k.key, host: h, plain: k.plain(h), fixes: k.fixes(h), hookFixes: !!k.hookFixes, raw };
  return { key: 'unknown', host: h, raw, hookFixes: false, plain: `${h} didn't deploy it and said: “${bad.description || 'no reason given'}”. Flash doesn't know this one.`,
    fixes: [`Open the chat: Flash looks into it with you (the host's page is linked above).`] };
}

export async function verdict(repo: string, sha: string, siteUrl = ''): Promise<Verdict> {
  const checks = await hostChecks(repo, sha, siteUrl);
  if (!checks?.length) return { state: 'none', sha, checks: [] };
  const state = checks.some((c) => c.state === 'failure') ? 'failure' : checks.some((c) => c.state === 'pending') ? 'pending' : 'success';
  return { state, sha, checks, reason: reasonOf(checks) };
}

/** The owner's deploy hook (Connectors → Deploy hook), if connected: start a deploy. Returns false without one. */
export async function callHook(bid: number): Promise<boolean> {
  const s = await secretOf(bid, 'deploy_hook');
  const url = String(s?.key ?? '');
  if (!/^https:\/\//.test(url)) return false;
  const r = await fetch(url, { method: 'POST', signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`The deploy hook answered ${r.status}.`);
  return true;
}
