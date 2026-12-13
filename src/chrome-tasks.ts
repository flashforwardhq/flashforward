// The Chrome tasks (app 1.12.0, onboarding phase 4, owner's call 2026-12-10). Chrome is one setting for the whole Mac,
// so each business gets the same task, the way "Sign in to … again" works (src/tools/core.ts):
//   "Connect Chrome so Flash can work in it"   Chrome put off at the start ("Set up later"), or not checked yet for the
//                                              agent chosen now. Opens on its own, closes once a Chrome check passes.
//   "Chrome stopped working for Flash"         Chrome was connected, then a job's Chrome run failed in a way that's
//                                              Chrome's (the extension gone or signed out, Chrome closed, the link lost).
//                                              Says why and what to do; closes on a check that passes, or by itself the
//                                              next time a Chrome run works.
// Both have the Chrome checklist in their chat (frontend: the `chrome` card) and a Check Chrome button: a job
// (core.chrome_check), so it survives a reload and shows under With Flash meanwhile.
import { forBrowser } from './browser-app.ts';
import { savedAgent, type AgentId } from './agents.ts';
import { q } from './db.ts';
import * as store from './store.ts';
import { explainChrome, type ChromeOutcome, type ChromeWhy } from './chrome-doctor.ts';

export const connectId = (bid: number) => `t-chrome-connect-${bid}`;
export const brokenId = (bid: number) => `t-chrome-broken-${bid}`;

/** Chrome's own reasons. The agent's (usage limit, signed out) have the sign-in task; unknown ones aren't sure enough. */
const CHROME_CODES: ChromeWhy['code'][] = ['no_chrome', 'no_extension', 'extension_off', 'two_browsers', 'not_linked', 'not_connected', 'extension_signed_out', 'site_permission'];

const clock = () => new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const UNBLOCKS = 'Everything Flash does in Chrome: Search Console, Keyword Planner, reading pages that need you signed in';

/** Is this task open (not done)? Discarded tasks count as decided: they're never raised again by themselves. */
async function taskRow(bid: number, id: string) {
  const [r] = await q(`SELECT status, discarded_at, payload FROM tasks WHERE business_id = $1 AND id = $2`, [bid, id]);
  return r as { status: string; discarded_at: Date | null; payload: any } | undefined;
}

/** Close a task FlashForward checked by itself, and say so in its chat if the owner opened one. A task whose own check
 *  is running gets its words from that check instead (src/ready.ts settleChecks), so they aren't said twice. */
async function closeChecked(bid: number, id: string, text: string) {
  const have = await taskRow(bid, id);
  if (!have || have.status === 'done') return;
  await store.setTask(bid, id, 'done', 'Chrome works for Flash again');
  if (have.payload?.checking) return;
  const chat = await store.taskChat(bid, id);
  if (chat) await store.appendChatMsg(bid, chat, { srv: `chrome-${id}-${Date.now()}`, from: 'flash', time: clock(), text });
}

/**
 * Open or close "Connect Chrome…" in every business to match the saved setup. Called from the core's plan (every 15
 * minutes) and right after Chrome is put off or connected, so it shows (or goes) at once.
 */
export async function syncChromeTasks() {
  const agent = await savedAgent();
  if (!agent) return;
  const connected = agent.browser === 'connected';
  for (const b of await q(`SELECT id FROM businesses`)) {
    const id = connectId(b.id);
    const have = await taskRow(b.id, id);
    if (connected) {
      await closeChecked(b.id, id, '**Chrome works for Flash now.** The check passed, so I’ve closed this task.');
      continue;
    }
    if (have?.discarded_at) continue; // the owner decided: Settings → Agent and Chrome still has Check Chrome
    if (have && have.status !== 'done') continue;
    await store.putTask(b.id, {
      id, kind: 'do', title: forBrowser('Connect Chrome so Flash can work in it'), flow: 'chrome', tool: 'core', step: 'chrome_check', input: {}, mins: 3,
      sub: forBrowser(agent.browser === 'skipped'
        ? 'You chose “Set up later” for Chrome. Until it’s connected, Flash can’t do the work that happens in Chrome.'
        : 'Chrome hasn’t been checked for the agent and browser you use now. Until it is, Flash can’t do the work that happens in Chrome.'),
      unblocks: forBrowser(UNBLOCKS),
    });
    if (have) await store.setTask(b.id, id, 'open');
  }
}

/** A job's Chrome run broke for a reason that's Chrome's: "Chrome stopped working for Flash" in every business, with
 *  the reason. Already open: its reason is brought up to date. */
export async function chromeBroke(why: Pick<ChromeWhy, 'code' | 'say' | 'fix'>) {
  const agent = await savedAgent();
  if (agent?.browser !== 'connected') return; // not connected: "Connect Chrome…" is the task for that
  for (const b of await q(`SELECT id FROM businesses`)) {
    const id = brokenId(b.id);
    const have = await taskRow(b.id, id);
    if (have?.discarded_at && Date.now() - new Date(have.discarded_at).getTime() < 24 * 3600_000) continue; // discarded today: not again until tomorrow
    await store.putTask(b.id, {
      ...(have?.payload ?? {}),
      id, kind: 'fix', title: forBrowser('Chrome stopped working for Flash'), flow: 'chrome', tool: 'core', step: 'chrome_check', input: {}, mins: 3,
      sub: `${why.say} ${why.fix}`.trim(), code: why.code, unblocks: forBrowser(UNBLOCKS),
    });
    if (!have || have.status === 'done') await store.setTask(b.id, id, 'open');
  }
}

/** A Chrome run worked: "Chrome stopped working" closes in every business, with a word in its chat. */
export async function chromeWorks() {
  for (const b of await q(`SELECT id FROM businesses`)) {
    await closeChecked(b.id, brokenId(b.id), forBrowser('**Chrome works for Flash again.** A job just used it without a problem, so I’ve closed this task.'));
  }
}

/**
 * After every job's Chrome run (src/brain.ts): did Chrome break, or work? Only what's sure counts: Chrome's own state
 * (the connection Claude Code reported, the Chrome tools' errors, what's on this Mac), never the words a page or the
 * agent wrote (a page saying "you're signed out" of Google isn't Chrome breaking). A stopped run says nothing.
 * `local` stands in for this Mac in tests (explainChrome's).
 */
export async function afterChromeRun(agent: AgentId, r: ChromeOutcome & { ok?: boolean; launch?: boolean }, local?: Parameters<typeof explainChrome>[2]) {
  if (r.error === 'Stopped.') return;
  if (r.launch) return chromeBroke({ code: 'not_connected', say: String(r.error || 'FlashForward’s Chrome didn’t start.'), fix: 'Then press Check Chrome on this task.' });
  const errors = r.chrome?.errors ?? [];
  const status = r.chrome?.status;
  const reached = agent !== 'claude' || status === 'connected';
  if (r.ok && reached && !errors.length) return chromeWorks();
  // Failed, or worked with Chrome tool errors: only a reason that's Chrome's counts (a page's own error is 'unknown').
  const why = explainChrome({ error: r.ok ? '' : r.error, chrome: r.chrome }, agent, local);
  if (CHROME_CODES.includes(why.code)) await chromeBroke(why);
}
