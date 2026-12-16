/* eslint-disable @typescript-eslint/no-explicit-any */
import * as D from '../data.ts';
import * as api from '../api.ts';
import { MODULES } from '../modules/index.ts';
import { current, pageOf, runAct, setLastPage, submitForm } from './actions.ts';
import { loadBusinesses, open } from './businesses.ts';
import { connsFrom } from './connect.ts';
import { WORK_FLOWS, attach, cardHTML, suggestions } from './flash.ts';
import { facts, profChat, profTask } from './profile.ts';
import { rivalTask } from './rivals.ts';
import { isDark, nowText, pageName, parse } from './routing.ts';
import { profPanel } from './runs.ts';
import { approveLabel, igPost, modCtx, postMissing, postOn, postTargets, willAutoPost } from './social.ts';
import { bizName, busyFollowUps, chat, conn, down, drawn, firstSel, fuNew, fuSel, gkey, groupHeads, groupOf, isSoon, laterTasks, listeners, mergeServerMsgs, needDone, needsYou, openTasks, readyItems, render, S, sameRound, selOk, setDown, state, takeLive, taskTool, toApprove, toast, tool, toolMeta, toolOn } from './store.ts';
import { dayName, subjectOf } from './ready-chat.ts';
import { helpers, mergeTasks, refresh, watchRun } from './tasks.ts';
import { rich } from './util.ts';
import '../modules/all.ts';
// ---------------------------------------------------------------- what React reads
// Every screen is drawn by React (frontend/). `shell` is what it reads; render() tells it to draw again.
export const shell = {
  S, D, down: () => down,
  /** A click handler that runs one of the dashboard's actions (or a module's) by name, as a data-act button did. */
  on: (name: string, arg: unknown = '') => (e: { currentTarget: EventTarget; preventDefault(): void }) => {
    const el = e.currentTarget as HTMLElement;
    if (el.tagName !== 'INPUT') e.preventDefault();
    runAct(name, arg == null ? '' : String(arg), el);
  },
  /** A submit handler that runs one of the dashboard's forms by name, as a data-form form did. */
  onForm: (name: string) => (e: { currentTarget: EventTarget; preventDefault(): void }) => {
    if (submitForm(e.currentTarget as HTMLFormElement, name)) e.preventDefault();
  }, toast: (msg: string, ic?: string) => toast(msg, ic), render: () => render(),
  version: () => drawn,
  subscribe: (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; },
  needsYou: () => needsYou(), toolState: (t: any) => state(t), tool: (id: string) => tool(id), isSoon: (id: string) => isSoon(id), taskTool: (t: any) => taskTool(t), toolMeta: (id?: string) => toolMeta(id), toolOn: (id?: string) => toolOn(id), readyItems: () => readyItems(), sameRound: (card: any, t: any) => sameRound(card, t),
  nowText: () => nowText(), bizName: () => bizName(), isDark: () => isDark(),
  watchRun: (id: number) => watchRun(id),
  /** Watch a run that ends in an approval; when it's done, reload so the approval shows. */
  follow: (id: number) => watchRun(id, () => void refresh()),
  /** Approvals being made right now, from every module that's on (Module.making). */
  making: () => Object.entries(MODULES).flatMap(([id, m]) => (m.making && toolOn(id) ? m.making({ S, data: S.mods[id], h: helpers() }).map((x) => ({ tool: id, ...x })) : [])),
  profTask: () => profTask(), rivalTask: () => rivalTask(),
  toApprove: () => toApprove(), openTasks: () => openTasks(), laterTasks: () => laterTasks(), busyFollowUps: () => busyFollowUps(), dayName: (d: string) => dayName(d), needDone: (n: any) => needDone(n), conn: (id: string) => conn(id),
  // Ready for you
  fuNew: () => fuNew(), fuSel: () => fuSel(), groupHeads: () => groupHeads(), groupOf: (r: any) => groupOf(r), gkey: (r: any) => gkey(r),
  current: () => current(), approveLabel: (r: any) => approveLabel(r), postOn: (r: any) => postOn(r), igPost: (r: any) => igPost(r), postMissing: (r: any) => postMissing(r),
  postTargets: (r: any) => postTargets(r), willAutoPost: (r: any) => willAutoPost(r),
  agentLabel: () => String(S.agent?.short || 'Claude'), agentReady: () => S.agent?.browser === 'connected',
  /** A module's own preview of an item (HTML), by kind (default: the item's), or null. */
  modPreview: (r: any, kind = r.kind): string | null => { const own = MODULES[r.tool]?.previews?.[kind]; return own ? own(r, { S, data: S.mods[r.tool], h: helpers() }) : null; },
  /** A module's page for a tab: its React screen (`ui`), or the HTML of its view; null when the tool has no module. */
  modPage: (t: any, tab: string) => { const m = MODULES[t.id]; return !m ? null : m.ui ? { ui: m.ui, ctx: modCtx(t, tab) } : { html: m.view(modCtx(t, tab)) }; },
  // Flash
  chat: () => chat(), profChat: () => profChat(), suggestions: () => suggestions(), pageName: () => pageName(),
  /** Flash's markdown-light text (bold, code, line breaks) as HTML, escaped. */
  rich: (s: string) => rich(s),
  /** A card the dashboard still draws as HTML (connect, profile questions, Allow / Deny, files, modules' cards). */
  cardHTML: (c: any) => cardHTML(c),
  /** Files dropped or pasted on the message box (app 1.16.2). */
  attach: (files: FileList | File[]) => attach(files),
  /** The profile beside a "Create your business profile" chat, as HTML, and how many facts it has. */
  profPanel: () => profPanel(), factsN: () => facts().length,
  /** The Flash task this chat works on in a folder (SEO's), if any: its chat has the "Flash can" bar. */
  workTask: () => S.tasks.find((x: any) => x.chat === S.chatId && WORK_FLOWS.has(x.flow)),
  /** What a module adds to its approval in Ready for you (Review), or null. */
  modReview: (r: any) => { const t = tool(r.tool); return t && MODULES[r.tool]?.review ? MODULES[r.tool].review!(r, modCtx(t, 'review')) : null; },
};

// ---------------------------------------------------------------- start
api.onError(toast);
try {
  const cur = await loadBusinesses();
  if (cur) await open(cur);
} catch (e: any) {
  // The page shows why instead of a blank screen (the welcome element is what React shows with no business open).
  setDown(e.message || 'No answer.');
  console.error(e);
}
let toldLimit = '';
let toldCap = '';
// Keep Ready for you and Activity current while the heartbeat works (one small request every 15 s).
setInterval(async () => {
  if (document.hidden || S.editing || !S.business || S.menu) return;
  try {
    const st = await api.loadState();
    if (st.business.id !== S.business.id) return;
    const sig = (x: any) => JSON.stringify([x.ready.map((r: any) => `${r.id}:${(r.targets ?? []).join(',')}`), x.approved.map((r: any) => `${r.id}${r.status}`), x.tasks.map((t: any) => `${t.id}${t.status === 'done'}${t.flash_note?.at ?? ''}${t.with_flash ?? ''}`), x.activity[0]?.id, x.activity[0]?.status,
      x.activity.filter((r: any) => r.status === 'queued').length, x.rivals.map((r: any) => `${r.id}${r.status}`), x.ideas.map((i: any) => `${i.id}${i.status}`), x.docs.length, x.live, x.mods, (x.followups ?? []).map((f: any) => `${f.id}${f.status}${f.seen}${f.title}${!!f.undone_at}`), x.busy ?? [], (x.withFlashItems ?? []).map((r: any) => r.id), (x.checking ?? []).map((c: any) => c.run), x.agentLimit?.until ?? '', x.agentLimit?.jobs ?? 0, x.dailyCap?.waiting ?? 0, x.dailyCap?.limit ?? 0, x.agent?.id ?? '', x.agent?.browser ?? '']);
    const live = (conns: any[]) => conns.filter((c: any) => c.status === 'on' || c.status === 'paused').map((c: any) => c.id).sort().join();
    if (sig({ ...st, live: live(st.conns) }) !== sig({ ...S, live: live(S.conns.filter((c: any) => c.on).map((c: any) => ({ id: c.id, status: 'on' }))) })) {
      S.activity = st.activity; S.agentLimit = st.agentLimit ?? null; S.dailyCap = st.dailyCap ?? null; S.ready = st.ready; S.laterItems = st.laterItems ?? []; takeLive(st); S.approved = st.approved; S.discarded = st.discarded; S.rivals = st.rivals;
      S.ideas = st.ideas ?? []; S.docs = st.docs ?? []; S.rivalPosts = st.rivalPosts ?? []; S.followups = st.followups ?? []; S.conns = connsFrom(st); S.mods = st.mods ?? {}; S.agent = st.agent ?? S.agent;
      mergeTasks(st.tasks);
      if (!selOk(S.sel)) S.sel = firstSel();
      render();
    }
    // The agent ran into its usage limit (app 1.16.2): say so once; the top bar's pill keeps showing it until it resets.
    const lim = S.agentLimit;
    if (lim && toldLimit !== lim.until) {
      toldLimit = lim.until;
      toast(`${lim.agent} hit its usage limit, so Flash’s work is waiting. It resets at ${new Date(lim.until).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} and Flash carries on then.`, 'alert');
    }
    // Today's cap on agent runs is used and work waits for it (app 1.16.2): say so once a day, with where to raise it.
    const cap = S.dailyCap;
    const capKey = cap ? `${S.business.id}:${new Date().toDateString()}` : '';
    if (cap && !lim && toldCap !== capKey) {
      toldCap = capKey;
      toast(`Today’s ${cap.limit} agent runs are used, so ${cap.waiting === 1 ? 'one job waits' : `${cap.waiting} jobs wait`} until tomorrow. <a href="#/activity">Raise the limit</a> to run ${cap.waiting === 1 ? 'it' : 'them'} now.`, 'alert');
    }
    // Flash reporting back into a chat (app 1.5.0): add its message where the owner left off.
    if (mergeServerMsgs(st.chats)) render(); // render() marks it read if that chat is on screen
  } catch { /* the server may be restarting */ }
}, 15000);

parse();
render();
setLastPage(pageOf());
