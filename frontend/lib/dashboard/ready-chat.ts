/* eslint-disable @typescript-eslint/no-explicit-any */
// Ready for you, from a chat (app 1.4.0). A chat opened from a task or an approval has no buttons of its own: the owner
// types, and Flash proposes what to do about it (save their answer, mark it done, approve, change, research, later,
// discard). The proposal is a card inside Flash's message: "Here's what I'll do: … OK?" with Yes / No, or a typed yes /
// no. Nothing runs before the owner says yes (owner's call, 2026-12-09); the server keeps and runs it (src/ready.ts).
import { icon } from '../icons.ts';
import * as api from '../api.ts';
import { dayName, openProposalOf, type Step } from '../ready-kinds.ts';
import { openTasks, render, S, taskTool, toast, toolOn } from './store.ts';
import type { Msg } from './store.ts';
import { refresh, saveTask, tpush, watchRun } from './tasks.ts';
import { clock, esc } from './util.ts';

export { dayName };
type Subject = { kind: 'task'; t: any } | { kind: 'item'; it: any; ids: string[] };

/** What this chat is about, while it still waits in Ready for you (an open task, or an approval not yet decided). */
export function subjectOf(c: any): Subject | null {
  if (!c) return null;
  const t = S.tasks.find((x: any) => x.chat === c.id && x.status !== 'done' && toolOn(taskTool(x)));
  if (t) return { kind: 'task', t };
  const first = c.msgs?.[0];
  if (!first?.item || first.sent) return null;
  const all = [...S.ready, ...(S.laterItems ?? [])].filter((x: any) => toolOn(x.tool));
  const it = all.find((x: any) => x.id === first.item);
  if (!it) return null;
  const ids = ((first.items ?? [it.id]) as string[]).filter((id) => all.some((x: any) => x.id === id));
  return { kind: 'item', it, ids };
}
/** What the server needs to know which task or approval a chat is about. */
export function subjectRef(c: any): { task?: string; item?: string; items?: string[] } {
  const t = S.tasks.find((x: any) => x.chat === c?.id);
  if (t) return { task: t.id };
  const first = c?.msgs?.[0];
  return first?.item ? { item: first.item, items: first.items ?? [first.item] } : {};
}

export const isAway = (x: any) => !!x?.later && new Date(x.later).getTime() > Date.now();

/** Into the chat the subject lives in (it may not be the one on screen). */
function say(c: any, ...msgs: Msg[]) {
  c.msgs.push(...msgs);
  c.updated_at = new Date().toISOString();
  if (c.msgs === S.fl.msgs) S.fl.stick = true;
  render();
}
const chatOf = (id: number) => {
  for (const c of S.chats) for (const m of c.msgs) if (m.card?.type === 'proposal' && m.card.id === id) return { c, m };
  return null;
};

/** A new proposal replaces the open one in the same chat (the server does the same). */
export function proposalCard(c: any, p: any) {
  for (const m of c.msgs) if (m.card?.type === 'proposal' && m.card.state === 'open') m.card.state = 'replaced';
  return { type: 'proposal', id: p.id, say: p.say, steps: p.steps, state: 'open' };
}

/** A shortcut the owner pressed ("Use your suggestion", a choice, "It's done"): the same proposal Flash would make. */
export async function proposeIn(c: any, steps: Step[], sayIt: string, text = 'Here’s what I’ll do. OK?') {
  try {
    const r = await api.newProposal({ chat: c.id, ...subjectRef(c), say: sayIt, steps });
    say(c, { from: 'flash', time: clock(), text, card: proposalCard(c, r.proposal) });
    return true;
  } catch (e: any) { say(c, { from: 'flash', time: clock(), text: `I couldn’t set that up: ${esc(e.message)}` }); return false; }
}

/** An answer an older version noted but never saved (t.pending): it comes back as a proposal to say yes to. */
export async function restorePending(t: any) {
  const c = S.chats.find((x: any) => x.id === t?.chat);
  if (!c || !t.pending || t.status === 'done' || openProposalOf(c.msgs)) return;
  const answer = String(t.pending);
  t.pending = null; // once: a second openChat while this is on its way doesn't propose it twice
  if (await proposeIn(c, [{ do: 'save', answer }], 'Save your answer and close this task', 'You answered this earlier, but it wasn’t saved yet. Here’s what I’ll save. OK?')) saveTask(t, { pending: null });
  else t.pending = answer;
}

/** The owner said yes (the button, or a typed yes). */
export async function confirmProposal(id: number) {
  const at = chatOf(id);
  if (!at || at.m.card.state !== 'open') return;
  const { c, m } = at;
  const sub = subjectOf(c);
  m.card.state = 'running'; render();
  try {
    const { outcome } = await api.confirmProposal(id);
    m.card.state = 'done';
    if (outcome.closed && sub?.kind === 'item' && c.msgs[0]) c.msgs[0].sent = true;
    // The task's new state (done, its note, later) comes from the server: setting it here first would have the sync
    // send it back without the server's note.
    await refresh();
    const next = outcome.closed && sub?.kind === 'task' ? openTasks()[0] : null;
    say(c, ...(outcome.receipts ?? []).map((t: string) => ({ from: 'did' as const, text: t })),
      { from: 'flash', time: clock(), text: `${outcome.text || 'Done.'}${next ? `\n\n${openTasks().length} more to do together. Next: **${esc(next.title)}**.` : ''}`, chips: next ? ['Next task', 'Back to Ready for you'] : [] });
    for (const f of outcome.followups ?? []) watchFollowUp(c, f);
  } catch (e: any) {
    m.card.state = 'failed'; m.card.error = e.message;
    say(c, { from: 'flash', time: clock(), text: `I couldn’t do that: ${esc(e.message)}` });
  }
}
/** The owner said no. */
export async function declineProposal(id: number) {
  const at = chatOf(id);
  if (!at || at.m.card.state !== 'open') return;
  at.m.card.state = 'declined';
  say(at.c, { from: 'flash', time: clock(), text: 'Okay, I won’t. Tell me what you’d like instead.' });
  try { await api.declineProposal(id); } catch (e: any) { toast(esc(e.message), 'alert'); }
}

/** Research or changes: Flash works it as a follow-up, and its update comes back into the same chat. */
function watchFollowUp(c: any, f: { id: number; run: number | null; source: string }) {
  if (!f.run) return;
  watchRun(f.run, async () => {
    await refresh();
    // The server writes Flash's report into this chat itself (app 1.5.0); refresh() just brought it in. Write one here
    // only if it didn't (a follow-up from before 1.5.0), never both.
    if (c.msgs.some((m: any) => m.srv === `fu-${f.id}`)) { render(); return; }
    const x = (S.followups ?? []).find((y: any) => y.id === f.id);
    const res = x?.result ?? {};
    const lines = x?.status === 'done'
      ? [res.checked ? `**What I found:** ${res.checked}` : '', res.did ? `**What I did:** ${res.did}` : '', res.question?.q ? `**Your call:** ${res.question.q}${res.question.recommend ? `\n\nMy recommendation: ${res.question.recommend}` : ''}` : '']
      : [`I couldn’t finish: ${res.did || 'see Activity'}. Tell me and we’ll try again.`];
    say(c, { from: 'flash', time: clock(), text: lines.filter(Boolean).join('\n\n') || 'Done. The update is in Ready for you.' });
  });
}

/** A task's own button ("Try again now", "I've signed in", app 1.6.0): its check runs at once (pressing it is the
 *  owner's yes). The result comes back into the chat: now, or when the check's job ends. */
export async function checkNow(t: any) {
  const c = S.chats.find((x: any) => x.id === t?.chat);
  try {
    const r = await api.checkTask(String(t.id), c?.id ?? '');
    await refresh();
    if (c) say(c, ...(r.receipts ?? []).map((x: string) => ({ from: 'did' as const, text: x })), { from: 'flash', time: clock(), text: r.text });
    if (r.run) watchRun(r.run, async () => { await refresh(); render(); });
  } catch (e: any) {
    if (c) say(c, { from: 'flash', time: clock(), text: `I couldn’t check it: ${esc(e.message)}` }); else toast(esc(e.message), 'alert');
  }
  render();
}

/** A DO card from before app 1.4.0, in an old chat: shown as it was decided, never run again. */
export function doCard(c: any): string {
  const label = c.state === 'done' ? 'Done' : 'Not done';
  return `<div class="fc do-c done">${icon(c.state === 'done' ? 'check' : 'x', 13)}<span>${esc(label)}</span></div>`;
}

/** "Bring back now" from Ready for you → Later. */
export async function bringBack(what: 'tasks' | 'items', id: string) {
  try {
    await api.later(what, id, null);
    const t = what === 'tasks' ? S.tasks.find((x: any) => x.id === id) : null;
    if (t) { t.later = undefined; tpush(t, { from: 'flash', time: clock(), text: 'Back in Ready for you, as you asked.' }); }
    await refresh(); render();
  } catch (e: any) { toast(esc(e.message), 'alert'); }
}
