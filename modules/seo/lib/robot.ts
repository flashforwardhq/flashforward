// A robot check on the free path (SEO 1.7.0, owner's call 2026-12-10). Debug Chrome is a new, signed-out browser, so
// Google or ChatGPT sometimes show "are you a robot?" instead of answering. Flash never gets around that check: it asks
// the owner. One Flash task per site, "Help Flash past a robot check on Google": its button opens that page in debug
// Chrome, in front of everything, for the owner to solve the check there; "I've solved it" (or saying so) looks again,
// and once the page opens normally Flash carries on with the job that was stopped. Paid sources (DataForSEO, treg) come
// later; this is only the free path.
import { q } from '../../../src/db.ts';
import * as store from '../../../src/store.ts';
import { startNow } from '../../../src/heartbeat.ts';
import * as dbg from './debug-chrome.ts';

export type RobotSite = 'google' | 'chatgpt';
export const ROBOT_SITES: Record<RobotSite, { name: string; url: string; does: string; essential: boolean }> = {
  google: { name: 'Google', url: 'https://www.google.com/search?q=what+is+seo&hl=en', does: 'read Google’s results and AI answers for free', essential: true },
  // Needed like Google since 1.17.0 (owner's call 2026-12-12): the AI answers check waits for it, so it isn't discarded.
  chatgpt: { name: 'ChatGPT', url: 'https://chatgpt.com/', does: 'ask ChatGPT your buyers’ questions for free', essential: true },
};
/** The jobs that carry on by themselves once the check is solved, where they stopped (1.17.0: every step that reads
 *  Google or ChatGPT, owner's call 2026-12-12; `input.carry`, lib/carry.ts). The full keyword research of an older
 *  site picks it up on its next run. */
const RESUME: Record<string, string> = {
  rank_watch: 'watching your rankings', serp_read: 'reading Google and “People also ask”',
  ai_check: 'the AI answers check (only the questions it didn’t get to)', trust_review: 'the trust review',
};
const LATER: Record<string, string> = { research: 'the next keyword research' };

/** What a step says while a robot check waits for the owner (1.17.0). Matches isRobot, so callers treat it as one. */
export const waitMessage = (site: RobotSite) =>
  `Waiting for you to solve the robot check on ${ROBOT_SITES[site].name} (“Help Flash past a robot check on ${ROBOT_SITES[site].name}” in Ready for you). Flash carries on where it stopped once you have.`;
export const WAIT_RE = /^Waiting for you to solve the robot check/;
/** Is a robot check on `site` waiting for the owner? Any business: it's the same Debug Chrome. While one is, Flash
 *  doesn't read that site at all (lib/data.ts → free), so it never asks it again before the owner has solved it. */
export async function waitingOn(site: RobotSite): Promise<boolean> {
  return (await q(`SELECT 1 FROM tasks WHERE id LIKE $1 AND status <> 'done' LIMIT 1`, [`t-seo-robot-%-${site}`])).length > 0;
}

export const robotTaskId = (bid: number, site: RobotSite) => `t-seo-robot-${bid}-${site}`;
/** Is this a robot check (not a rate limit or a login wall, which the owner can't solve by clicking)? */
export const isRobot = (why: string) => /bot check|captcha|unusual traffic|verify you are human|are you a robot|just a moment/i.test(String(why ?? ''));

/** A job met a robot check on `site`: open (or keep open) the task that asks the owner to solve it, and remember the
 *  job so it carries on after. `run`: the job's run id (its step and input are read from it). */
export async function raiseRobot(bid: number, site: RobotSite, run?: number | null) {
  const s = ROBOT_SITES[site];
  const id = robotTaskId(bid, site);
  const [have] = await q(`SELECT status, payload FROM tasks WHERE business_id = $1 AND id = $2`, [bid, id]);
  const [r] = run ? await q(`SELECT step, input FROM runs WHERE id = $1`, [run]) : [];
  const resume: { step: string; input: unknown }[] = [...((have?.status !== 'done' && have?.payload?.resume) || [])];
  // Where to carry on from (1.17.0): the chain the stopped run belongs to (lib/carry.ts).
  if (r?.step && RESUME[r.step] && !resume.some((x) => x.step === r.step)) {
    const { now: _now, ...input } = (r.input ?? {}) as Record<string, unknown>;
    resume.push({ step: r.step, input: { ...input, carry: Number(input.carry) || run } });
  }
  const after: string[] = [...new Set([...((have?.status !== 'done' && have?.payload?.after) || []), ...(r?.step && LATER[r.step] ? [r.step] : [])])];
  await store.putTask(bid, {
    id, kind: 'do', title: `Help Flash past a robot check on ${s.name}`, flow: 'seo_robot', tool: 'seo', site, mins: 1,
    sub: `${s.name} showed “are you a robot?” in debug Chrome, the separate signed-out browser Flash uses to ${s.does}. It happens with a new browser. Flash never gets around it: solve it once yourself and Flash carries on.`,
    unblocks: `Flash can ${s.does}`, resume, url: dbg.blockedUrl(site) ?? have?.payload?.url, after /* not `later`: that's a task moved to another day */, essential: s.essential,
  });
  if (!have || have.status === 'done') await store.setTask(bid, id, 'open');
}

/** The page the robot task opens and looks at again: the one the job was refused on (this session's, else the one saved
 *  on the task), and only without either the site's fixed page (2026-12-12: Google let "what is seo" through while it
 *  still refused the job's own searches, so the owner saw no check, the task closed, and the job was refused again). */
export const robotPage = (site: RobotSite, saved?: string | null) => dbg.blockedUrl(site) ?? (saved || ROBOT_SITES[site].url);

const shown = new Map<RobotSite, string>(); // the tab "Open the window" opened last, per site (1.8.0)

/** "Open the window": the site's page in debug Chrome, in front, left open for the owner to solve the check. Pressed
 *  again, it replaces the tab it opened last time instead of adding another (only its own tab: never a job's). */
export async function openRobot(bid: number, site: RobotSite) {
  const s = ROBOT_SITES[site];
  if (!s) throw new Error('Unknown site.');
  if (!(await dbg.alive())) await dbg.launch();
  const [t] = await q(`SELECT payload->>'url' AS url FROM tasks WHERE business_id = $1 AND id = $2`, [bid, robotTaskId(bid, site)]);
  const tab = await dbg.openTab(robotPage(site, t?.url), { front: true });
  tab.client.close(); // the tab stays open for the owner; only our connection to it closes
  const before = shown.get(site);
  shown.set(site, tab.id);
  if (before && before !== tab.id) await dbg.closeTab(before);
  return { ok: true };
}

/** Look at the site again in debug Chrome: does it open normally now? `saved`: the page saved on the task. */
export async function lookAgain(site: RobotSite, saved?: string | null): Promise<{ ok: boolean; why: string }> {
  if (!(await dbg.alive())) return { ok: false, why: 'debug Chrome isn’t running' };
  try {
    const p = await dbg.readPage(robotPage(site, saved));
    const why = dbg.blocked(p);
    return why ? { ok: false, why: `it still shows ${why}` } : { ok: true, why: '' };
  } catch (e: any) { return { ok: false, why: String(e.message).slice(0, 200) }; }
}

/** The check is solved: start the stopped jobs again, and say what happens next. */
export async function carryOn(bid: number, t: any): Promise<string> {
  const done: string[] = [];
  const resume = [...((Array.isArray(t.resume) ? t.resume : []) as { step: string; input: any }[])];
  // A task raised before 1.17.0 kept the AI answers check (and the trust review) for "its next run": they carry on
  // now too, from their last run.
  for (const st of (Array.isArray(t.after) ? t.after : []) as string[]) {
    if (!RESUME[st] || resume.some((x) => x.step === st)) continue;
    const [r] = await q(`SELECT id, input FROM runs WHERE business_id = $1 AND tool = 'seo' AND step = $2 ORDER BY id DESC LIMIT 1`, [bid, st]);
    if (!r) continue;
    const { now: _now, ...input } = (r.input ?? {}) as Record<string, unknown>;
    resume.push({ step: st, input: { ...input, carry: Number(input.carry) || Number(r.id) } });
  }
  for (const r of resume) {
    if (!RESUME[r.step]) continue;
    const [busy] = await q(`SELECT 1 FROM runs WHERE business_id = $1 AND tool = 'seo' AND step = $2 AND status IN ('queued', 'running') LIMIT 1`, [bid, r.step]);
    if (!busy) await startNow(bid, 'seo', r.step, r.input ?? {}, 'You solved the robot check: carrying on');
    done.push(RESUME[r.step]);
  }
  const later = ((Array.isArray(t.after) ? t.after : []) as string[]).map((x) => LATER[x]).filter(Boolean);
  return [done.length ? `I’m carrying on with ${done.join(' and ')} now.` : '', later.length ? `${later.join(' and ').replace(/^./, (c) => c.toUpperCase())} uses it.` : ''].filter(Boolean).join(' ');
}
