// Core: work that belongs to no single tool. A daily check that the agent CLI is installed and logged in enough to
// answer (and again within the hour when a step fails like a lost login); if it isn't, a Flash task in every business.
import { randomBytes } from 'node:crypto';
import { AGENTS, defaultAgent, savedAgent, versionOf, type AgentId } from '../agents.ts';
import { think } from '../brain.ts';
import { q } from '../db.ts';
import * as store from '../store.ts';
import type { Tool, Planned } from './types.ts';
import { APP_VERSION } from '../version.ts';
import { runFollowUp } from '../followup.ts';

const today = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD in local time
/** Errors that look like the agent CLI lost its login (Claude Code, Codex, Antigravity). */
const LOGIN_ERRORS = '(please run /login|not logged in|log ?in again|sign ?in again|invalid api key|oauth token|token (has )?expired|unauthori[sz]ed|\\m401\\M|authentication)';

/** One Flash task per business while the agent can't answer (`why`), closed once it answers again (`why` null). */
async function signInTasks(id: AgentId, why: string | null) {
  const a = AGENTS[id];
  for (const b of await q(`SELECT id FROM businesses`)) {
    const tid = `t-agent-signin-${b.id}`;
    const [have] = await q(`SELECT status FROM tasks WHERE business_id = $1 AND id = $2`, [b.id, tid]);
    if (why) {
      if (have && have.status !== 'done') continue;
      await store.putTask(b.id, { id: tid, kind: 'fix', title: `Sign in to ${a.name} again`, flow: 'retry_step', tool: 'core', step: 'check', input: {}, mins: 2, sub: why, unblocks: 'Everything Flash thinks through: drafts, research, reports, chats' });
      if (have) await store.setTask(b.id, tid, 'open');
    } else if (have && have.status !== 'done') {
      await store.setTask(b.id, tid, 'done', `${a.name} answers again`);
      // Checked by itself (app 1.6.0): say so in the task's chat, if the owner opened it.
      const chat = await store.taskChat(b.id, tid);
      if (chat) await store.appendChatMsg(b.id, chat, { srv: `signin-${tid}-${Date.now()}`, from: 'flash', time: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }),
        text: `**You’re signed in again.** I checked ${a.name} by myself and it answers, so I’ve closed this task. Everything that was waiting on it carries on.` });
    }
  }
}

export const core: Tool = {
  id: 'core',
  name: 'FlashForward',
  version: APP_VERSION, // part of the app: it moves with the app's version
  steps: {
    // A comment the owner left on Flash's work, worked as a task (src/followup.ts). Started by the owner's comment.
    follow_up: {
      label: 'Looking into what you said',
      thinks: true,
      timeoutMs: 20 * 60_000,
      run: (ctx) => runFollowUp(ctx),
    },
    // Installed and logged in (app 1.2.1): the agent gets a tiny prompt it must answer exactly. If it can't (a login
    // that expired, a CLI that's gone), every business gets a Flash task to sign in again at once, instead of every
    // thinking step failing quietly; the task closes itself on the next check that works.
    check: {
      label: 'Checking the agent CLI',
      anytime: true,
      manual: true,
      timeoutMs: 2 * 60_000,
      async run(ctx) {
        const id = (await savedAgent())?.id ?? defaultAgent();
        const a = AGENTS[id];
        const v = await versionOf(id);
        if (!v) { await signInTasks(id, `${a.name} isn’t installed or doesn’t start. Install it again (${a.install}), then open Settings → Agent and Chrome to reconnect it.`); throw new Error(`${a.name} isn’t installed or doesn’t start. Open Settings → Agent and Chrome to reconnect it.`); }
        const probe = `FLASH-${randomBytes(4).toString('hex')}`;
        const r = await think({ prompt: `Reply with exactly this text and no other words: ${probe}`, signal: AbortSignal.any([ctx.signal, AbortSignal.timeout(90_000)]) }, id);
        if (ctx.signal.aborted) throw new Error('Stopped.');
        if (!r.ok || !r.text.includes(probe)) {
          const why = String(r.error || r.text || 'no answer').replace(/\s+/g, ' ').slice(0, 200);
          await signInTasks(id, `${a.name} is installed but didn’t answer, usually because its login expired. In a terminal run “${a.login}” and sign in (or type ! ${a.login} in Claude Code), then press Try again. Until then nothing that needs the agent can run. Last error: ${why}`);
          throw new Error(`${a.name} didn’t answer (${why}). Sign in with ${a.login} and try again.`);
        }
        await signInTasks(id, null);
        return { summary: `Agent CLI ready and signed in: ${a.name} ${v}`, output: { brain: id, version: v } };
      },
    },
    // The Chrome tasks' button (app 1.12.0, src/chrome-tasks.ts): the live Chrome check, run again even when Chrome is
    // marked connected (it may have stopped working since). Passing marks it connected and closes both Chrome tasks; a
    // failure says why and what to do. A job, so it survives a reload; the owner is waiting, so the quick lane.
    chrome_check: {
      label: 'Checking Chrome for Flash',
      anytime: true,
      manual: true,
      lane: 'quick',
      timeoutMs: 3 * 60_000,
      async run(ctx) {
        const { checkChromeNow } = await import('../agent-setup.ts');
        await checkChromeNow(ctx.signal, true);
        return { summary: 'Chrome works for Flash: it opened a page, typed and clicked.', output: { chrome: 'connected' } };
      },
    },
  },
  async plan({ businesses }) {
    // Tasks' checks that were a job and have ended (app 1.6.0): written on the task and in its chat even with no
    // dashboard open (the dashboard does it too, when it loads).
    const { settleChecks } = await import('../ready.ts');
    for (const b of businesses) await settleChecks(b.id).catch((e: any) => console.error(`[core] checks: ${e.message}`));
    // The Chrome tasks (app 1.12.0): "Connect Chrome…" open while Chrome isn't connected, closed once it is. Plain code.
    const { syncChromeTasks } = await import('../chrome-tasks.ts');
    await syncChromeTasks().catch((e: any) => console.error(`[core] chrome tasks: ${e.message}`));
    const id = (await savedAgent())?.id ?? ((await store.current()) ? defaultAgent() : null);
    if (!id) return [];
    const due: Planned[] = [{ step: 'check', why: 'Daily check', key: `core.check:${id}:${today()}` }];
    // "Sign in to … again" is open: check by itself whenever the plan runs (about every 15 minutes), so the task closes
    // soon after the owner signs in. A one-line answer the agent must repeat; not counted in the daily limit.
    const [signin] = await q(`SELECT 1 FROM tasks WHERE id LIKE 't-agent-signin-%' AND status <> 'done' LIMIT 1`);
    if (signin) due.push({ step: 'check', why: 'Checking whether you’ve signed in again', key: `core.check:${id}:signin:${new Date().toISOString().slice(0, 15)}`, maxAttempts: 1 });
    // A thinking step just failed like a lost login: check now, not tomorrow (at most once an hour).
    const [lost] = await q(`SELECT 1 FROM runs WHERE status = 'failed' AND ended_at > now() - interval '1 hour' AND step <> 'check' AND error ~* $1 LIMIT 1`, [LOGIN_ERRORS]);
    if (lost) due.push({ step: 'check', why: 'A step failed as if the agent CLI is signed out', key: `core.check:${id}:${new Date().toISOString().slice(0, 13)}`, maxAttempts: 1 });
    return due;
  },
};
