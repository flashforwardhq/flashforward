/* eslint-disable @typescript-eslint/no-explicit-any */
import * as api from '../api.ts';
import { ask, push } from './flash.ts';
import { siteHost } from './profile.ts';
import { S, bizName, chat, render, toast } from './store.ts';
import type { Msg } from './store.ts';
import { doneTask, refresh, saveTask, tpush, watchRun } from './tasks.ts';
import { clock, esc } from './util.ts';
import { startFirstWork } from './first-work.ts';
// ---------------------------------------------------------------- task: Find your competitors
// Starts once the profile exists. Flash searches the web (step business.find_competitors) and saves each
// competitor as it finds one; you remove the wrong ones, add any it missed, and tap Done to keep the list.
export const rivalTask = () => S.tasks.find((x: any) => x.flow === 'competitors');
export const rivalsOn = () => S.rivals.filter((r: any) => r.status !== 'dropped');
export const rf = (t: any, text: string, extra: Partial<Msg> = {}) => tpush(t, { from: 'flash', time: clock(), text, ...extra });

export function rivalsOpen(t: any) {
  rf(t, `Let’s find the businesses your buyers compare **${esc(bizName())}** with. I’m searching the web for products like yours, in your market, at similar prices.`,
    { card: { type: 'run', run: t.run, kind: 'search', title: 'Searching the web' }, chips: ['Stop'] });
  saveTask(t, { riv: { phase: 'search', run: t.run } });
  watchRun(t.run, (r) => void rivalsDone(t, r));
}
export function rivalsRestore(t: any) {
  if (t.riv?.phase === 'search' && t.riv.run) watchRun(t.riv.run, (r) => void rivalsDone(t, r));
}
export async function rivalsDone(t: any, r: any) {
  if (t.riv?.phase !== 'search' || t.riv.run !== r.id) return;
  await refresh();
  const found = S.rivals.filter((x: any) => x.status === 'found').length;
  saveTask(t, { riv: { phase: 'review', run: r.id } });
  if (found) {
    rf(t, `I found **${found} competitor${found === 1 ? '' : 's'}**${r.status === 'skipped' ? ' before you stopped me' : ''}. Remove any that aren’t really competitors and add any I missed, then tap **Done**.`,
      { card: { type: 'rivals' }, chips: ['Done', 'Search again', 'Skip for now'] });
  } else {
    rf(t, r.status === 'failed' ? `The search didn’t work: ${esc(r.error || 'no answer from Claude')}. Add the ones you know below, or let me try again.`
      : 'I couldn’t find competitors I’m sure about. Add the ones you know below, or let me search again.', { card: { type: 'rivals' }, chips: ['Search again', 'Skip for now'] });
  }
  if (S.chatId !== t.chat) toast(`Flash found ${found} competitor${found === 1 ? '' : 's'}. <a href="#/task/${t.id}">Review them</a>`, 'eye');
  render();
}
export async function rivalsSearch(t: any) {
  try {
    const { run } = await api.findCompetitors();
    saveTask(t, { run, riv: { phase: 'search', run } });
    rf(t, 'Searching again. I’ll skip the ones already on the list.', { card: { type: 'run', run, kind: 'search', title: 'Searching the web' }, chips: ['Stop'] });
    watchRun(run, (r) => void rivalsDone(t, r));
  } catch (e: any) { toast(`Couldn’t start the search: ${esc(e.message)}`, 'alert'); }
  render();
}
export async function rivalsKeep(t: any) {
  try { await api.keepFound(); } catch (e: any) { toast(`Couldn’t save: ${esc(e.message)}`, 'alert'); return; }
  for (const r of S.rivals) if (r.status === 'found') r.status = 'kept';
  const n = rivalsOn().length;
  saveTask(t, { riv: { ...t.riv, phase: 'done' } });
  doneTask(t, `${n} competitor${n === 1 ? '' : 's'}.`, `Saved **${n} competitor${n === 1 ? '' : 's'}**. Once Social posts is ready, Flash studies what they post and what works for them, and learns from it without copying.`,
    { type: 'link', href: '#/competitors', label: 'Open Competitors' });
  render();
  void startFirstWork(t);
}

/** Add a competitor from a name, a website or an @handle. */
export async function addRival(raw: { name?: string; site?: string; instagram?: string }, t?: any) {
  let name = (raw.name ?? '').trim(); let site = (raw.site ?? '').trim(); let instagram = (raw.instagram ?? '').trim();
  if (/^@\w/.test(name) && !instagram) { instagram = name.slice(1); name = instagram; }
  else if (/^(https?:\/\/)?[\w-]+(\.[\w-]+)+(\/\S*)?$/i.test(name) && !site) { site = siteHost(name); name = site.split('.')[0].replace(/^\w/, (c) => c.toUpperCase()); }
  if (!name) return;
  try {
    const { id } = await api.addCompetitor({ name, site, instagram });
    S.rivals.push({ id, name, site: siteHost(site), instagram: instagram.replace(/^@/, ''), why: '', status: 'added' });
    if (t) tpush(t, { from: 'did', text: `Competitors · added ${name}` }); else toast(`Added ${esc(name)}.`, 'plus');
  } catch (e: any) { toast(esc(e.message), 'alert'); }
  render();
}

export function rivalsStep(t: any, raw: string) {
  const x = raw.toLowerCase().trim();
  const f = (text: string, extra: Partial<Msg> = {}) => push({ from: 'flash', time: clock(), text, ...extra });
  if (t.riv?.phase === 'search') {
    if (/^stop/.test(x)) { void api.stopRun(t.riv.run); f('Stopping. I’ll keep the ones I’ve found.'); return; }
    f('I’m still searching. I’ll show you what I found when I’m done, or say **stop** to stop here.', { chips: ['Stop'] });
    return;
  }
  // The chips act at once (pressing one is the owner's yes). Typed words go to Flash (app 1.7.0), which proposes: add
  // the competitors they name, keep the list, or skip it, and it runs once they say yes. A website typed here used to
  // be added at once, and "done…" or "skip…" anywhere at the start acted.
  const s = raw.trim();
  if (s === 'Done') { void rivalsKeep(t); return; }
  if (s === 'Skip for now') { doneTask(t, 'Skipped.', 'Skipped. My suggestions stay on the Competitors page, so you can review them any time.', { type: 'link', href: '#/competitors', label: 'Open Competitors' }); void startFirstWork(t); return; }
  if (s === 'Search again') { void rivalsSearch(t); return; }
  void ask(chat());
}
