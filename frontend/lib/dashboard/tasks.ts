/* eslint-disable @typescript-eslint/no-explicit-any */
import { setOwnerBrowser } from '../browser.ts';
import { icon } from '../icons.ts';
import * as api from '../api.ts';
import { MODULES, type Helpers, type Flow, type FlowCtx } from '../modules/index.ts';
import { ACT } from './actions.ts';
import { connectOpen, connectStep, connsFrom } from './connect.ts';
import { ask, push } from './flash.ts';
import { profOpen, profStep } from './profile.ts';
import { rivalsOpen, rivalsStep } from './rivals.ts';
import { go } from './routing.ts';
import { runCard } from './runs.ts';
import { loadDoc, md } from './social.ts';
import { chat, conn, mergeServerMsgs, newChat, openChat, openTasks, render, S, takeLive, taskTool, toApprove, toast, tool, toolMeta, toolOn } from './store.ts';
import type { Msg } from './store.ts';
import { clock, esc } from './util.ts';
import { checkNow, proposeIn } from './ready-chat.ts';
// ---------------------------------------------------------------- tasks done together in a Flash chat
export function startTask(id: string) {
  const t = S.tasks.find((x: any) => x.id === id);
  if (!t) return;
  const tid = taskTool(t);
  if (t.status !== 'done' && !toolOn(tid)) {
    toast(`${toolMeta(tid).name} is off. Turn it on to work on this task.`, 'pause');
    location.replace(`#/tool/${tid}`);
    return;
  }
  if (t.chat && S.chats.some((c: any) => c.id === t.chat)) { openChat(t.chat); location.replace(`#/flash/${t.chat}`); return; }
  // A task its module raised again after it was closed (app 1.15.1) starts a new chat, saying it came back; the chat of
  // the time before stays in the list as it was.
  const msgs: Msg[] = [{ from: 'flash', time: clock(), card: { type: 'task', id, ...(t.round ? { round: t.round } : {}) } }];
  if (t.round) msgs.push({ from: 'flash', text: cameBack(t) });
  const c = newChat(t.title, msgs);
  t.chat = c.id; if (t.status === 'open') t.status = 'doing';
  location.replace(`#/flash/${c.id}`);
  taskOpen(t);
}
/** "This came back today at 10:21. It was closed on 11 Dec at 17:55; that chat is still in your chats." */
export function cameBack(t: any) {
  const at = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    return d.toDateString() === new Date().toDateString() ? `today at ${time}` : `on ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} at ${time}`;
  };
  const back = t.back_at ? at(t.back_at) : '', closed = t.closed_at ? at(t.closed_at) : '';
  return `This came back${back ? ` ${back}` : ''}: it happened again after it was sorted.${closed ? ` The last time was closed ${closed}; that chat is still in your chats.` : ''}`;
}
export function taskOpen(t: any) {
  if (t.flow === 'profile') { profOpen(); return; }
  if (t.flow === 'competitors') { rivalsOpen(t); return; }
  if (t.flow === 'connect') { connectOpen(t); return; }
  if (t.flow === 'retry_step') { retryOpen(t); return; }
  if (t.flow === 'chrome') { chromeOpen(t); return; }
  const f = flowOf(t);
  if (f) { f.flow.open(t, f.ctx); return; }
  push({ from: 'flash', time: clock(), text: `**${esc(t.title)}**${t.sub ? `\n\n${esc(t.sub)}` : ''}\n\nTell me when it’s done, ask me about it, or tell me to do it another day.`, chips: ['It’s done'] });
}
export function doneTask(t: any, note: string, text: string, card?: any) {
  t.status = 'done'; t.note = note; t.at = clock();
  push({ from: 'did', text: `Done · ${t.title}` });
  for (const m of finishedMsgs(text, card, t.id)) push(m);
}
/** The task to do next, after one closes (app 1.16.2): one that unblocks other work first, then the oldest. */
export function nextTask(skip?: string) {
  // Onboarding order (app 1.17.0): right after the profile comes Find your competitors, even while its web search is
  // still running (that makes it "with Flash", so openTasks leaves it out); finishing it starts the first posts.
  const rivals = S.tasks.find((x: any) => x.flow === 'competitors' && x.id !== skip && x.status !== 'done' && !(x.later && new Date(x.later).getTime() > Date.now()));
  if (rivals) return rivals;
  const open = openTasks().filter((x: any) => x.id !== skip);
  return open.find((x: any) => x.unblocks) ?? open[0] ?? null;
}
/** A task is done: Flash says so, then where to go next (app 1.16.2): the next task as a card the owner can start right
 *  here, with Ready for you one click away; with nothing left to do, the approvals waiting, or the module's page,
 *  where the work it just set up has started. */
export function finishedMsgs(text: string, card?: any, skip?: string): Msg[] {
  const next = nextTask(skip);
  const done = S.tasks.find((x: any) => x.id === skip);
  const nextCard = next
    ? { type: 'next', id: next.id, more: openTasks().filter((x: any) => x.id !== skip).length - 1 + toApprove() }
    : { type: 'next', id: '', ready: toApprove(), tool: done ? taskTool(done) : '' };
  const chips = next ? ['Next task', 'Back to Ready for you'] : [];
  return card
    ? [{ from: 'flash', time: clock(), text, card }, { from: 'flash', time: clock(), text: next ? 'Next up:' : 'What now:', card: nextCard, chips }]
    : [{ from: 'flash', time: clock(), text, card: nextCard, chips }];
}
/** Where a module's work shows once its setup is done: SEO's Game plan, else the module's first page. */
const workPage = (id: string) => (id === 'seo' ? '#/tool/seo/plan' : tool(id) ? `#/tool/${id}` : '#/home');
/** The next-task card: its title, why it matters, Start and Ready for you. A task that got done meanwhile says so.
 *  With no task left: the approvals waiting in Ready for you, or "the work has started" and the module's page. */
export function nextCardHTML(c: any): string {
  const readyBtn = (n: number, primary = false) => `<a class="btn sm${primary ? ' primary' : ''}" href="#/ready">${icon('arrow', 13)} Go to Ready for you${n > 0 ? ` (${n} waiting)` : ''}</a>`;
  if (!c.id) {
    if (c.ready > 0) return `<div class="fc next-c"><span class="next-k">What now</span><b>Nothing else to do with Flash right now</b>
      <p>${c.ready === 1 ? 'One thing waits' : `${c.ready} things wait`} for your OK in Ready for you.</p><div class="next-a">${readyBtn(c.ready, true)}</div></div>`;
    const m = c.tool && tool(c.tool) ? toolMeta(c.tool) : null;
    return `<div class="fc next-c"><span class="next-k">All set</span><b>${m ? `${esc(m.name)} is set up. Flash has started the work.` : 'You’re all caught up. Flash carries on with the work.'}</b>
      <p>${m ? 'You can watch each step there. Flash brings anything that needs you to Ready for you.' : 'Anything that needs you will show up in Ready for you.'}</p>
      <div class="next-a"><a class="btn sm primary" href="${workPage(c.tool)}">${icon('arrow', 13)} ${m ? `Open ${esc(m.name)}` : 'Go to Home'}</a></div></div>`;
  }
  const t = S.tasks.find((x: any) => x.id === c.id);
  if (!t) return '';
  if (t.status === 'done') return `<div class="fc do-c done">${icon('check', 13)}<span>Done · ${esc(t.title)}</span></div>`;
  const why = t.unblocks || t.sub || '';
  return `<div class="fc next-c"><span class="next-k">Next task</span><b>${esc(t.title)}</b>${why ? `<p>${esc(why)}</p>` : ''}
    <div class="next-a"><a class="btn sm primary" href="#/task/${esc(t.id)}">${icon('arrow', 13)} Start</a>${readyBtn(c.more)}</div></div>`;
}
export function taskStep(t: any, raw: string) {
  const x = raw.toLowerCase();
  if (t.flow === 'profile') { profStep(t, raw); return; }
  if (t.flow === 'competitors') { rivalsStep(t, raw); return; }
  if (t.flow === 'connect') { connectStep(t, raw); return; }
  if (t.flow === 'retry_step') { retryStep(t, raw); return; }
  if (t.flow === 'chrome') { chromeStep(t, raw); return; }
  const f = flowOf(t);
  if (f) { if (!f.flow.say?.(t, raw, f.ctx)) void ask(chat()); return; }
  // A task of the core's own: "it's done" is proposed like everything else, and closes once the owner says yes.
  if (/^it.s done|^done/.test(x)) { const c = S.chats.find((y: any) => y.id === t.chat); if (c) void proposeIn(c, [{ do: 'done' }], 'Mark this task done'); return; }
  void ask(chat());
}

// "<step> keeps failing" (src/first-run.ts): a first-time step failed on 3 days, so the loop stopped trying and asks.
function retryOpen(t: any) {
  push({ from: 'flash', time: clock(), text: `**${esc(t.title)}**\n\n${esc(t.sub ?? '')}\n\nFix what it points at (or ask me about it), then press Try again or tell me it’s sorted. I try it again, and this task closes only once it works.`, chips: ['Try again now', 'Not now'] });
}
function retryStep(t: any, raw: string) {
  const x = raw.toLowerCase();
  // The button: the task's check at once (app 1.6.0). It stays open until the step works (it used to close on start).
  if (raw.trim() === 'Try again now') { void checkNow(t); return; }
  if (/^not now/.test(x)) { push({ from: 'flash', time: clock(), text: 'OK. It waits here until you try again.' }); return; }
  void ask(chat());
}

// The Chrome tasks (app 1.12.0, src/chrome-tasks.ts): "Connect Chrome…" and "Chrome stopped working for Flash". The
// chat shows the Chrome checklist (the `chrome` card: what's fine, the first thing to fix, a button where FlashForward
// can do it), and Check Chrome runs the task's check: a job, and the task closes only if Chrome really works.
function chromeOpen(t: any) {
  const broken = t.id.startsWith('t-chrome-broken-');
  push({ from: 'flash', time: clock(), text: `**${esc(t.title)}**\n\n${esc(t.sub ?? '')}\n\n${broken
    ? 'Here’s what I can see on this Mac. Fix the first thing marked, then press **Check Chrome**: I open a test page in Chrome, type and click. If it works, this task closes and the jobs that need Chrome carry on.'
    : 'Here’s what Flash needs, one step at a time. Do the first one that isn’t ticked, then press **Check Chrome**: I open a test page in Chrome, type and click. If it works, this task closes.'}`,
  card: { type: 'chrome', id: t.id }, chips: ['Check Chrome', 'Not now'] });
}
function chromeStep(t: any, raw: string) {
  if (raw.trim() === 'Check Chrome') { void checkNow(t); return; }
  if (/^not now/i.test(raw.trim())) { push({ from: 'flash', time: clock(), text: 'OK. It waits here. You can also press Check Chrome in Settings → Agent and Chrome.' }); return; }
  void ask(chat());
}

// ---------------------------------------------------------------- watching Flash's work on the server
// Reading your website and finding competitors run on the server (heartbeat runs). The dashboard watches a
// run with one small request a second while it works; after a reload it simply starts watching again.
export const LIVE = ['queued', 'running'];
export const watchers = new Map<number, ((r: any) => void)[]>();
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const runLive = (id: number) => LIVE.includes(S.runs[id]?.status);
export function watchRun(id: number, then?: (r: any) => void) {
  if (!id) return;
  const list = watchers.get(id);
  if (list) { if (then) list.push(then); return; }
  watchers.set(id, then ? [then] : []);
  const bid = api.businessId();
  void (async () => {
    for (let fails = 0; fails < 30;) {
      if (bid !== api.businessId()) break;
      try {
        const r = await api.run(id);
        fails = 0;
        if (bid !== api.businessId()) break;
        S.runs[id] = r;
        if (!LIVE.includes(r.status)) {
          const fns = watchers.get(id) ?? [];
          watchers.delete(id);
          for (const fn of fns) fn(r);
          render();
          return;
        }
        soon();
      } catch { fails++; }
      await sleep(1000);
    }
    watchers.delete(id);
  })();
}

// Re-render at most once a frame while a run streams in; follow the chat if you're at the bottom.
export let soonPending = false;
export function soon() {
  if (soonPending) return;
  soonPending = true;
  requestAnimationFrame(() => {
    soonPending = false;
    const el = document.querySelector('.msgs');
    if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 160) S.fl.stick = true;
    render();
  });
}

/** Add messages to a task's chat, even when you're looking at another page. */
export function tpush(t: any, ...msgs: Msg[]) {
  const c = S.chats.find((x: any) => x.id === t?.chat);
  if (!c) return;
  c.msgs.push(...msgs);
  c.updated_at = new Date().toISOString();
  if (c.msgs === S.fl.msgs) S.fl.stick = true;
}

/** Reload what the server changed (Your business, new Flash tasks, competitors), keeping the rest as it is. */
export async function refresh() {
  try {
    const st = await api.loadState();
    if (st.business.id !== S.business?.id) return;
    S.business = st.business; S.biz = st.biz; S.rivals = st.rivals; S.activity = st.activity; S.agentLimit = st.agentLimit ?? null; S.dailyCap = st.dailyCap ?? null;
    S.ready = st.ready; S.laterItems = st.laterItems ?? []; takeLive(st); S.approved = st.approved; S.discarded = st.discarded;
    S.ideas = st.ideas ?? []; S.docs = st.docs ?? []; S.rivalPosts = st.rivalPosts ?? []; S.followups = st.followups ?? []; S.connDefs = st.connDefs ?? S.connDefs; S.mods = st.mods ?? {}; S.version = st.version ?? ''; setOwnerBrowser(st.browser); S.modules = st.modules ?? []; S.agent = st.agent ?? S.agent;
    S.conns = connsFrom(st);
    mergeTasks(st.tasks);
    mergeServerMsgs(st.chats); // what Flash wrote into chats by itself (a report, a check's result)
    api.rebase(S);
  } catch { /* the next poll catches up */ }
}

/**
 * Take the server's tasks: new ones are added, ones the server finished (a connector got connected) are done here too,
 * and ones the server no longer has are dropped (every task comes from the server; a tab left open across a database
 * change kept tasks whose saves then failed with 404).
 */
export function mergeTasks(list: any[]) {
  const ids = new Set(list.map((t) => t.id));
  S.tasks = S.tasks.filter((x: any) => ids.has(x.id));
  for (const t of list) {
    const mine = S.tasks.find((x: any) => x.id === t.id);
    if (!mine) { S.tasks.push({ chat: '', at: '', ...t }); continue; }
    // Raised again after it was closed (app 1.15.1): a new time of the task, with its own chat once it's started.
    if (Number(t.round ?? 0) !== Number(mine.round ?? 0)) { Object.keys(mine).forEach((k) => delete mine[k]); Object.assign(mine, { chat: '', at: '', ...t }); continue; }
    const wasDiscarded = !!mine.discarded_at;
    mine.later = t.later; // Later (app 1.2.0) is the server's
    // With Flash (app 1.5.0) and checks (1.6.0) are the server's too: what Flash is working on, and what it found.
    mine.with_flash = t.with_flash; mine.flash_note = t.flash_note; mine.checking = t.checking;
    if (t.status === 'done' && mine.status !== 'done') { mine.status = 'done'; mine.note = t.note; mine.discarded_at = t.discarded_at; }
    else if (t.status !== 'done' && mine.status === 'done' && t.flow === 'seo_setup') mine.status = t.status; // something was disconnected: the task is open again
    // A task you discarded that its module raised again (the server cleared discarded_at): open here too.
    else if (t.status !== 'done' && mine.status === 'done' && wasDiscarded && !t.discarded_at) { mine.status = t.status; mine.note = t.note; mine.discarded_at = undefined; }
    else if (t.status === 'done') mine.discarded_at = t.discarded_at;
  }
}

/** Where a Flash task is (phase, questions…) is saved on the task, so a reload continues from there. */
export const saveTask = (t: any, patch: Record<string, unknown>) => { Object.assign(t, patch); api.patchTask(t.id, patch); };

// ---------------------------------------------------------------- modules' own Flash tasks and chat cards
/** What a module's view, task chats and cards can use. */
export function helpers(): Helpers {
  return {
    esc, icon, runCard, toast, render, refresh, watchRun, go, saveTask, md, conn,
    runStep: api.runStep, call: api.toolCall,
    act: (name, arg = '') => ACT[name]?.(arg, document.body),
    doc: (id) => { if (!S.docCache[id]) void loadDoc(id); return S.docCache[id]; },
    askFlash: (title, text) => { newChat(title, [{ from: 'flash', time: clock(), text }]); S.dock = true; render(); (document.getElementById('dock-in') as HTMLInputElement | null)?.focus(); },
    tell: (t, text, card, chips) => { tpush(t, { from: 'flash', time: clock(), text, card, chips }); render(); },
    did: (t, text) => { tpush(t, { from: 'did', text }); render(); },
    propose: (t, steps, sayIt) => { const c = S.chats.find((x: any) => x.id === t?.chat); if (c) void proposeIn(c, steps, sayIt); },
    check: (t) => { void checkNow(t); },
    problem: (message, place) => !String(message ?? '').trim() ? '' : `<div class="problem-help">${api.businessId() ? `<button class="btn sm" data-act="askError" data-arg="${esc(JSON.stringify({ place, message: String(message).slice(0, 1200) }))}">${icon('sparkle', 12)} Ask Flash about this</button>` : ''}<button class="btn sm ghost" data-act="copyReport">Copy a report for support</button></div>`,
    finish: (t, note, text) => {
      if (t.chat && t.chat === S.chatId) doneTask(t, note, text);
      else { t.status = 'done'; t.note = note; tpush(t, { from: 'did', text: `Done · ${t.title}` }, ...finishedMsgs(text, undefined, t.id)); }
      render();
    },
  };
}
/** The module that runs this task's chat, if one does (by the task's flow). */
export function flowOf(t: any): { flow: Flow; ctx: FlowCtx } | null {
  for (const [id, m] of Object.entries(MODULES)) {
    const flow = m.flows?.[t?.flow];
    if (flow) return { flow, ctx: { S, data: S.mods[id], h: helpers() } };
  }
  return null;
}
