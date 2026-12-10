/* eslint-disable @typescript-eslint/no-explicit-any */
// Ready for you, from any chat (app 1.2.0): a chat opened from a task or an approval can move it later, discard it, ask
// for changes or ask Flash to look into something, with the buttons above the message box or in the owner's own words.
// Words: Flash ends its reply with one "DO: …" line (src/flash.ts readyLines) and this asks the owner to confirm it
// with a button first (owner's call, 2026-12-05). Changes and research go to Flash as a follow-up (src/followup.ts),
// and its update comes back into the same chat.
import { icon } from '../icons.ts';
import * as api from '../api.ts';
import { S, render, taskTool, toast, toolOn } from './store.ts';
import type { Msg } from './store.ts';
import { refresh, tpush, watchRun } from './tasks.ts';
import { clock, esc } from './util.ts';

export type DoKind = 'LATER' | 'DISCARD' | 'CHANGE' | 'RESEARCH';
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

const away = (x: any) => !!x?.later && new Date(x.later).getTime() > Date.now();
export const isAway = away;
/** A day as the owner reads it: "Mon 5 Jan". */
export const dayName = (ymd: string) => new Date(`${ymd}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
/** "YYYY-MM-DD", n days or a month from today. */
export function dayFrom(n: number | 'month'): string {
  const d = new Date();
  if (n === 'month') d.setMonth(d.getMonth() + 1); else d.setDate(d.getDate() + n);
  return d.toLocaleDateString('en-CA');
}
const dated = (it: any) => (it?.tool === 'social' && it?.kind === 'post' && it?.slot ? 'post' : it?.kind === 'backlink_batch' ? 'batch' : '');

/** Into the chat the subject lives in (it may not be the one on screen). */
function say(c: any, ...msgs: Msg[]) {
  c.msgs.push(...msgs);
  c.updated_at = new Date().toISOString();
  if (c.msgs === S.fl.msgs) S.fl.stick = true;
  render();
}

/** Do it: the owner pressed a button above the message box, or confirmed what Flash understood. */
export async function readyDo(c: any, kind: DoKind, arg: string) {
  const sub = subjectOf(c);
  if (!sub) { toast('That isn’t waiting in Ready for you any more.', 'alert'); return; }
  const title = sub.kind === 'task' ? sub.t.title : (sub.it.sum?.headline || sub.it.title);
  try {
    if (kind === 'LATER') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(arg)) throw new Error('Pick a day.');
      const until = new Date(`${arg}T09:00:00`).toISOString();
      if (sub.kind === 'task') {
        await api.later('tasks', sub.t.id, until);
        sub.t.later = until;
        say(c, { from: 'did', text: `Moved to ${dayName(arg)} · ${title}` }, { from: 'flash', time: clock(), text: `Done. It leaves Ready for you and comes back by itself on **${dayName(arg)}**. Changed your mind? Ready for you → Later → Bring back now.` });
      } else if (dated(sub.it) === 'post') {
        await api.toolCall('social', 'slot', { id: sub.it.slot, day: arg });
        say(c, { from: 'did', text: `Post moved to ${dayName(arg)}` }, { from: 'flash', time: clock(), text: `Moved the post to **${dayName(arg)}** on the calendar. It still waits for your OK in Ready for you, so approve it any time before then.` });
      } else {
        for (const id of sub.ids) await api.later('items', id, until);
        say(c, { from: 'did', text: `Moved to ${dayName(arg)} · ${title}` }, { from: 'flash', time: clock(), text: dated(sub.it) === 'batch'
          ? `Done. This batch comes back on **${dayName(arg)}** as that day’s batch, and no new batch is planned until you’ve decided on it.`
          : `Done. It leaves Ready for you and comes back by itself on **${dayName(arg)}**. Changed your mind? Ready for you → Later → Bring back now.` });
      }
    } else if (kind === 'DISCARD') {
      const why = arg.trim();
      if (sub.kind === 'task') {
        await api.discardTask(sub.t.id, why);
        // The Game plan task behind it is dropped too, so it isn't planned again.
        if (sub.t.seoTask) await api.toolCall('seo', 'taskStatus', { id: sub.t.seoTask, status: 'dropped' }).catch(() => {});
        Object.assign(sub.t, { status: 'done', note: why ? `Discarded by you: ${why}` : 'Discarded by you', discarded_at: new Date().toISOString(), later: undefined });
        say(c, { from: 'did', text: `Discarded · ${title}` }, { from: 'flash', time: clock(), text: 'Discarded. It’s in Ready for you → History → Discarded if you want it back.' });
      } else {
        if (why) await api.itemFeedback(sub.ids[0], { kind: 'discard', text: why, next: 'skip', also: sub.ids.slice(1) });
        else for (const id of sub.ids) await api.moveItem(id, 'discard');
        c.msgs[0].sent = true;
        say(c, { from: 'did', text: `Discarded · ${title}` }, { from: 'flash', time: clock(), text: why ? 'Discarded. Flash is looking into what you said and will update you here.' : 'Discarded. It’s in Ready for you → History if you want it back.' });
      }
    } else if (kind === 'CHANGE') {
      const text = arg.trim();
      if (!text) throw new Error('Say what should change.');
      if (sub.kind === 'item') {
        await api.itemFeedback(sub.ids[0], { kind: 'edit', text, also: sub.ids.slice(1) });
        c.msgs[0].sent = true;
        say(c, { from: 'did', text: 'Sent as changes' }, { from: 'flash', time: clock(), text: 'On it. Flash makes the new version and it comes back to Ready for you for your OK.' });
      } else await followUp(c, sub, 'change', text);
    } else if (kind === 'RESEARCH') {
      const text = arg.trim();
      if (!text) throw new Error('Say what Flash should look into.');
      await followUp(c, sub, 'research', text);
    }
  } catch (e: any) { say(c, { from: 'flash', time: clock(), text: `I couldn’t do that: ${esc(e.message)}` }); return; }
  await refresh(); render();
}

/** Changes to a task, or research on anything: Flash works it as a follow-up, and its update comes back here. */
async function followUp(c: any, sub: Subject, source: 'change' | 'research', text: string) {
  const r = await api.newFollowUp({ source, text, ...(sub.kind === 'task' ? { task: sub.t.id } : { item: sub.it.id }) });
  say(c, { from: 'did', text: source === 'research' ? 'Flash is looking into it' : 'Flash is working on your changes' },
    { from: 'flash', time: clock(), text: source === 'research' ? 'I’m looking into it now. I’ll write back here with what I found; nothing changes without your OK.' : 'Got it. I’m working on it and will tell you here what I changed.' });
  if (!r.run) return;
  watchRun(r.run, async () => {
    await refresh();
    const f = (S.followups ?? []).find((x: any) => x.id === r.id);
    const res = f?.result ?? {};
    const lines = f?.status === 'done'
      ? [res.checked ? `**What I found:** ${res.checked}` : '', res.did ? `**What I did:** ${res.did}` : '', res.question?.q ? `**Your call:** ${res.question.q}${res.question.recommend ? `\n\nMy recommendation: ${res.question.recommend}` : ''}` : '']
      : [`I couldn’t finish: ${res.did || 'see Activity'}. Tell me and we’ll try again.`];
    say(c, { from: 'flash', time: clock(), text: lines.filter(Boolean).join('\n\n') || 'Done. The update is in Ready for you.' });
  });
}

// ---------------------------------------------------------------- what Flash understood, for the owner to confirm
/** Flash's reply ended with "DO: …": take the line out, and add the card that asks the owner to confirm it. */
export function takeDo(text: string): { text: string; card: any | null } {
  const m = text.match(/^\s*DO:\s*(LATER|DISCARD|CHANGE|RESEARCH)\b\s*(.*)$/m);
  if (!m) return { text, card: null };
  const kind = m[1] as DoKind, arg = m[2].trim();
  if (kind === 'LATER' && !/^\d{4}-\d{2}-\d{2}$/.test(arg)) return { text: text.replace(m[0], '').trim(), card: null };
  return { text: text.replace(m[0], '').trim(), card: { type: 'do', id: `do-${Date.now().toString(36)}`, kind, arg, state: 'open' } };
}
const DO_LABEL: Record<DoKind, (a: string) => [string, string]> = {
  LATER: (a) => [`Move it to ${dayName(a)}`, 'clock'],
  DISCARD: (a) => [a ? `Discard it (${a})` : 'Discard it', 'x'],
  CHANGE: (a) => [`Make this change: ${a}`, 'edit'],
  RESEARCH: (a) => [`Look into: ${a}`, 'search'],
};
export function doCard(c: any): string {
  const [label, ic] = DO_LABEL[c.kind as DoKind]?.(String(c.arg ?? '')) ?? ['Do it', 'check'];
  if (c.state !== 'open') return `<div class="fc do-c done">${icon(c.state === 'done' ? 'check' : 'x', 13)}<span>${esc(c.state === 'done' ? label : 'Not done')}</span></div>`;
  return `<div class="fc do-c"><div class="do-h">${icon(ic, 14)}<b>${esc(label)}</b></div><div class="do-acts"><button class="btn sm primary" data-act="readyConfirm" data-arg="${esc(c.id)}:1">${c.kind === 'DISCARD' ? 'Discard' : 'Yes, do it'}</button><button class="btn sm ghost" data-act="readyConfirm" data-arg="${esc(c.id)}:0">No</button></div></div>`;
}
export async function confirmDo(arg: string) {
  const [id, yes] = arg.split(':');
  for (const c of S.chats) for (const m of c.msgs) if (m.card?.type === 'do' && m.card.id === id && m.card.state === 'open') {
    m.card.state = yes === '1' ? 'done' : 'no';
    render();
    if (yes === '1') await readyDo(c, m.card.kind, m.card.arg);
    else say(c, { from: 'flash', time: clock(), text: 'Okay, left as it is.' });
    return;
  }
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
