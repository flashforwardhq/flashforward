// Onboarding for SEO & AEO, as Flash tasks in Ready for you. Steps done in one sitting are one task, and each task's
// chat (modules/seo/page-setup.ts) walks through its steps in order. Whether a step is done is never stored on the
// task: it's read from what's really there (a saved site, a connected key, a passed check), so it can't drift.
import { homedir } from 'node:os';
import * as store from '../../../src/store.ts';
import { q } from '../../../src/db.ts';
import { AGENTS, defaultAgent, savedAgent, type AgentId } from '../../../src/agents.ts';
import { getSite, type Site } from './store.ts';
import { getSettings, prefsDone, existingDone, kitDone, type BacklinkSettings } from './backlinks.ts';

type StepDef = { id: string; label: string; done: (s: Site, x: Extra) => boolean; note?: (s: Site, x: Extra) => string };
type Group = { id: string; title: string; sub: string; unblocks: string; mins: number; conns?: string[]; position: number; ready?: (x: Extra) => boolean; steps: StepDef[] };
type Extra = { pages: number; gscOn: boolean; websiteOn: boolean; agent: AgentId; chromeOn: boolean; bl: BacklinkSettings; hasKeywords: boolean };

const ok = (s: Site, id: string) => !!s.checks?.[id]?.ok;
/** This agent's own Chrome check, if it was run with it (store.ts keeps one per agent). */
const chromeCheck = (s: Site, x: Extra) => (s.checks.claude_chrome?.agent ?? 'claude') === x.agent ? s.checks.claude_chrome : undefined;
const plannerProfileOf = (x: Extra) => (x.agent === 'claude' ? 'claude' : 'dedicated');
export const GROUPS: Group[] = [
  {
    id: 'computer', title: 'Get your computer ready for SEO & AEO', position: 20, mins: 5,
    sub: 'Flash uses Chrome on this computer to read Google and AI answers. Two quick checks.',
    unblocks: 'Keyword Planner, Search Console in Chrome, and AI answers for free',
    steps: [
      { id: 'claude_chrome', label: 'Flash can use the connected Chrome',
        // Its own check for this agent decides; without one, the app's Chrome check for it counts (1.24.1): choosing
        // the agent in Settings already checked its Chrome, so switching agents doesn't ask for the same thing twice.
        done: (s, x) => { const c = chromeCheck(s, x); return c ? !!c.ok : x.chromeOn; },
        note: (s, x) => { const c = chromeCheck(s, x); return c ? c.note ?? '' : x.chromeOn ? `Chrome connected for ${AGENTS[x.agent].name}` : ''; } },
      { id: 'debug_chrome', label: 'Debug Chrome opens Google and ChatGPT, logged out', done: (s) => ok(s, 'debug_chrome'), note: (s) => s.checks.debug_chrome?.note ?? '' },
    ],
  },
  {
    id: 'website', title: 'Connect your website and set your goals', position: 21, mins: 8, conns: ['website'],
    sub: 'Flash reads every page, finds where each one lives in your site’s code, and learns what a win looks like.',
    unblocks: 'The first audit of your site starts by itself',
    steps: [
      { id: 'site', label: 'Your website’s address', done: (s) => !!s.url, note: (s) => [s.url.replace(/^https?:\/\//, ''), s.platform, s.host && `on ${s.host}`].filter(Boolean).join(' · ') },
      { id: 'code', label: 'Where its code is', done: (s, x) => !!s.source && x.websiteOn, note: (s, x) => s.source ? `${s.source === 'folder' ? s.folder.replace(homedir(), '~') : s.repo} · ${x.pages} pages` : '' },
      { id: 'publish', label: 'How approved changes go live', done: (s) => !!s.publish, note: (s) => (s.publish === 'live' ? 'Straight to the live site' : s.publish === 'pr' ? 'A pull request for you to merge first' : '') },
      { id: 'goals', label: 'What a win looks like', done: (s) => !!(s.goals?.lead && s.goals?.market), note: (s) => s.goals?.lead ? `${s.goals.lead} · ${s.goals.market ?? ''}` : '' },
    ],
  },
  {
    id: 'google', title: 'Connect Google: Search Console and Keyword Planner', position: 22, mins: 10, conns: ['gsc'],
    sub: 'Both need your Google account, so they’re one sitting. Search Console shows how you do on Google; Keyword Planner shows how many people search.',
    unblocks: 'Real Google numbers on Analytics, and keyword research',
    steps: [
      { id: 'gsc', label: 'Google Search Console', done: (s, x) => !!s.gsc_property && (s.gsc_via === 'chrome' || x.gscOn),
        note: (s) => s.gsc_property ? `${s.gsc_property} · ${s.gsc_via === 'key' ? 'by key' : 'in Chrome'}` : '' },
      { id: 'planner', label: 'Google Keyword Planner in Chrome',
        done: (s, x) => ok(s, 'planner') && (!s.checks.planner.profile || s.checks.planner.profile === plannerProfileOf(x)),
        note: (s) => s.checks.planner?.note ?? '' },
    ],
  },
  {
    id: 'backlinks', title: 'Set up directory listings (Backlinks)', position: 23, mins: 5,
    ready: (x) => x.hasKeywords,
    sub: 'Pick your submission email, how many directories Flash posts to each day, any you are already listed on, and your keyword-optimized startup kit.',
    unblocks: 'Daily directory submissions and backlink tracking',
    steps: [
      { id: 'backlink_prefs', label: 'Submission email, daily pace & paid rule',
        done: (_s, x) => prefsDone(x.bl),
        note: (_s, x) => prefsDone(x.bl) ? `${x.bl.submission_email} · ${x.bl.daily_limit}/day · ${x.bl.allow_paid ? 'paid allowed (with approval)' : 'unpaid only'}` : '' },
      { id: 'backlink_existing', label: 'Directories you’re already listed on',
        done: (_s, x) => existingDone(x.bl),
        note: (_s, x) => existingDone(x.bl) ? (x.bl.already_listed.trim() ? 'Saved existing listings' : 'None yet') : '' },
      { id: 'backlink_kit', label: 'Startup submission kit & logo',
        done: (_s, x) => kitDone(x.bl),
        note: (_s, x) => kitDone(x.bl) ? `${x.bl.materials.tagline ?? ''}${x.bl.materials.logo_rel ? ' · logo ready' : ''}` : '' },
    ],
  },
];

async function extra(bid: number): Promise<Extra> {
  const [[p], conns, agent, bl, [kw]] = await Promise.all([
    q('SELECT count(*)::int AS n FROM seo_pages WHERE business_id = $1', [bid]),
    q(`SELECT id FROM connectors WHERE business_id = $1 AND id = ANY($2) AND status = 'on'`, [bid, ['gsc', 'website']]),
    savedAgent(),
    getSettings(bid),
    q(`SELECT EXISTS (SELECT 1 FROM seo_keywords WHERE business_id = $1 AND status = 'target') AS ok`, [bid]),
  ]);
  return { pages: p.n, gscOn: conns.some((c) => c.id === 'gsc'), websiteOn: conns.some((c) => c.id === 'website'), agent: agent?.id ?? defaultAgent(),
    chromeOn: agent?.browser === 'connected', bl, hasKeywords: !!kw?.ok };
}

/** Why a finished setup task came back, when it's because the agent CLI changed (1.24.1): it works in another
 *  browser, so the steps tied to the browser need checking there once. Empty for anything else. */
function whyBack(group: string, steps: { id: string; done: boolean; label: string }[], site: Site, x: Extra) {
  const name = AGENTS[x.agent].name;
  const moved = steps.filter((st) => !st.done && (
    st.id === 'claude_chrome' && !!site.checks.claude_chrome && !chromeCheck(site, x)
    || st.id === 'planner' && !!site.checks.planner?.profile && site.checks.planner.profile !== plannerProfileOf(x)));
  if (!moved.length || moved.length < steps.filter((st) => !st.done).length) return '';
  const what = moved.map((st) => st.id === 'planner' ? 'Keyword Planner' : 'Chrome').join(' and ');
  return `You switched the agent to ${name}. It works in ${x.agent === 'claude' ? 'your own Chrome' : 'FlashForward’s own Chrome'}, so ${what} needs checking there once. Everything else is kept${group === 'google' ? ', and the Ads account you chose before is the one to pick' : ''}.`;
}

/**
 * Make sure the business has its SEO setup tasks (once it has a profile and SEO is on), close the ones whose steps are
 * all done, and return each group with its steps for the dashboard.
 */
/** Called when a setup task has just been finished (1.18.3): module.ts plans the first pass at once. */
let setupDone: ((bid: number) => void) | null = null;
export const whenSetupDone = (fn: (bid: number) => void) => { setupDone = fn; };
export async function syncSetup(bid: number) {
  const [b, site, x, tasks] = await Promise.all([store.getBusinessRow(bid), getSite(bid), extra(bid), store.listTasks(bid)]);
  const [{ n: facts }] = await q('SELECT count(*)::int AS n FROM facts WHERE business_id = $1', [bid]);
  const on = b?.settings?.tools?.seo !== false;
  const out = [];
  for (const g of GROUPS) {
    const steps = g.steps.map((s) => ({ id: s.id, label: s.label, done: s.done(site, x), note: s.note?.(site, x) ?? '' }));
    const all = steps.every((s) => s.done);
    const ready = g.ready ? g.ready(x) : true;
    let t: any = tasks.find((t: any) => t.flow === 'seo_setup' && t.group === g.id);
    if (!ready && t && t.status !== 'done') {
      await q(`DELETE FROM tasks WHERE business_id = $1 AND id = $2 AND status <> 'done'`, [bid, t.id]);
      t = null;
    }
    if (!t && on && facts > 0 && ready) {
      const id = await store.putTask(bid, { id: `t-seo-${bid}-${g.id}`, kind: 'do', title: g.title, position: g.position, flow: 'seo_setup', tool: 'seo', group: g.id, conns: g.conns ?? [], mins: g.mins, sub: g.sub, unblocks: g.unblocks });
      t = { id, status: 'open' };
    }
    if (t && all && t.status !== 'done') { await store.setTask(bid, t.id, 'done', steps.map((s) => s.note).filter(Boolean).join(' · ').slice(0, 300)); t.status = 'done'; setupDone?.(bid); }
    if (t && !all && t.status === 'done') { // something stopped working: the task comes back, saying why
      await store.setTask(bid, t.id, 'open');
      await store.patchTask(bid, t.id, { back_why: whyBack(g.id, steps, site, x) });
    }
    out.push({ id: g.id, title: g.title, task: t?.id ?? '', status: t?.status ?? '', steps, done: all });
  }
  return out;
}

/**
 * What a new site's first pass still waits for (1.16.0, owner's call 2026-12-11): everything it reads has to be
 * connected first, so no step fails for a connection that isn't there yet. The audit needs only the website and
 * doesn't wait. Empty when everything is ready; otherwise the setup tasks to finish, in the owner's words:
 * "Get your computer ready (Debug Chrome) · Connect Google (Keyword Planner)".
 */
export const PASS_NEEDS: { group: string; name: string; steps: Record<string, string> }[] = [
  { group: 'computer', name: 'Get your computer ready', steps: { claude_chrome: 'Chrome', debug_chrome: 'Debug Chrome' } },
  { group: 'website', name: 'Connect your website', steps: { goals: 'your goals' } },
  { group: 'google', name: 'Connect Google', steps: { gsc: 'Search Console', planner: 'Keyword Planner' } },
];
export async function passGate(bid: number, site?: Site): Promise<string> {
  const [s, x] = await Promise.all([site ?? getSite(bid), extra(bid)]);
  const out: string[] = [];
  for (const n of PASS_NEEDS) {
    const g = GROUPS.find((g) => g.id === n.group)!;
    const missing = g.steps.filter((st) => st.id in n.steps && !st.done(s, x)).map((st) => n.steps[st.id]);
    if (missing.length) out.push(`${n.name} (${missing.join(', ')})`);
  }
  return out.join(' · ');
}

/** Profiles of this computer's Chrome that have the Claude in Chrome extension. Reads the folder names only. */
/** The Chrome profiles with Claude in Chrome installed: the core's check now (app 1.8.0, src/chrome-doctor.ts). */
export { claudeExtension } from '../../../src/chrome-doctor.ts';
