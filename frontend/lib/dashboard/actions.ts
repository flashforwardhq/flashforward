/* eslint-disable @typescript-eslint/no-explicit-any */
import { simpleKind, sumOf, qLabel, tidy } from '../ready.ts';
import * as D from '../data.ts';
import * as api from '../api.ts';
import { MODULES } from '../modules/index.ts';
import { addBusiness, loadBusinesses, removeCurrent, switchTo } from './businesses.ts';
import { cdef, connectTo, submitIg, submitKey } from './connect.ts';
import { answerPermit, ask, attach, push, saveDrafts, say, stopReply } from './flash.ts';
import { ago, answerDeferred, profTask, readFile, runCtl } from './profile.ts';
import { addRival, rivalTask, rivalsSearch } from './rivals.ts';
import { go, isDark, parse, resetItem } from './routing.ts';
import { goesUp, igPost, modCtx, postMissing, postOn, postTargets, POST_TARGETS, targetNames, willAutoPost, type PostTarget } from './social.ts';
import { bizName, chat, conn, firstSel, fuNew, fuSel, gkey, groupHeads, groupOf, newChat, readyItems, render, S, selOk, taskTool, toast, tool, toolMeta, toolOn } from './store.ts';
import { refresh, saveTask, watchRun } from './tasks.ts';
import { clock, esc } from './util.ts';
import { bringBack, checkNow, confirmProposal, declineProposal } from './ready-chat.ts';
// ---------------------------------------------------------------- actions
export const current = () => { const list = readyItems(); return list.find((x: any) => x.id === S.sel) ?? list[0]; };
function reviewBusy(r: any, includeEditing = false) {
  if (!r) return false;
  if (includeEditing && S.editing) return true;
  const t = tool(r.tool);
  return !!(t && MODULES[r.tool]?.review?.(r, modCtx(t, 'review'))?.busy);
}
// Take an item out of the queue and keep the selection sensible.
export function takeOut(id: string) {
  const activeBefore = readyItems();
  const activeIdx = activeBefore.findIndex((x: any) => x.id === id);
  const i = S.ready.findIndex((x: any) => x.id === id);
  if (i < 0) return null;
  const r = S.ready.splice(i, 1)[0];
  if (S.sel === id) {
    const active = readyItems();
    S.sel = (activeIdx >= 0 ? active[Math.min(activeIdx, active.length - 1)]?.id : active[0]?.id) ?? firstSel();
    resetItem();
    if (S.route === 'ready') history.replaceState(null, '', S.sel ? `#/ready/${S.sel}` : '#/ready');
  }
  r.at = new Date().toISOString();
  return r;
}
// Put an item back at the top of the queue and show it.
export function putBack(r: any) {
  delete r.at;
  S.ready.unshift(r);
  S.sel = r.id; resetItem();
  if (S.route === 'ready') history.replaceState(null, '', `#/ready/${r.id}`);
}
export const undoBtn = (act: string, id: string, label = 'Undo') => ` <button class="toast-undo" data-act="${act}" data-arg="${id}">${label}</button>`;

export function approveItem(id: string, quiet = false) {
  const r = takeOut(id);
  if (!r) return;
  // A post for a network that isn't connected: approving copies the text to post yourself.
  if (r.kind === 'post' && r.copy) { try { navigator.clipboard?.writeText(r.text); } catch { /* clipboard unavailable */ } }
  S.approved.unshift(r);
  const posting = igPost(r) && willAutoPost(r);
  const targets = postTargets(r);
  const agent = String(S.agent?.short || 'Claude');
  void api.approve(id, r).then((res: any) => {
    if (res?.item) Object.assign(r, res.item);
    if (posting) {
      if (targets.length) {
        const names = targetNames(targets);
        const dest = !targets.includes('instagram') && postOn(r) ? `Instagram and ${names.join(' and ')}` : names.join(' and ');
        const via = targets.includes('instagram') ? agent : postOn(r) ? `Instagram API and ${agent}` : agent;
        toast(goesUp(r) ? `Scheduled: “${esc(r.title)}” posts to ${dest} with ${via} ${esc(goesUp(r))}.` : `Posting “${esc(r.title)}” to ${dest} with ${via}.`, 'send');
      } else {
        toast(goesUp(r) ? `Scheduled: “${esc(r.title)}” goes up on Instagram ${esc(goesUp(r))}.` : `Posting “${esc(r.title)}” on Instagram. It shows under Social posts → Results.`, 'send');
      }
      void refresh();
    }
  }).catch((e: any) => toast(`Couldn’t save: ${esc(e.message)}`, 'alert'));
  if (!quiet && !posting) toast((igPost(r) && postMissing(r) ? 'Approved. Not posted yet: connect ImgBB, then tap “Post on Instagram” in Social posts → Calendar.' : r.done ?? 'Approved.') + undoBtn('unapprove', id));
}
/** Approve the task's pages that are ticked; a page left out is discarded with that reason (Flash leaves it as it is). */
/** A reply or an answer to an update: the next task for Flash, in the same thread. */
export function fuContinue(x: any, text: string, kind: 'reply' | 'answer') {
  x.seen = true;
  S.fuOpen = 0;
  if (S.sel === `fu-${x.id}`) { S.sel = firstSel(); if (S.route === 'ready') history.replaceState(null, '', S.sel ? `#/ready/${S.sel}` : '#/ready'); }
  render();
  api.followUp(x.id, kind, text).then(async () => { toast('Sent. Flash is on it and will update you.', 'check'); await refresh(); render(); })
    .catch((e: any) => { toast(`Couldn’t send that: ${esc(e.message)}`, 'alert'); void refresh().then(render); });
}

export function approveGroup(r: any) {
  const g = groupOf(r);
  if (g.length < 2) { approveItem(r.id); return; }
  const keep = g.filter((x: any) => !S.leaveOut[x.id]), out = g.filter((x: any) => S.leaveOut[x.id]);
  if (!keep.length) { toast('Tick at least one page to approve, or discard them all.', 'alert'); return; }
  for (const x of keep) approveItem(x.id, true);
  for (const x of out) {
    const it = takeOut(x.id);
    if (!it) continue;
    S.discarded.unshift(it);
    void api.itemFeedback(x.id, { kind: 'discard', text: 'Left out when approving the rest of the task', next: 'skip', auto: true }).catch(() => {});
  }
  S.drawer = false;
  toast(`Approved ${keep.length} page${keep.length > 1 ? 's' : ''}${out.length ? `; left out ${esc(out.map((x: any) => x.page).join(', '))}` : ''}. You can undo any of them in History.`);
}
export function discardItem(id: string) {
  const r = takeOut(id);
  if (!r) return;
  S.discarded.unshift(r);
  api.moveItem(id, 'discard', r);
  toast('Discarded. Flash learns from what you don’t want.' + undoBtn('restore', id), 'ban');
}
export function unapproveItem(id: string) {
  const i = S.approved.findIndex((x: any) => x.id === id);
  if (i < 0) return;
  const r = S.approved.splice(i, 1)[0];
  putBack(r);
  api.moveItem(id, 'unapprove');
  const m = toolMeta(r.tool);
  toast(toolOn(r.tool) ? 'Back in Ready for you. It won’t go out.' : `Moved back (hidden until ${esc(m.name)} is turned on).`, 'refresh');
}
export function restoreItem(id: string) {
  const i = S.discarded.findIndex((x: any) => x.id === id);
  if (i < 0) return;
  const r = S.discarded.splice(i, 1)[0];
  putBack(r);
  api.moveItem(id, 'restore');
  const m = toolMeta(r.tool);
  toast(toolOn(r.tool) ? 'Back in Ready for you.' : `Restored (hidden until ${esc(m.name)} is turned on).`, 'refresh');
}

/** An answer picked (or typed) on a question card: the card shows it, and it's sent as your message. */
function answerAsk(id: string, answer: string) {
  const m = (S.fl.msgs ?? []).find((x: any) => x.card?.type === 'ask' && x.card.id === id);
  if (!m || m.card.answered) return;
  m.card.answered = answer;
  say(answer);
  render();
}
export function findFact(key: string) { const [sid, i] = key.split(':'); const sec = S.biz.find((s: any) => s.id === sid); return { sec, i: +i }; }
export function openDockWith(text: string, card?: any) {
  S.dock = true;
  push({ from: 'flash', time: clock(), text, card });
  render();
  (document.getElementById('dock-in') as HTMLInputElement | null)?.focus();
}
// Your business only lists Channels and Competitors once they have facts; adding one needs the section.
export function section(id: string) {
  let sec = S.biz.find((s: any) => s.id === id);
  if (!sec) { const d = D.PROFILE_SECTIONS.find((x) => x.id === id)!; sec = { ...d, facts: [] }; S.biz.push(sec); }
  return sec;
}

// ---------------------------------------------------------------- the safety net (app 1.9.0)
/** "Ask Flash about this" on an error: a new chat with the error; Flash gets a fresh look at this Mac (src/doctor.ts)
 *  and says what most likely went wrong and how to fix it. When the agent itself can't answer, the checks still show. */
export async function askAboutError(place: string, message: string) {
  if (!message.trim()) return;
  let id = 0;
  try { id = (await api.noteProblem({ place, message, asked: true })).id; } catch { /* Flash still sees the error in the chat */ }
  const c = newChat('About an error', [{ from: 'flash', time: clock(), problem: id || undefined,
    text: `You got this error${place ? ` (${place})` : ''}:\n\n“${message}”\n\nI’ll look at what’s on this Mac and tell you what I think went wrong, and how to fix it.` }]);
  c.msgs.push({ from: 'you', text: 'What went wrong, and how do I fix it?' });
  S.drawer = false; S.dock = true; render();
  void ask(c);
}
/** "Copy a report for support": versions, every check, recent failures and errors, keys and emails removed. */
export async function copyReport() {
  try {
    const { text } = await api.supportReport();
    await navigator.clipboard.writeText(text);
    toast('Copied the support report. It has no keys, passwords or emails: paste it to whoever helps you with FlashForward.', 'check');
  } catch (e: any) { toast(`Couldn’t copy it (${esc(e.message)}). Settings → Help shows the report to copy by hand.`, 'alert'); }
}

function allSocialItems(id: string): any[] {
  const slotItems = (S.mods?.social?.slots ?? []).map((s: any) => s.item).filter(Boolean);
  return [...S.approved, ...S.ready, ...(S.mods?.social?.posts ?? []), ...slotItems].filter((x: any) => x.id === id);
}
function postTextOf(id: string): string {
  if (S.editing && S.sel === id) {
    const live = (document.getElementById('edit-text') as HTMLTextAreaElement | null)?.value;
    if (typeof live === 'string') return live;
  }
  return String(allSocialItems(id)[0]?.text ?? '');
}
function copyText(txt: string, okMsg: string, failMsg: string) {
  if (!navigator.clipboard?.writeText) { toast(failMsg, 'alert'); return; }
  navigator.clipboard.writeText(txt).then(() => toast(okMsg, 'copy')).catch(() => toast(failMsg, 'alert'));
}
function togglePostTarget(id: string, target: PostTarget) {
  const items = allSocialItems(id);
  const cur = postTargets(items[0]);
  const set = new Set<PostTarget>(cur);
  if (set.has(target)) set.delete(target); else set.add(target);
  const next = POST_TARGETS.map((x) => x.id).filter((x) => set.has(x));
  for (const it of items) it.targets = next;
  render();
  void api.toolCall('social', 'targets', { item: id, targets: next }).then((res: any) => {
    if (res?.item) for (const it of allSocialItems(id)) Object.assign(it, res.item);
    render();
  }).catch((e: any) => {
    for (const it of allSocialItems(id)) it.targets = cur;
    render();
    toast(`Couldn’t save posting choice: ${esc(e.message)}`, 'alert');
  });
}

const postWhenTimers: Record<string, ReturnType<typeof setTimeout>> = {};
export const ACT: Record<string, (arg: string, el: HTMLElement) => void> = {
  // arg: JSON {place, message} (module pages build it with h.problem)
  askError: (a) => { let p: any; try { p = JSON.parse(a); } catch { p = { message: a }; } void askAboutError(String(p?.place ?? ''), String(p?.message ?? '')); },
  copyReport: () => { void copyReport(); },
  // The Chrome chain on a module's card (app 1.10.0): open Chrome or Claude in Chrome's page, copy a command, look again.
  chromeOpen: (a) => { if (a !== 'open_chrome' && a !== 'open_extension') return; void api.chromeAction(a).then(() => setTimeout(() => void refresh(), 1500)).catch((e) => toast(esc(e.message), 'alert')); },
  chromeReload: () => { void refresh().then(() => toast('Looked again.', 'check')); },
  // A task's own check, from a card in its chat (app 1.12.0: the Chrome tasks' Check Chrome).
  taskCheck: (id) => { const t = S.tasks.find((x: any) => x.id === id); if (t) void checkNow(t); },
  copyText: (a) => { void navigator.clipboard?.writeText(a).then(() => toast('Copied.', 'copy')).catch(() => {}); },
  // Ready for you, from a chat (ready-chat.ts): Yes / No on what Flash proposed (a typed yes / no does the same).
  proposalConfirm: (a) => { void confirmProposal(Number(a)); },
  proposalDecline: (a) => { void declineProposal(Number(a)); },
  laterBack: (a) => { const [what, id] = a.split('|'); void bringBack(what === 'items' ? 'items' : 'tasks', id); },
  taskBack: (id) => {
    const t = S.tasks.find((x: any) => x.id === id);
    void api.reopenTask(id).then(async () => {
      if (t) Object.assign(t, { status: 'open', note: '', discarded_at: undefined });
      await refresh(); render();
      const tid = t ? taskTool(t) : '';
      toast(!t || toolOn(tid) ? 'Back in Ready for you.' : `Brought back (hidden until ${esc(toolMeta(tid).name)} is turned on).`, 'check');
    }).catch((e) => toast(esc(e.message), 'alert'));
  },
  // businesses
  menu: () => {
    S.menu = !S.menu; S.adding = false; S.addErr = '';
    render();
    // Fresh names and counts (Flash may have renamed a business, or the CLI added one).
    if (S.menu) loadBusinesses().then(() => { if (S.menu) render(); }).catch(() => {});
  },
  // The welcome screen, as for the first business (app/page.tsx): agent check, then name, modules and how much work.
  addBiz: () => { S.adding = true; S.menu = false; S.addErr = ''; render(); window.scrollTo(0, 0); (document.getElementById('ab-name') as HTMLInputElement | null)?.focus(); },
  addCancel: () => { S.adding = false; S.addErr = ''; render(); },
  switchBiz: (a) => { void switchTo(Number(a)); },
  removeArm: () => { S.removeArm = true; render(); },
  removeCancel: () => { S.removeArm = false; render(); },
  removeBiz: () => { void removeCurrent(); },

  // Ready for you
  slide: (a) => { const r = current(); const n = (r.images ?? r.slides).length; S.slide = (S.slide + +a + n) % n; render(); },
  approve: () => { const r = current(); if (!r || reviewBusy(r, true)) return; if (simpleKind(r)) approveGroup(r); else approveItem(r.id); render(); },
  rdShow: () => { S.drawer = true; render(); (document.querySelector('.rdr .icon-btn') as HTMLElement | null)?.focus(); },
  rdClose: () => { S.drawer = false; S.editing = false; render(); },
  rdOpen: (a) => { const g = groupOf(current()); const i = g.findIndex((x: any) => x.id === a); S.rdOpen[a] = !(S.rdOpen[a] ?? i === 0); render(); },
  rdTick: (a, el) => { S.leaveOut[a] = !(el as HTMLInputElement).checked; render(); },
  rdEdit: (a) => { const it = S.ready.find((x: any) => x.id === a) ?? current(); if (reviewBusy(it, false)) return; S.sel = a; S.editing = true; S.rdOpen[a] = true; render(); (document.getElementById('edit-text') as HTMLTextAreaElement | null)?.focus(); },
  rdDiscard: () => { if (reviewBusy(current(), true)) return; S.drawer = false; S.editing = false; S.fb = 'discard'; render(); (document.getElementById('fb-text') as HTMLTextAreaElement | null)?.focus(); },
  approveId: (a) => { const it = S.ready.find((x: any) => x.id === a); if (reviewBusy(it, false)) return; approveItem(a); render(); },
  approveAll: () => { const list = readyItems(); const n = list.length; [...list].forEach((r: any) => approveItem(r.id, true)); toast(`Approved ${n}. You can undo any of them on <a href="#/ready">Ready for you</a>.`); push({ from: 'did', text: `Approved ${n} items` }); render(); },
  discard: () => { if (reviewBusy(current(), true)) return; discardItem(current().id); render(); },
  fbOpen: (a) => { if (a && reviewBusy(current(), true)) return; S.fb = a as any; S.editing = false; render(); (document.getElementById('fb-text') as HTMLTextAreaElement | null)?.focus(); },
  fuOpen: (a) => { S.fuOpen = Number(a) || 0; S.fuReply = 0; S.drawer = false; render(); },
  fuClose: () => { S.fuOpen = 0; S.fuReply = 0; render(); },
  chatMode: (a) => { const c = chat(); if (!c?.msgs[0] || !['ask', 'auto', 'all'].includes(a)) return; c.msgs[0].mode = a; c.updated_at = new Date().toISOString(); render(); },
  permitAnswer: (a) => { const [id, y] = a.split(':'); void answerPermit(Number(id), y === '1'); },
  fuReply: (a) => { S.fuReply = Number(a) || 0; render(); if (S.fuReply) (document.getElementById(`fu-text-${S.fuReply}`) as HTMLTextAreaElement | null)?.focus(); },
  fuSend: (a) => {
    const x = S.followups.find((f: any) => f.id === Number(a));
    const text = ((document.getElementById(`fu-text-${a}`) as HTMLTextAreaElement | null)?.value ?? '').trim();
    if (!x || !text) { toast('Type something first.', 'alert'); return; }
    S.fuReply = 0; fuContinue(x, text, x.result?.question?.q ? 'answer' : 'reply');
  },
  fuChoose: (a) => {
    const [id, i] = String(a).split(':').map(Number);
    const x = S.followups.find((f: any) => f.id === id);
    const c = x?.result?.question?.choices?.[i];
    if (x && c) fuContinue(x, c, 'answer');
  },
  fuUndo: (a) => {
    api.followUp(Number(a), 'undo').then(async () => { toast('Undone. Everything Flash changed is back as it was.', 'refresh'); await refresh(); render(); }).catch((e: any) => toast(esc(e.message), 'alert'));
  },
  // What Flash would also do (app 1.7.0): "Yes, do it" / "No thanks" on the update. Pressing Yes is the owner's yes.
  fuOffer: (a) => {
    const [id, y] = String(a).split(':');
    const x = S.followups.find((f: any) => f.id === Number(id));
    if (!x?.result?.offer || x.result.offer.state !== 'open') return;
    x.result.offer.state = 'running'; render();
    api.followUpOffer(Number(id), y === '1')
      .then(async (r: any) => { toast(y === '1' ? esc(r?.text || 'Done.') : 'Okay, nothing changed.', y === '1' ? 'check' : 'x'); await refresh(); render(); })
      .catch(async (e: any) => { toast(esc(e.message), 'alert'); await refresh(); render(); });
  },
  fuSeen: (a) => {
    const x = S.followups.find((f: any) => f.id === Number(a));
    if (x) x.seen = true;
    S.fuOpen = 0;
    if (S.sel === `fu-${a}`) { S.sel = firstSel(); if (S.route === 'ready') history.replaceState(null, '', S.sel ? `#/ready/${S.sel}` : '#/ready'); }
    render();
    void api.followUp(Number(a), 'seen').catch(() => {});
  },
  fbSend: () => {
    const r = current();
    if (!r) return;
    const text = ((document.getElementById('fb-text') as HTMLTextAreaElement | null)?.value ?? '').trim();
    const kind = S.fb === 'edit' ? 'edit' : 'discard';
    if (kind === 'edit' && !text) { toast('Say what Flash should change.', 'alert'); return; }
    const next = kind === 'edit' ? 'redo' : (document.querySelector('input[name="fb-next"]:checked') as HTMLInputElement | null)?.value ?? 'skip';
    // A task's pages go together: the same words for each page.
    const ids = (simpleKind(r) ? groupOf(r) : [r]).map((x: any) => x.id);
    for (const id of ids) { const item = takeOut(id); if (item) S.discarded.unshift(item); }
    S.fb = '';
    render();
    api.itemFeedback(ids[0], { kind, text, next, also: ids.slice(1) })
      .then(async (res: any) => { toast(esc(res?.message ?? (kind === 'edit' ? 'Sent to Flash.' : 'Discarded.')), kind === 'edit' ? 'check' : 'ban'); await refresh(); render(); })
      .catch((e: any) => { toast(`Couldn’t send that: ${esc(e.message)}`, 'alert'); void refresh().then(render); });
  },
  unapprove: (a) => { unapproveItem(a); render(); },
  restore: (a) => { restoreItem(a); render(); },
  edit: () => { if (reviewBusy(current(), false)) return; S.editing = true; if (simpleKind(current())) { S.drawer = true; S.fb = ''; } render(); },
  cancelEdit: () => { S.editing = false; render(); },
  saveEdit: () => {
    const r = current();
    // A module that edits its own way (Social posts redraws the slides with the new words) saves it itself.
    const t0 = tool(r.tool);
    const own = t0 && MODULES[r.tool]?.review?.(r, modCtx(t0, 'review'));
    if (own?.save) { own.save(); return; }
    const t = document.getElementById('edit-text') as HTMLTextAreaElement | null;
    let changed = false;
    if (t) { changed = t.value !== r.text; r.text = t.value; }
    r.changes?.forEach((c: any, i: number) => { const el = document.getElementById(`edit-c${i}`) as HTMLTextAreaElement | null; if (el && el.value !== c.after) { c.after = el.value; changed = true; } });
    S.editing = false;
    if (changed) api.moveItem(r.id, 'edit', r);
    toast(changed ? 'Saved. It’ll write closer to this next time.' : 'No changes.', changed ? 'sparkle' : 'check');
    render();
  },
  rfilter: (a) => { S.rfilter = a; render(); },

  // Your business
  // A question saved for later, answered on Your business: the interview's agent turns the answer into facts.
  answer: (a) => {
    const el = document.getElementById(`q${a}`) as HTMLInputElement;
    if (!el.value.trim()) { el.focus(); return; }
    void answerDeferred(+a, el.value);
  },
  editFact: (a) => { S.editFact = a; render(); (document.getElementById('fact-edit') as HTMLTextAreaElement)?.focus(); },
  cancelFact: () => {
    const { sec, i } = findFact(S.editFact);
    if (sec && !sec.facts[i]?.text) sec.facts.splice(i, 1);
    S.editFact = ''; render();
  },
  saveFact: (a) => {
    const { sec, i } = findFact(a);
    const v = (document.getElementById('fact-edit') as HTMLTextAreaElement).value.trim();
    if (!v) sec.facts.splice(i, 1); else { sec.facts[i].text = v; sec.facts[i].src = 'You edited this'; sec.facts[i].guess = false; sec.facts[i].learned = true; }
    S.editFact = ''; toast('Saved. The next draft uses it.', 'book'); render();
  },
  // The chat's composer and replies (app 1.16.2).
  stopReply: () => { stopReply(); },
  unqueue: (a) => { S.fl.queue.splice(+a, 1); render(); },
  attachPick: (_a, el) => { const input = el as HTMLInputElement; attach(input.files); input.value = ''; },
  removeAtt: (a) => { S.fl.att.splice(+a, 1); render(); },
  askPick: (a) => { const i = a.indexOf('|'); answerAsk(a.slice(0, i), a.slice(i + 1)); },
  askOwn: (a, el) => { const v = ((el as HTMLElement).querySelector('input') as HTMLInputElement | null)?.value.trim(); if (v) answerAsk(a, v); },
  copyChat: () => {
    const c = S.chats.find((x: any) => x.id === S.chatId);
    const lines = (S.fl.msgs ?? []).flatMap((m: any) => m.from === 'did' ? [`  ✓ ${m.text}`] : m.text ? [`${m.from === 'you' ? 'You' : 'Flash'}: ${m.text}`] : m.card?.type === 'file' ? [`You attached ${m.card.name}`] : m.card?.type === 'ask' ? [`Flash asked: ${m.card.q}${m.card.answered ? ` → ${m.card.answered}` : ''}`] : []);
    void navigator.clipboard?.writeText(`${c?.title ?? 'Flash chat'}\n\n${lines.join('\n\n')}`).then(() => toast('Chat copied.', 'copy')).catch(() => toast('Couldn’t copy the chat.', 'alert'));
  },
  delFact: (a) => { const { sec, i } = findFact(a); sec.facts.splice(i, 1); S.editFact = ''; toast('Removed.'); render(); },
  confirm: (a) => { const { sec, i } = findFact(a); sec.facts[i].guess = false; sec.facts[i].src = 'You confirmed this'; toast('Confirmed.'); render(); },
  addFact: (a) => { const sec = section(a); sec.facts.push({ text: '', src: 'You added this', learned: true }); ACT.editFact(`${a}:${sec.facts.length - 1}`, document.body); },
  rivalSet: (a) => {
    const [id, status] = a.split(':');
    const r = S.rivals.find((x: any) => x.id === Number(id));
    if (!r) return;
    r.status = status;
    api.setCompetitor(r.id, status);
    render();
  },
  keepAll: () => {
    api.keepFound().catch((e: any) => toast(`Couldn’t save: ${esc(e.message)}`, 'alert'));
    for (const r of S.rivals) if (r.status === 'found') r.status = 'kept';
    toast('Kept all of them.'); render();
  },
  findRivals: () => {
    const t = rivalTask();
    if (t) { void rivalsSearch(t); return; }
    void (async () => { try { await api.startCompetitors(); await refresh(); } catch (e: any) { toast(esc(e.message), 'alert'); } render(); })();
  },
  rereadSite: async () => {
    const site = S.business?.site;
    if (!site || S.rereading) return;
    try {
      const { run } = await api.read(/^https?:\/\//i.test(site) ? site : `https://${site}`);
      S.rereading = run; render();
      watchRun(run, async () => { S.rereading = 0; await refresh(); render(); });
    } catch (e: any) { S.rereading = 0; toast(`Couldn't start reading: ${e.message}`); render(); }
  },
  // Cross-questioning an approval: a new chat that opens with what the item is, so Claude has it in front of it.
  askItem: () => {
    const r = current();
    if (!r) return;
    // A task with several pages: Flash gets every page's changes, not just the first page's.
    const g = groupOf(r), many = g.length > 1;
    const changes = g.flatMap((x: any) => (x.changes ?? []).map((c: any) => `- ${many && x.page ? `${x.page} · ` : ''}${c.field}: now “${c.before}” → after “${c.after}”`)).join('\n');
    const why = (r.why ?? []).map((w: any) => `- ${w.label}: ${w.detail}`).join('\n');
    const body = r.kind === 'post' || r.kind === 'email' ? String(r.text ?? '').slice(0, 1500) : '';
    const head = simpleKind(r) ? sumOf(g).headline : r.title;
    const pages = g.map((x: any) => x.page).filter(Boolean);
    const text = `This is waiting for your OK in Ready for you: **${head}** (${simpleKind(r) ? qLabel(g) : r.label ?? r.kind}).${r.summary ? `\n\n${tidy(r.summary)}` : ''}${pages.length ? `\n\n${pages.length > 1 ? 'Pages' : 'Page'}: ${pages.join(', ')}` : ''}${changes ? `\n\nThe changes:\n${changes}` : ''}${body ? `\n\n${body}` : ''}${why ? `\n\nWhy:\n${why}` : ''}\n\nAsk me anything about it: why, what I'd change, or what happens if you approve. Or tell me what to do: approve it, change something, do it another day, or skip it. I’ll check with you before I do anything.`;
    newChat(`About: ${String(head).slice(0, 40)}`, [{ from: 'flash', time: clock(), text, item: r.id, items: g.map((x: any) => x.id) }]);
    S.drawer = false; S.dock = true; render();
    (document.getElementById('dock-in') as HTMLInputElement | null)?.focus();
  },
  askBrain: () => openDockWith('Ask me anything about what I know of your business, like “what are you unsure about?” To change a fact, click it and edit it.'),
  // Stop on any job asks first: just stop, or stop and run it again later (app 1.3.0; POST /runs/<id>/stop with runAt,
  // the same "Stop and run again at…" as Settings → The loop). "<id>:now" stops at once (a chat you're in, like the
  // website reading in the profile interview, where running it later would leave the chat hanging).
  stopRun: (a, el) => {
    const [id, mode] = a.split(':');
    if (/^\d+$/.test(id)) {
      if (mode === 'now' || !el?.getBoundingClientRect) { void api.stopRun(Number(id)); toast('Stopping. Flash keeps what it found so far.', 'pause'); return; }
      const r = el.getBoundingClientRect();
      S.stopAsk = { run: Number(id), x: r.left, top: r.top, bottom: r.bottom };
      render();
      return;
    }
    const run = S.fileRuns[a];
    if (run?.status === 'run') { run.status = 'stopped'; runCtl?.abort(); render(); }
  },

  stopNow: (a) => { S.stopAsk = null; void api.stopRun(Number(a)); toast('Stopping. Flash keeps what it found so far.', 'pause'); render(); },
  stopAt: async (a) => {
    const i = a.indexOf('|'), id = Number(a.slice(0, i)), at = new Date(a.slice(i + 1));
    S.stopAsk = null; render();
    if (Number.isNaN(+at) || +at <= Date.now()) { toast('Choose a time in the future.', 'alert'); return; }
    try {
      const r = await api.moveRun(id, at.toISOString());
      if (!r.ok) { toast('It had already finished, so nothing was moved.', 'alert'); return; }
      toast(`Stopped. It runs again ${at.toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}, with what it was given, and keeps what it found so far.`, 'clock');
      await refresh(); render();
    } catch (e: any) { toast(`Couldn’t move it: ${esc(e.message)}`, 'alert'); }
  },
  stopClose: () => { S.stopAsk = null; render(); },

  // settings
  level: (a) => { S.level = a; render(); },
  dailyLimit: (a) => { const n = Math.round(Number(a)); if (Number.isFinite(n) && n >= 0 && n <= 200) S.dailyLimit = n; else toast('Claude runs a day: a whole number from 0 to 200.', 'alert'); render(); },
  quietOn: () => { S.quiet = { ...S.quiet, on: !S.quiet.on }; render(); },
  quietFrom: (a) => { if (/^\d\d:\d\d$/.test(a) && a !== S.quiet.to) S.quiet = { ...S.quiet, from: a }; render(); },
  quietTo: (a) => { if (/^\d\d:\d\d$/.test(a) && a !== S.quiet.from) S.quiet = { ...S.quiet, to: a }; render(); },
  tz: (a) => { S.tz = a; render(); },
  ask: (a) => { S.ask = a; render(); },
  pause: () => { S.paused = !S.paused; toast(S.paused ? `${esc(bizName())} is paused. Nothing runs for it until you resume.` : 'Working again.', S.paused ? 'pause' : 'play'); render(); },
  toggleTool: (a) => {
    const t = tool(a);
    if (!t) return;
    t.on = !t.on;
    if (!selOk(S.sel)) { S.sel = firstSel(); resetItem(); }
    toast(`${t.name} is ${t.on ? 'on' : 'off'} for ${esc(bizName())}.`, t.on ? 'check' : 'pause');
    render();
    void api.saveSettings(S).then(async () => { if (t.on) { await refresh(); if (!selOk(S.sel)) S.sel = firstSel(); render(); } }).catch((e) => toast(`Couldn’t save: ${esc(e.message)}`, 'alert'));
  },
  copyCmd: () => { try { navigator.clipboard?.writeText('npm run ff -- help'); } catch { /* clipboard unavailable */ } toast('Copied.', 'copy'); },
  theme: () => {
    const el = document.documentElement;
    el.dataset.theme = isDark() ? 'light' : 'dark';
    try { localStorage.setItem('ff-theme', el.dataset.theme); } catch { /* storage unavailable */ }
    render();
  },

  // connectors
  connectSoon: (a) => { const c = conn(a); toast(`Connecting ${esc(c?.name ?? a)} isn’t built yet. Instagram comes first, with Social posts.`, 'link'); },
  disconnect: (a) => {
    const c = conn(a); if (!c) return;
    c.on = false; c.paused = false;
    if (cdef(a)) void api.disconnect(a).then(refresh).then(render).catch((e) => toast(`Couldn’t disconnect: ${esc(e.message)}`, 'alert'));
    toast(`${esc(c.name)} disconnected${cdef(a) ? ' and its key deleted' : ''}.`, 'link'); render();
  },
  connect: (a) => connectTo(a),
  connPick: (a) => { const [k, id] = a.split('|'); S.connPick[k] = id; render(); },
  likeIdea: (a) => { const i = S.ideas.find((x: any) => x.id === Number(a)); if (!i) return; i.status = i.status === 'liked' ? 'new' : 'liked'; api.setIdea(i.id, i.status); render(); },
  dropIdea: (a) => { const i = S.ideas.find((x: any) => x.id === Number(a)); if (!i) return; i.status = 'dropped'; api.setIdea(i.id, 'dropped'); toast(`Dropped. Flash won’t write it.${undoBtn('ideaBack', a)}`, 'x'); render(); },
  ideaBack: (a) => { const i = S.ideas.find((x: any) => x.id === Number(a)); if (!i) return; i.status = 'new'; api.setIdea(i.id, 'new'); render(); },
  copyCaption: (a) => copyText(postTextOf(a), 'Caption copied.', 'Couldn’t copy. Select the caption and copy it.'),
  togglePostPicker: (a) => { S.shareOpen = S.shareOpen === a ? '' : a; render(); },
  // A post's day or time in Ready for you, before it's approved (arg: "<slot id>|day" or "<slot id>|at"). Saved once
  // typing pauses, so typing "45" into the minutes doesn't save 12:04 first.
  postWhen: (a, el) => {
    const [id, field] = String(a).split('|');
    if (field !== 'day' && field !== 'at') return;
    clearTimeout(postWhenTimers[String(a)]);
    postWhenTimers[String(a)] = setTimeout(() => {
      const v = (el as HTMLInputElement).value;
      if (!v) return;
      void api.toolCall('social', 'slot', { id: Number(id), [field]: v })
        .then(() => refresh()).then(() => toast(field === 'day' ? 'Moved to the new day.' : 'Time changed.', 'clock'))
        .catch((e: any) => { toast(`Couldn’t change it: ${esc(e.message)}`, 'alert'); void refresh(); });
    }, 700);
  },
  togglePostTarget: (a) => {
    const [id, t] = String(a).split('|');
    if (id && (t === 'instagram' || t === 'x')) togglePostTarget(id, t);
  },
  publishPost: (a, el) => {
    const btn = el as HTMLButtonElement; const prev = btn.innerHTML;
    btn.disabled = true; btn.innerHTML = '<i class="rn-spin"></i> Posting…';
    const r = S.approved.find((x: any) => x.id === a);
    void api.publishPost(a).then((res: any) => { if (r && res?.item) Object.assign(r, res.item); toast(`Posting “${esc(r?.title ?? 'it')}” on Instagram. It shows under Social posts → Results.`, 'send'); render(); void refresh(); })
      .catch((e) => { btn.disabled = false; btn.innerHTML = prev; toast(`Couldn’t: ${esc(e.message)}`, 'alert'); });
  },
  retryPost: (a, el) => {
    const btn = el as HTMLButtonElement; const prev = btn.innerHTML;
    btn.disabled = true; btn.innerHTML = '<i class="rn-spin"></i> Retrying…';
    const r = S.approved.find((x: any) => x.id === a);
    void api.retryPost(a).then(() => { if (r) { r.status = 'scheduled'; r.error = undefined; } toast('Trying again.', 'refresh'); render(); void refresh(); })
      .catch((e) => { btn.disabled = false; btn.innerHTML = prev; toast(`Couldn’t: ${esc(e.message)}`, 'alert'); });
  },
  markPosted: (a, el) => {
    const btn = el as HTMLButtonElement; const prev = btn.innerHTML;
    btn.disabled = true; btn.innerHTML = '<i class="rn-spin"></i> Saving…';
    const r = S.approved.find((x: any) => x.id === a);
    void api.posted(a).then(() => { if (r) { r.status = 'posted'; r.at = new Date().toISOString(); } toast('Marked as posted. Flash learns from what you post.'); return refresh(); }).then(render)
      .catch((e) => { btn.disabled = false; btn.innerHTML = prev; toast(`Couldn’t save: ${esc(e.message)}`, 'alert'); });
  },

  // Flash
  dock: () => { S.dock = !S.dock; S.fl.stick = true; render(); if (S.dock) (document.getElementById('dock-in') as HTMLInputElement | null)?.focus(); },
  say: (a) => say(a),
  chats: () => { S.chatsOpen = !S.chatsOpen; render(); },
  newChat: () => {
    const c = newChat();
    if (S.route === 'flash') { history.replaceState(null, '', `#/flash/${c.id}`); render(); } else go(`#/flash/${c.id}`);
    (document.getElementById('page-in') as HTMLInputElement | null)?.focus();
  },

  // Marketplace
  mcat: (a) => { S.mcat = a; render(); },
  askSkill: () => { S.dock = true; render(); say('Which of the Marketplace tools would help this business most, and why?'); },
  buildSkill: () => { toast('Coming soon: a guide to writing your own work skill.', 'code'); },
};

/** Run an action by name: the dashboard's own (ACT) or a module's (its `actions`), with its argument and element.
 *  React's buttons call it through `shell.on`; HTML (modules' pages and cards) through `data-act`. */
export function runAct(name: string, arg: string, el: HTMLElement) {
  (ACT[name] ?? Object.values(MODULES).find((m) => m.actions?.[name])?.actions?.[name])?.(arg, el);
}
document.addEventListener('click', (e) => {
  const el = (e.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
  if (!el) return;
  if (el.tagName !== 'INPUT') e.preventDefault();
  runAct(el.dataset.act!, el.dataset.arg ?? '', el);
});
// Module inputs: data-input="<action>" on every change as you type or drag, data-change="<action>" when it's set.
// The action gets data-arg (or the value when there's none) and the element.
export const modAct = (act: string | undefined, el: HTMLElement) => { if (act) (ACT[act] ?? Object.values(MODULES).find((m) => m.actions?.[act])?.actions?.[act])?.(el.dataset.arg ?? (el as HTMLInputElement).value ?? '', el); };
document.addEventListener('input', (e) => modAct((e.target as HTMLElement).dataset?.input, e.target as HTMLElement));
document.addEventListener('change', (e) => {
  const el = e.target as HTMLInputElement;
  modAct(el.dataset?.change, el);
  if (el.dataset.pfile && el.files?.[0] && S.prof) void readFile(el.files[0]);
});
/** A form was sent: run its handler by name (`data-form`, or what React's `shell.onForm` gives). Returns whether one
 *  handled it (then the page must not reload). */
export function submitForm(f: HTMLFormElement, name = f.dataset.form ?? ''): boolean {
  const mf = Object.values(MODULES).find((m) => m.forms?.[name])?.forms?.[name];
  if (mf) { mf(f); return true; }
  const val = (name: string) => (f.elements.namedItem(name) as HTMLInputElement | null)?.value.trim() ?? '';
  if (name === 'flash') { say((f.querySelector('textarea.in, input.in') as HTMLTextAreaElement | null)?.value ?? ''); } // the message box, not the clip's hidden file input before it
  if (name.startsWith('mod:')) {
    const act = name.slice(4);
    Object.values(MODULES).find((m) => m.actions?.[act])?.actions?.[act](f.dataset.arg ?? '', f);
  }
  if (name === 'addBiz') {
    const mods = [...f.querySelectorAll<HTMLInputElement>('input[name="mod"]')];
    const level = val('level') || 'normal';
    void addBusiness(val('name'), {
      tools: Object.fromEntries(mods.map((m) => [m.value, m.checked])), level,
      ...(level === 'custom' ? { dailyLimit: Math.round(Number(val('limit') || 10)) } : {}),
    });
  }
  if (name === 'rival') {
    const v = val('name');
    if (!v) return true;
    const t = rivalTask();
    void addRival({ name: v }, S.route === 'flash' && t?.chat === S.chatId ? t : undefined);
    f.reset();
  }
  if (name === 'key') {
    const k = val('key'); f.reset();
    void submitKey(f.dataset.conn ?? '', k, f.dataset.task ?? '');
  }
  if (name === 'ig') { void submitIg(val('handle'), f.dataset.task ?? ''); }
  if (name === 'idea') {
    const title = val('title'); if (!title) return true;
    f.reset();
    void api.addIdea({ title }).then(() => refresh()).then(() => { toast('Added. Star it to have Flash write it first.', 'plus'); render(); }).catch((er) => toast(`Couldn’t add it: ${esc(er.message)}`, 'alert'));
  }
  if (name === 'details') {
    const biz = val('name'); const site = val('site');
    if (!biz) { toast('The name can’t be empty.', 'alert'); return true; }
    Object.assign(S.business, { name: biz, site: site.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/[/?#].*$/, '').toLowerCase() });
    const row = S.businesses.find((b: any) => b.id === S.business.id); if (row) Object.assign(row, { name: S.business.name, site: S.business.site });
    api.saveDetails({ name: biz, site });
    toast('Saved.'); render();
  }
  return name === 'flash' || name.startsWith('mod:') || ['addBiz', 'rival', 'key', 'ig', 'idea', 'details'].includes(name);
}
document.addEventListener('submit', (e) => {
  const f = e.target as HTMLFormElement;
  if (f.dataset.form && submitForm(f)) e.preventDefault();
});

document.addEventListener('input', (e) => {
  const el = e.target as HTMLInputElement;
  if (el.id === 'page-in' || el.id === 'dock-in') { S.fl.draft = el.value; if (S.chatId) { if (el.value) S.drafts[S.chatId] = el.value; else delete S.drafts[S.chatId]; saveDrafts(); } }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && S.stopAsk) { S.stopAsk = null; render(); return; }
  // Esc stops the reply Flash is working on (app 1.16.2), like Workbench's chat.
  if (e.key === 'Escape' && S.fl.typing && (S.route === 'flash' || S.dock)) { stopReply(); return; }
  if (e.key === 'Escape' && S.shareOpen) { S.shareOpen = ''; render(); return; }
  if (e.key === 'Escape' && S.menu) { S.menu = false; render(); return; }
  if (e.key === 'Escape' && S.dock) { S.dock = false; render(); return; }
  if (e.key === 'Escape' && S.fuOpen) { S.fuOpen = 0; S.fuReply = 0; render(); return; }
  if (e.key === 'Escape' && S.drawer) { S.drawer = false; S.editing = false; render(); return; }
  if (S.route !== 'ready' || S.editing || S.drawer || (e.target as HTMLElement).closest('input, textarea')) return;
  const ids = [...fuNew().map((f: any) => `fu-${f.id}`), ...groupHeads().map((h: any) => h.id)];
  const fx = fuSel(), i = fx ? ids.indexOf(`fu-${fx.id}`) : ids.findIndex((id) => { const h = readyItems().find((r: any) => r.id === id); return h && gkey(h) === gkey(current()); });
  if (e.key === 'j' || e.key === 'ArrowDown') { const n = ids[i + 1]; if (n) go(`#/ready/${n}`); }
  if (e.key === 'k' || e.key === 'ArrowUp') { const p = ids[i - 1]; if (p) go(`#/ready/${p}`); }
});

// #/home/soon and #/settings/activity scroll to that section after rendering.
// Moving within the same page (another item in To approve, another sub-tab of a Work page) keeps your place;
// only a different page starts at the top.
export const pageOf = () => (S.route === 'tool' ? `tool/${S.params[0]}` : S.route);
export let lastPage = '';
export const setLastPage = (p: string) => { lastPage = p; };
export function scrollTarget() {
  const id = S.route === 'home' || S.route === 'settings' ? S.params[0] : '';
  const el = id && document.getElementById(id);
  const page = pageOf();
  if (el) el.scrollIntoView({ block: 'start' });
  else if (page !== lastPage) window.scrollTo(0, 0);
  lastPage = page;
}
window.addEventListener('hashchange', () => { if (!S.business) return; parse(); S.fl.stick = true; S.menu = false; render(); scrollTarget(); });
setInterval(() => document.querySelectorAll<HTMLElement>('[data-since]').forEach((el) => { el.textContent = ago(Date.now() - Number(el.dataset.since)); }), 1000);
