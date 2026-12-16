/* eslint-disable @typescript-eslint/no-explicit-any */
import { setOwnerBrowser } from '../browser.ts';
import * as D from '../data.ts';
import * as api from '../api.ts';
import { connsFrom } from './connect.ts';
import { askCtl } from './flash.ts';
import { profTask, runCtl } from './profile.ts';
import { parse } from './routing.ts';
import { bizName, ensureChat, firstSel, render, S, sameRound, takeLive, toast } from './store.ts';
import { clone, esc } from './util.ts';
// ---------------------------------------------------------------- businesses: load, switch, add, remove
/** Put one business's data from the server into the dashboard. */
export function apply(st: any) {
  S.business = st.business;
  S.ready = st.ready; S.laterItems = st.laterItems ?? []; takeLive(st); S.approved = st.approved; S.discarded = st.discarded;
  S.tasks = st.tasks.map((t: any) => ({ chat: '', at: '', ...t }));
  S.biz = st.biz;
  S.level = st.settings.level ?? 'normal'; S.ask = st.settings.ask ?? 'always'; S.paused = st.settings.paused === true;
  // The loop's settings, with the server's defaults (src/loop-settings.ts) where the business has none yet.
  const lim = Number(st.settings.dailyLimit);
  S.dailyLimit = st.settings.dailyLimit !== undefined && st.settings.dailyLimit !== null && Number.isFinite(lim) ? lim : 10;
  S.quiet = { on: st.settings.quiet?.on !== false, from: st.settings.quiet?.from || '22:00', to: st.settings.quiet?.to || '07:00' };
  S.tz = st.settings.tz || 'Asia/Kolkata';
  S.tools = clone(D.TOOLS);
  for (const t of S.tools) if (st.settings.tools && t.id in st.settings.tools) t.on = !!st.settings.tools[t.id];
  S.conns = connsFrom(st);
  S.ideas = st.ideas ?? []; S.docs = st.docs ?? []; S.rivalPosts = st.rivalPosts ?? []; S.followups = st.followups ?? []; S.connDefs = st.connDefs ?? []; S.mods = st.mods ?? {}; S.version = st.version ?? ''; setOwnerBrowser(st.browser); S.modules = st.modules ?? []; S.agent = st.agent ?? null; S.shareOpen = '';
  S.connPick = {}; S.connErr = {}; S.connBusy = ''; S.docCache = {};
  S.activity = st.activity; S.agentLimit = st.agentLimit ?? null; S.dailyCap = st.dailyCap ?? null;
  S.chats = st.chats.map((c: any) => ({ id: c.id, title: c.title, msgs: c.msgs, updated_at: c.updated_at }));
  S.chatId = ''; S.fl.msgs = []; S.fl.typing = false; S.fl.draft = '';
  S.rivals = st.rivals ?? []; S.runs = {}; S.fileRuns = {};
  S.prof = null; S.dock = false; S.editFact = ''; S.removeArm = false; S.rfilter = 'all';
  S.sel = firstSel();
  // A chat that was open on a task is found again by its task card.
  // Only a chat of this time of the task (app 1.15.1): one from before it was closed and raised again is history.
  for (const t of S.tasks) t.chat ||= S.chats.find((c: any) => c.msgs[0]?.card?.type === 'task' && c.msgs[0].card.id === t.id && sameRound(c.msgs[0].card, t))?.id ?? '';
  ensureChat();
}

export async function loadBusinesses() {
  const r = await api.businesses();
  S.businesses = r.businesses;
  return r.current as number | null;
}
export async function open(id: number) {
  askCtl?.abort(); runCtl?.abort();
  api.use(id);
  apply(await api.loadState());
  api.baseline(S);
}
export async function switchTo(id: number) {
  S.menu = false;
  if (id === S.business?.id) { render(); return; }
  try {
    await api.setCurrent(id);
    await open(id);
    await loadBusinesses();
    if (location.hash === '#/home') { parse(); render(); } else location.hash = '#/home';
    toast(`Switched to ${esc(bizName())}.`, 'refresh');
  } catch (e: any) { toast(`Couldn’t switch: ${esc(e.message)}`, 'alert'); }
}
export async function addBusiness(name: string, settings: Record<string, unknown> = {}) {
  if (!name) { S.addErr = 'Give the business a name.'; render(); return; }
  S.addBusy = true; S.addErr = ''; render();
  try {
    const { business } = await api.addBusiness(name, '', settings);
    await loadBusinesses();
    await open(business.id);
    S.menu = false; S.adding = false;
    const prof = profTask();
    location.hash = prof ? `#/task/${prof.id}` : '#/home';
    parse(); render();
  } catch (e: any) {
    S.addErr = e.message;
  } finally { S.addBusy = false; render(); }
}
export async function removeCurrent() {
  const name = bizName();
  try {
    const r = await api.removeBusiness();
    await loadBusinesses();
    if (r.current) { await open(r.current); location.hash = '#/home'; } else { S.business = null; api.use(0); }
    parse(); render();
    toast(`Removed ${esc(name)}.`, 'x');
  } catch (e: any) { toast(`Couldn’t remove it: ${esc(e.message)}`, 'alert'); }
}
