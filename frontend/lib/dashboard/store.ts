/* eslint-disable @typescript-eslint/no-explicit-any */
import { icon } from '../icons.ts';
import * as D from '../data.ts';
import * as api from '../api.ts';
import { watchIg } from './connect.ts';
import { profRestore, profTask } from './profile.ts';
import { rivalsRestore } from './rivals.ts';
import { flowOf } from './tasks.ts';
import { restorePending } from './ready-chat.ts';
import { clock, clone, esc, rid } from './util.ts';
// ---------------------------------------------------------------- state
export type Msg = { mode?: 'ask' | 'auto' | 'all'; from: 'flash' | 'you' | 'did'; text?: string; time?: string; card?: any; chips?: string[]; item?: string; items?: string[]; sent?: boolean; ran?: string[]; problem?: number;
  /** The steps Flash ran for this reply and how long it took (app 1.16.2): the expandable "Ran N steps". */
  steps?: { id: string; label: string; status: string; detail?: string }[]; secs?: number };

export const S: any = {
  route: 'home', params: [] as string[],
  // Businesses: the open one, all of them, and the switcher's state.
  business: null as any, businesses: [] as any[], menu: false, adding: false, addBusy: false, addErr: '', removeArm: false,
  ready: [] as any[], approved: [] as any[], discarded: [] as any[], tasks: [] as any[], activity: [] as any[], agentLimit: null as null | { until: string; at: string; agent: string; said: string; jobs: number },
  dailyCap: null as null | { used: number; limit: number; level: string; waiting: number; from: string; steps: string[] },
  laterItems: [] as any[], // approvals moved to a later day: back in Ready for you by themselves then
  withFlashItems: [] as any[], // approvals Flash is looking into (app 1.5.0): back in Ready for you when it's done
  busy: [] as number[], // follow-ups Flash is working on right now
  checking: [] as any[], // tasks whose check is a job still going (app 1.6.0): { task, title, run, chat }
  tools: clone(D.TOOLS), biz: [] as any[], rivals: [] as any[],
  // Flash's work on the server that this tab is watching (by run id), and files being read right here.
  runs: {} as Record<number, any>, fileRuns: {} as Record<string, any>,
  conns: D.CONNECTIONS.map((c) => ({ ...c, on: false, paused: false })),
  sel: '', editing: false, slide: 0, fb: '' as '' | 'edit' | 'discard', shareOpen: '',
  agent: null as null | { id: string; name: string; short: string; browser: string },
  // Ready for you's right drawer (exact changes / the whole post), pages left out of a task, pages opened in it.
  drawer: false, leaveOut: {} as Record<string, boolean>, rdOpen: {} as Record<string, boolean>,
  level: 'normal', ask: 'always', paused: false, dailyLimit: 10, quiet: { on: true, from: '22:00', to: '07:00' }, tz: 'Asia/Kolkata',
  editFact: '' as string, mcat: 'All', rfilter: 'all',
  dock: false, seq: 10, chats: [] as any[], chatId: '', chatsOpen: false,
  prof: null as any,
  rereading: 0, // the run reading the website again from Your business
  // Social posts and connectors
  ideas: [] as any[], docs: [] as any[], rivalPosts: [] as any[], followups: [] as any[], fuReply: 0, fuOpen: 0, stopAsk: null as null | { run: number; x: number; top: number; bottom: number }, connDefs: [] as any[], mods: {} as Record<string, any>, version: '', modules: [] as any[],
  connPick: {} as Record<string, string>, connErr: {} as Record<string, string>, connBusy: '', docCache: {} as Record<number, any>, docLoading: 0,
  // The open chat. Ready for you has no mode of its own here (app 1.4.0): Flash proposes, the owner says yes.
  fl: { msgs: [] as Msg[], typing: false, draft: '', stick: true, doing: '',
    /** While Flash works on a reply (app 1.16.2): since when, its latest thinking, and the steps it ran. */
    live: null as null | { at: number; think: string; thought: boolean; steps: { id: string; label: string; status: string; detail?: string }[] },
    /** Messages typed while Flash works (app 1.16.2): sent one by one when it's done, each to its own chat. */
    queue: [] as { chat: string; text: string }[],
    /** Files attached in the composer, not sent yet. */
    att: [] as File[] },
  /** What was being typed in each chat (app 1.16.2), kept across chats and reloads. */
  drafts: (() => { try { return JSON.parse(globalThis.localStorage?.getItem('ff-drafts') ?? '{}'); } catch { return {}; } })() as Record<string, string>,
};

export const bizName = () => S.business?.name || 'your business';
export const chat = () => S.chats.find((c: any) => c.id === S.chatId) ?? S.chats[0];
export function openChat(id: string) {
  const c = S.chats.find((x: any) => x.id === id);
  if (!c) return;
  S.chatId = id; S.fl.msgs = c.msgs; S.fl.draft = S.drafts?.[id] ?? ''; S.fl.stick = true;
  // A Flash task's chat picks up where the task is (after a reload, or coming back from another page).
  const t = S.tasks.find((x: any) => x.chat === id);
  if (t?.flow === 'profile' && !S.prof) profRestore(t);
  if (t?.flow === 'competitors') rivalsRestore(t);
  if (t?.flow === 'connect' && t.run && t.status !== 'done') watchIg(t, t.run);
  const f = t && flowOf(t);
  if (f && t.status !== 'done') f.flow.restore?.(t, f.ctx);
  // An answer an older version noted but never saved: back as a proposal to say yes to.
  if (t?.pending && t.status !== 'done') void restorePending(t);
}
export function newChat(title = 'New chat', msgs?: Msg[]) {
  const c = { id: rid('c'), title, when: 'Now', msgs: msgs ?? [{ from: 'flash', time: clock(), text: `New chat. I know what’s in Your business for ${bizName()}. What should we do?` }] };
  S.chats.unshift(c);
  openChat(c.id);
  return c;
}
/** Every business starts with one chat: Flash saying hello. */
export function ensureChat() {
  if (S.chats.length) { if (!S.chats.some((c: any) => c.id === S.chatId)) openChat(S.chats[0].id); return; }
  const prof = profTask();
  newChat('Hello', [{ from: 'flash', time: clock(),
    text: prof && prof.status !== 'done'
      ? `Hi, I’m **Flash**. I run the marketing for **${esc(bizName())}** with you: social posts and SEO & AEO.\n\nFirst I need to learn about the business. Let’s create its profile:`
      : `Hi, I’m **Flash**. Ask me anything about **${esc(bizName())}** or the work.`,
    card: prof && prof.status !== 'done' ? { type: 'task', id: prof.id } : undefined }]);
}

const CORE_META: Record<string, { name: string; color: string; icon: string }> = {
  business: { name: 'Your business', color: 'gray', icon: 'book' },
  core: { name: 'FlashForward', color: 'gray', icon: 'sparkle' },
};
/** Which module/tool a task belongs to (older rows without `tool` fall back from their `flow`). */
export function taskTool(t: any): string {
  if (t?.tool) return String(t.tool);
  if (t?.flow === 'profile' || t?.flow === 'competitors') return 'business';
  if (String(t?.flow ?? '').startsWith('seo')) return 'seo';
  return 'core';
}
/** Display name, colour and icon for a task's or item's module/tool. */
export function toolMeta(id?: string) {
  const key = String(id || 'core');
  const t = tool(key);
  if (t) return { id: key, name: t.name as string, color: t.color as string, icon: t.icon as string };
  const c = CORE_META[key];
  if (c) return { id: key, ...c };
  return { id: key, name: key, color: 'gray', icon: 'clock' };
}
/** Whether a module/tool is switched on (non-toggleable core/business tasks are always on). */
export const toolOn = (id?: string) => { const t = id ? tool(id) : null; return t ? !!t.on : true; };

/** Is this chat about this time of the task (app 1.15.1)? A chat from before it was closed and raised again isn't. */
export const sameRound = (card: any, t: any) => Number(card?.round ?? 0) === Number(t?.round ?? 0);

/** Active approvals in Ready for you (items of turned-off modules stay hidden until turned back on). */
export const readyItems = () => S.ready.filter((r: any) => toolOn(r.tool));
/** Open tasks in Ready for you; one moved to later, with Flash, or belonging to an off module waits out of it. */
const withFlash = (t: any) => (!!t.with_flash && S.busy.includes(Number(t.with_flash))) || S.checking.some((c: any) => c.task === t.id);
/** What's with Flash right now, from the server's state: every place that loads the state takes it through here. */
export function takeLive(st: any) { S.withFlashItems = st.withFlashItems ?? []; S.busy = st.busy ?? []; S.checking = st.checking ?? []; }
export const openTasks = () => S.tasks.filter((t: any) => t.status !== 'done' && toolOn(taskTool(t)) && !(t.later && new Date(t.later).getTime() > Date.now()) && !withFlash(t));
/** What Flash is working on for the owner right now (With Flash in Ready for you): its follow-ups, newest first. */
export const busyFollowUps = () => S.followups.filter((f: any) => S.busy.includes(f.id));
/** Messages Flash wrote into chats by itself (reporting back, app 1.5.0) that this page hasn't got yet. */
export function mergeServerMsgs(chats: any[]) {
  let n = 0;
  for (const sc of chats ?? []) {
    const srv = (sc.msgs ?? []).filter((m: any) => m?.srv);
    if (!srv.length) continue;
    const c = S.chats.find((x: any) => x.id === sc.id);
    if (!c) { S.chats.unshift({ id: sc.id, title: sc.title, msgs: sc.msgs, updated_at: sc.updated_at }); n++; continue; }
    for (const m of srv) {
      const x = c.msgs.find((y: any) => y.srv === m.srv);
      if (!x) { c.msgs.push(m); n++; if (c.id === S.chatId) S.fl.stick = true; continue; }
      // Flash's offer answered on the update in Ready for you (app 1.7.0): the card in the chat follows.
      if (x.card?.type === 'proposal' && x.card.state === 'open' && m.card?.state && m.card.state !== 'open') { x.card.state = m.card.state; n++; }
    }
  }
  return n;
}
/** Reading Flash's report in the chat counts as reading it in Updates from Flash: only once the chat is on screen
 *  (the Flash page or the dock), never for a chat opened in the background when the dashboard loads. */
export function seenInChat(c: any) {
  for (const m of c?.msgs ?? []) {
    const f = m?.fu && S.followups.find((x: any) => x.id === m.fu);
    if (f && !f.seen) { f.seen = true; void api.followUp(f.id, 'seen').catch(() => {}); }
  }
}
export const laterTasks = () => S.tasks.filter((t: any) => t.status !== 'done' && toolOn(taskTool(t)) && t.later && new Date(t.later).getTime() > Date.now());
// One approval per task (decided 2026-11-30): the page fixes of one task share \`group\` and are reviewed together;
// publishing still goes page by page. An item without a group is its own.
export const gkey = (r: any) => String(r?.group || r?.id);
export const groupOf = (r: any): any[] => (r ? readyItems().filter((x: any) => gkey(x) === gkey(r)) : []);
export const groupHeads = (): any[] => { const seen = new Set<string>(); return readyItems().filter((x: any) => { const k = gkey(x); if (seen.has(k)) return false; seen.add(k); return true; }); };
// Updates from Flash (src/followup.ts): what Flash is doing with a comment you left, and what it did.
export const fuNew = () => S.followups.filter((f: any) => (f.status === 'done' || f.status === 'failed') && !f.seen && toolOn(f.tool));
/** To approve: approvals (one per task) plus Flash's updates (Got it / Reply / Undo work like Approve / Ask for edits / Discard). */
export const toApprove = () => groupHeads().length + fuNew().length;
export const fuSel = () => (String(S.sel).startsWith('fu-') ? fuNew().find((f: any) => `fu-${f.id}` === S.sel) ?? null : null);
export const selOk = (id: string) => readyItems().some((r: any) => r.id === id) || fuNew().some((f: any) => `fu-${f.id}` === id);
export const firstSel = () => (fuNew()[0] ? `fu-${fuNew()[0].id}` : readyItems()[0]?.id ?? '');
export const needsYou = () => toApprove() + openTasks().length;
export const tool = (id: string): any => S.tools.find((t: any) => t.id === id) ?? D.SOON.find((t) => t.id === id);
export const isSoon = (id: string) => D.SOON.some((t) => t.id === id);
export const conn = (id: string) => S.conns.find((c: any) => c.id === id);
export const needDone = (n: any) => (n.any ?? [n.conn]).some((id: string) => !!conn(id)?.on);
export function state(t: any): 'working' | 'step' | 'off' | 'building' {
  if (!t.on) return 'off';
  if (!t.built) return 'building';
  return t.needs.some((n: any) => !n.optional && !needDone(n)) ? 'step' : 'working';
}

// ---------------------------------------------------------------- toasts
export function toast(msg: string, ic = 'check') {
  let box = document.getElementById('toasts');
  if (!box) { box = document.createElement('div'); box.id = 'toasts'; box.className = 'toasts'; box.setAttribute('role', 'status'); document.body.appendChild(box); }
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `${icon(ic, 15)}<div>${msg}</div>`;
  box.appendChild(el);
  setTimeout(() => el.remove(), 4200);
}

// ---------------------------------------------------------------- render
// No business yet: one page to add the first.
/** Who's drawing: React's listeners (shell.subscribe), and how many times it has been told to draw. */
export const listeners = new Set<() => void>();
export let drawn = 0;
export let down = ''; // the server didn't answer at start: the page says so, and nothing else is drawn
export const setDown = (why: string) => { down = why; };
/** Something changed: React draws again (frontend/app), and the open business's settings are saved. */
export function render() {
  drawn++;
  for (const fn of listeners) fn();
  S.fl.stick = false;
  if (S.chatId && (S.route === 'flash' || S.dock) && !document.hidden) seenInChat(S.chats.find((c: any) => c.id === S.chatId));
  if (S.business && !down) api.sync(S);
}
