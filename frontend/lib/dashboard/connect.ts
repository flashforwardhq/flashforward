/* eslint-disable @typescript-eslint/no-explicit-any */
import { icon } from '../icons.ts';
import * as D from '../data.ts';
import * as api from '../api.ts';
import { ask, push } from './flash.ts';
import { go } from './routing.ts';
import { runCard } from './runs.ts';
import { cAv } from './social.ts';
import { S, chat, conn, newChat, render, toast } from './store.ts';
import { doneTask, refresh, runLive, saveTask, watchRun } from './tasks.ts';
import { clock, esc } from './util.ts';
import { proposeIn } from './ready-chat.ts';
// ---------------------------------------------------------------- connecting (Flash tasks "Connect …")
// Each tool lists what it needs; the server turns a missing one into a Flash task. Flash shows the steps and a
// key box: the key goes straight to the server (never into the chat, never to Claude) and is checked there.
export const cdef = (id: string) => (S.connDefs ?? []).find((d: any) => d.id === id);
export const connTask = (id: string) => S.tasks.find((t: any) => t.flow === 'connect' && (t.conns ?? []).includes(id) && t.status !== 'done');
export const KEYLIKE = /\b(AIza[\w-]{30,}|sk-or-v1-[\w]{20,}|sk-or-[\w-]{20,}|sk-[\w-]{30,})\b/;
export const connsFrom = (st: any) => D.CONNECTIONS.map((c) => { const row = st.conns.find((x: any) => x.id === c.id); return { ...c, on: row?.status === 'on' || row?.status === 'paused', paused: row?.status === 'paused', account: row?.account ?? '' }; });

export function connectOpen(t: any) {
  const opts = (t.conns ?? []).map(cdef).filter(Boolean);
  push({ from: 'flash', time: clock(), text: `**${esc(t.title)}**\n\n${esc(t.sub ?? '')}${opts.length > 1 ? `\n\nEither of these works. **${esc(opts[0].name)}** is the simplest if you have a Google account.` : ''}`, card: { type: 'connect', task: t.id } });
  if (t.run) watchIg(t, t.run);
}
export function connectCard(c: any) {
  const t = c.task ? S.tasks.find((x: any) => x.id === c.task) : null;
  const ids: string[] = t ? (t.conns ?? []) : [c.conn];
  const on = ids.map(conn).find((x: any) => x?.on);
  if (on) return `<div class="fc cn done">${cAv(on, 26)}<div class="grow"><b>${esc(on.name)} is connected</b><span>${esc(on.account || '')}</span></div><span class="chip c-green">Connected</span></div>`;
  const key = c.task ?? c.conn;
  const pick = S.connPick[key] ?? ids[0];
  const d = cdef(pick);
  if (!d) return '';
  const tabs = ids.length > 1 ? `<div class="cn-tabs">${ids.map((id) => `<button class="mk-cat ${id === pick ? 'on' : ''}" data-act="connPick" data-arg="${esc(key)}|${esc(id)}">${esc(cdef(id)?.name ?? id)}</button>`).join('')}</div>` : '';
  const busy = S.connBusy === pick || (d.kind === 'chrome' && t?.run && runLive(t.run));
  const form = d.kind === 'key'
    ? `<form class="cn-f" data-form="key" data-conn="${esc(d.id)}" data-task="${esc(t?.id ?? '')}"><input class="in" type="password" name="key" placeholder="${esc(d.hint ?? 'Paste the key')}" autocomplete="off" spellcheck="false" aria-label="${esc(d.name)} key"><button class="btn primary sm" type="submit" ${busy ? 'disabled' : ''}>${busy ? 'Checking…' : 'Connect'}</button></form>
       <p class="cn-note">${icon('lock', 12)} The key goes straight to FlashForward on this computer and is checked with ${esc(d.name)}. It isn’t put in this chat, sent to Claude, or shown again.</p>`
    : `<form class="cn-f" data-form="ig" data-task="${esc(t?.id ?? '')}"><input class="in" name="handle" placeholder="your_handle" autocomplete="off" spellcheck="false" aria-label="Your Instagram handle"><button class="btn primary sm" type="submit" ${busy ? 'disabled' : ''}>${busy ? 'Checking…' : 'Check in Chrome'}</button></form>`;
  const run = d.kind === 'chrome' && t?.run ? runCard({ run: t.run, kind: 'chrome', title: 'Opening your Instagram in Chrome' }) : '';
  return `<div class="fc cn">${tabs}<div class="cn-h">${cAv(conn(d.id) ?? { id: d.id, name: d.name }, 26)}<div class="grow"><b>${esc(d.name)}</b><span>${esc(d.what)}</span></div></div>
    <ol class="cn-steps">${d.steps.map((s: string) => `<li>${esc(s)}</li>`).join('')}</ol>
    ${d.link ? `<a class="btn sm" href="${esc(d.link)}" target="_blank" rel="noopener">${icon('link', 12)} Open ${esc(new URL(d.link).host)}</a>` : ''}
    ${form}${S.connErr[pick] ? `<div class="cn-err">${icon('alert', 13)} ${esc(S.connErr[pick])}</div>` : ''}${run}</div>`;
}
/** A connector's task finished: say so in its chat (if it's the one open) and offer the next task. */
export function connected(t: any, text: string) {
  if (!t) return;
  if (t.chat && t.chat === S.chatId) doneTask(t, text.replace(/\*\*/g, ''), text);
  else { t.status = 'done'; t.note = text.replace(/\*\*/g, ''); }
}
export async function submitKey(id: string, key: string, taskId: string) {
  const d = cdef(id);
  if (!key || !d) return;
  S.connBusy = id; S.connErr[id] = ''; render();
  try {
    const r = await api.connectKey(id, key);
    const t = S.tasks.find((x: any) => x.id === taskId) ?? connTask(id);
    const open = t && t.status !== 'done';
    await refresh();
    toast(`${esc(d.name)} connected.`, 'link');
    if (open) connected(t, `Connected **${esc(d.name)}** (${esc(r.account)}). Posts get AI pictures from now on.`);
  } catch (e: any) { S.connErr[id] = e.message; }
  finally { S.connBusy = ''; render(); }
}
export async function submitIg(handle: string, taskId: string) {
  if (!handle) return;
  const t = S.tasks.find((x: any) => x.id === taskId) ?? connTask('instagram');
  S.connBusy = 'instagram'; S.connErr.instagram = ''; render();
  try {
    const { run } = await api.checkInstagram(handle);
    if (t) { saveTask(t, { run }); watchIg(t, run); } else watchRun(run, () => refresh().then(render));
  } catch (e: any) { S.connErr.instagram = e.message; }
  finally { S.connBusy = ''; render(); }
}
export function watchIg(t: any, run: number) {
  watchRun(run, async (r) => {
    const open = t && t.status !== 'done';
    await refresh();
    if (r.status === 'done') { toast('Instagram connected.', 'link'); if (open) connected(t, `${esc(r.summary)}. Flash studies your competitors’ posts once a week from now on.`); }
    else if (r.status !== 'skipped') S.connErr.instagram = r.error || 'It didn’t work.';
    render();
  });
}
export function connectStep(t: any, raw: string) {
  // "It's done" (app 1.7.0): the same as everywhere, a check of whether it's connected now, proposed first. The key
  // itself only ever goes in the card's box.
  if (/^(it.s |i.ve |i have )?(done|connected|added it|sorted)/i.test(raw.trim())) {
    const c = S.chats.find((x: any) => x.id === t.chat);
    if (c) { void proposeIn(c, [{ do: 'check' }], 'Check whether it’s connected now, and close this task if it is'); return; }
  }
  void ask(chat());
}
/** Go to the setup task for a connector (or a chat with its setup card when there's no task for it). */
export function connectTo(id: string) {
  // A module that connects it in its own Flash task (SEO & AEO's "Connect Google") takes you there.
  const own = S.tasks.find((x: any) => x.flow !== 'connect' && (x.conns ?? []).includes(id));
  if (own) { go(`#/task/${own.id}`); return; }
  const t = connTask(id) ?? S.tasks.find((x: any) => x.flow === 'connect' && (x.conns ?? []).includes(id));
  if (t && t.status !== 'done') { S.connPick[t.id] = id; go(`#/task/${t.id}`); return; }
  const d = cdef(id);
  if (!d) { toast(`Connecting ${esc(conn(id)?.name ?? id)} isn’t built yet. It arrives with the tool that uses it.`, 'link'); return; }
  const c = newChat(`Connect ${d.name}`, [{ from: 'flash', time: clock(), text: `**Connect ${esc(d.name)}**\n\n${esc(d.what)}`, card: { type: 'connect', conn: id } }]);
  go(`#/flash/${c.id}`);
}
