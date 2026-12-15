/* eslint-disable @typescript-eslint/no-explicit-any */
import * as D from '../data.ts';
import * as api from '../api.ts';
import { section } from './actions.ts';
import { drainQueue, liveEnd, liveEvent, liveStart, liveSteps, push } from './flash.ts';
import { S, bizName, render, toast } from './store.ts';
import type { Msg } from './store.ts';
import { doneTask, refresh, saveTask, soon, tpush, watchRun } from './tasks.ts';
import { clock, clone, esc, rid } from './util.ts';
// ---------------------------------------------------------------- task: Create your business profile
// An interview with the owner's agent CLI (src/profile.ts): each answer goes to the server, the agent saves and
// corrects facts in Your business and asks the next question. A website, if the owner gives one, is read first
// (step business.read_site), showing each page as it goes. At the end Flash asks what marketing must include and must
// keep out (Must include, Never say), then the owner reviews the profile and confirms it.
export const PROF_SECS = D.PROFILE_SECTIONS.filter((x) => x.id !== 'competitors');
export const secName = (id: string) => D.PROFILE_SECTIONS.find((x) => x.id === id)?.name ?? id;
export const profTask = () => S.tasks.find((x: any) => x.flow === 'profile' && x.status !== 'done') ?? S.tasks.find((x: any) => x.flow === 'profile');
export const profChat = () => !!S.prof && profTask()?.chat === S.chatId;
export const readRun = () => (S.prof?.phase === 'read' && S.prof.run ? S.runs[S.prof.run] : null);
export const siteHost = (u: string) => u.trim().replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/[/?#].*$/, '').toLowerCase();
export const ago = (ms: number) => { const sec = Math.max(0, Math.round(ms / 1000)); return sec < 60 ? `${sec}s` : `${Math.floor(sec / 60)}m ${String(sec % 60).padStart(2, '0')}s`; };
export const pathOf = (u: string) => { try { return new URL(u).pathname.replace(/\/$/, '') || '/'; } catch { return u; } };
export const pf = (text: string, extra: Partial<Msg> = {}) => tpush(profTask(), { from: 'flash', time: clock(), text, ...extra });
/** Chats waiting for the agent's answer (one turn at a time per chat). */
export const profileBusy = new Set<string>();
/** The interview turn in flight, so Stop (or Esc) can end it (app 1.16.2). */
let profCtl: AbortController | null = null;
export function stopProfileTurn() { profCtl?.abort(); }
const profileRequirements = {
  include: { section: 'must', q: 'Are there any facts FlashForward must include in your marketing?' },
  exclude: { section: 'never', q: 'Are there any facts FlashForward must keep out of your marketing?' },
} as const;
type ProfileRequirement = keyof typeof profileRequirements;
export const requirementPhase = (phase: string): phase is ProfileRequirement => phase === 'include' || phase === 'exclude';

/** The profile beside the chat: what Flash finds while it reads, then Your business itself. */
export function profSecs() {
  const live = readRun()?.output?.facts as any[] | undefined;
  return PROF_SECS.map((d) => ({ ...d, facts: live ? live.filter((f) => f.section === d.id) : (S.biz.find((s: any) => s.id === d.id)?.facts ?? []) }));
}
export const facts = () => profSecs().flatMap((x: any) => x.facts);

export function saveProf() {
  const t = profTask(); const P = S.prof;
  if (!t || !P) return;
  saveTask(t, { prof: { phase: P.phase, run: P.run, url: P.url, qs: P.qs, qi: P.qi, files: P.files, requirements: P.requirements ?? {}, retry: P.retry ?? null } });
}
export function profOpen() {
  S.prof = { phase: 'site', run: 0, url: '', qs: [], qi: 0, files: [] };
  const site = S.business?.site;
  if (site) {
    pf(`Let’s create the profile for **${esc(bizName())}**. I’ll **read ${esc(site)} first** and fill in everything I can, then ask you only about what it doesn’t say.`);
    void startRead(`https://${site}`);
    return;
  }
  void profTurn(profTask(), 'start');
}
/** Back in a profile chat after a reload, or from another page. */
export function profRestore(t: any) {
  S.prof = { phase: 'site', run: 0, url: '', qs: [], qi: 0, files: [], ...clone(t.prof ?? {}) };
  if (S.prof.phase === 'read') { if (S.prof.run) watchRun(S.prof.run, afterRead); else S.prof.phase = 'site'; }
  const P = S.prof;
  const msgs: Msg[] = S.chats.find((c: any) => c.id === t.chat)?.msgs ?? [];
  if (t.status !== 'done' && P.phase === 'review' && (!P.requirements?.include || !P.requirements?.exclude)) review('');
  // A profile started before the interview (it asked "What’s your website?" and waited): the interview takes over.
  if (t.status !== 'done' && P.phase === 'site' && !P.url && !P.qs.length && !P.retry && (msgs.length === 1 || oldOpening(msgs))) void profTurn(t, 'start');
}
const oldOpening = (msgs: Msg[]) => msgs.length === 2 && msgs[0]?.card?.type === 'task' && msgs[1]?.from === 'flash' && !!msgs[1].text?.endsWith('\n\nWhat’s your website?');

export async function startRead(url: string) {
  const P = S.prof;
  const host = siteHost(url);
  try {
    const { run } = await api.read(url);
    if (S.prof !== P) return;
    Object.assign(P, { phase: 'read', run, url });
    S.business.site = host;
    const row = S.businesses.find((b: any) => b.id === S.business.id); if (row) row.site = host;
    saveProf();
    pf(`On it. I’m reading **${esc(host)}**. It usually takes about a minute. You can leave this page: I keep going and tell you when I’m done.`,
      { card: { type: 'run', run, kind: 'site', title: `Reading ${host}` }, chips: ['Stop'] });
    watchRun(run, afterRead);
  } catch (e: any) {
    pf(`I couldn’t start reading: ${esc(e.message)}`, { chips: ['We don’t have a website'] });
  }
  render();
}

export async function afterRead(r: any) {
  const P = S.prof;
  if (!P || P.run !== r.id || P.phase !== 'read') return;
  const t = profTask();
  const out = r.output ?? {};
  const host = out.host || siteHost(P.url);
  const n = out.facts?.length ?? 0;
  await refresh();
  if (S.prof !== P || P.phase !== 'read') return;
  if (!n) {
    P.phase = 'site'; saveProf();
    pf(r.status === 'skipped' ? 'Stopped before I found anything. Want me to try again, or read a different website?' : `Something went wrong while reading ${esc(host)}: ${esc(r.error || 'Flash found nothing.')}`,
      { chips: ['Try again', 'Try another website', 'We don’t have a website'] });
    render(); return;
  }
  P.phase = 'ask';
  const secs = profSecs();
  const guesses = secs.reduce((k: number, x: any) => k + x.facts.filter((f: any) => f.guess).length, 0);
  const empty = secs.filter((x: any) => !x.facts.length).map((x: any) => x.name);
  const pages = (out.items ?? []).filter((x: any) => x.k === 'row' && x.status === 'ok').length;
  const lead = r.status === 'skipped' ? `Stopped. I kept the **${n} facts** I’d found.`
    : `Done reading **${esc(host)}**: ${pages} page${pages === 1 ? '' : 's'} in ${ago(r.ms ?? 0)}. I filled in **${n} facts** across ${secs.length - empty.length} of ${secs.length} sections${guesses ? `; ${guesses} are guesses, marked in yellow` : ''}.`;
  const gaps = empty.length && r.status !== 'skipped' ? `\n\nNothing on the site about: ${empty.join(', ')}.` : '';
  const rivals = S.tasks.some((x: any) => x.flow === 'competitors' && x.status !== 'done') ? '\n\nMeanwhile I’ve started looking for your competitors on the web. That’s your next Flash task.' : '';
  tpush(t, { from: 'did', text: `Your business · ${n} facts from ${host}` });
  pf(`${lead}${gaps}${rivals}`, { card: { type: 'profile' } });
  saveProf();
  if (!profChat() && t) toast(`Flash finished reading ${esc(host)}. <a href="#/task/${t.id}">See what it found</a>`, 'book');
  void profTurn(t, 'after-read');
}

function profileInput(t: any, P: any, phase: string, action: api.ProfileAction, message: string, question?: string) {
  const history = S.chats.find((c: any) => c.id === t.chat)?.msgs ?? [];
  return {
    task: t.id, phase, action, message, question,
    history: history.filter((m: Msg) => m.text && (m.from === 'you' || m.from === 'flash')).slice(-40).map((m: Msg) => ({ from: m.from, text: m.text ?? '' })),
    deferred: P.qs.filter((q: any) => ['later', 'skipped'].includes(q.done)).map((q: any) => q.q),
  };
}
function useProfileFacts(result: api.ProfileTurn) {
  if (!result.biz) return;
  S.biz = result.biz;
  api.rebase(S);
}
const questionContext = (q: any) => (q?.fact ? `${q.q} (Fact to confirm: ${q.fact})` : q?.q);

/** One turn of the interview: send what the owner said (or did), show the agent's reply and its next question. */
export async function profTurn(t: any, action: api.ProfileAction, message = '') {
  const P = S.prof;
  if (!t || !P || profileBusy.has(t.chat)) return;
  const q = P.qs[P.qi];
  const phase = P.phase;
  profileBusy.add(t.chat);
  const here = t.chat === S.chatId;
  if (here) liveStart(); else render();
  try {
    const input = profileInput(t, P, phase, action, message, questionContext(q));
    if (q && (action === 'later' || action === 'skip')) input.deferred.push(q.q);
    const ctl = profCtl = new AbortController();
    let result: api.ProfileTurn;
    try { result = await api.profileTurnLive(input, (e) => { if (here && S.chatId === t.chat) liveEvent(e); }, ctl.signal); }
    finally { if (profCtl === ctl) profCtl = null; }
    const kept = here ? liveSteps() : {};
    if (here) liveEnd();
    if (S.prof !== P) return;
    const msgs: Msg[] = S.chats.find((c: any) => c.id === t.chat)?.msgs ?? [];
    if (action === 'start' && oldOpening(msgs)) msgs.pop();
    useProfileFacts(result);
    P.retry = null;
    if (q && !q.done) {
      if (action === 'later') q.done = 'later';
      else if (action === 'skip') q.done = 'skipped';
      else if (action === 'answer' && result.resolved) q.done = 'answered';
      else if (result.question || result.website || result.ready) q.done = 'followup';
    }
    P.qs.splice(P.qi + 1);
    if (action === 'later') tpush(t, { from: 'did', text: 'Saved for later · Your business' });
    // What really changed, from the tools' receipts (app 1.16.2): one line each, never the agent's own account.
    for (const line of (result.receipts ?? []).slice(0, 12)) tpush(t, { from: 'did', text: line });
    if ((result.receipts?.length ?? 0) > 12) tpush(t, { from: 'did', text: `…and ${result.receipts!.length - 12} more changes in Your business` });
    if (requirementPhase(phase)) {
      if (result.resolved) { (P.requirements ??= {})[phase] = true; review(result.reply); }
      else { if (q) q.done = 'followup'; askRequirement(phase, result.reply, result.question?.q); }
    } else if (result.website) {
      if (result.reply) pf(result.reply);
      await startRead(result.website);
    } else if (result.ready || (phase === 'review' && !result.question)) {
      review(result.reply);
    } else if (result.question) {
      P.qi = P.qs.push(result.question) - 1;
      P.phase = result.question.type === 'website' ? 'site' : 'ask';
      // Answers to pick from (app 1.16.2), then the usual ways out; the owner can still type their own.
      const chips = result.question.type === 'website' ? ['We don’t have a website'] : [...(result.question.options ?? []), 'Skip', 'Ask me later'];
      pf([result.reply, result.question.q].filter(Boolean).join('\n\n'), { card: { type: 'pq', i: P.qi }, chips, ...kept });
    }
    saveProf();
  } catch (e: any) {
    if (S.prof !== P) return;
    P.retry = { action, message };
    if (e?.name === 'AbortError') pf('Stopped. Anything I had already saved stays. Send your answer again whenever you like.', { chips: ['Retry last message'] });
    else pf(`I couldn’t continue the conversation: ${esc(e.message)}`, { chips: ['Retry last message'] });
    saveProf();
  } finally {
    if (here && S.fl.live) liveEnd();
    profileBusy.delete(t.chat);
    render();
    drainQueue();
  }
}

// A file you drop while answering is read straight away (a few seconds), streamed from the server.
export let runCtl: AbortController | null = null;
export async function stream(path: string, body: any, run: any, on: (e: any) => void) {
  runCtl = new AbortController();
  try {
    const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: runCtl.signal });
    if (!res.ok || !res.body) throw new Error(`The server answered ${res.status}.`);
    const rd = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { done, value } = await rd.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (line) { try { on(JSON.parse(line)); } catch { /* skip a broken line */ } }
      }
      soon();
    }
  } catch (e: any) {
    if (run.status !== 'stopped') { run.status = 'err'; run.err = e instanceof TypeError ? 'I can’t reach FlashForward. Is `npm start` still running?' : String(e?.message ?? e); }
  } finally {
    runCtl = null;
    if (run.status === 'run') run.status = run.err ? 'err' : 'ok';
    run.ms = Date.now() - run.t0;
  }
}

export async function readFile(file: File) {
  const P = S.prof;
  const t = profTask();
  if (!P || !t || profileBusy.has(t.chat)) return;
  const q = P.qs[P.qi];
  if (file.size > 15e6) { push({ from: 'flash', time: clock(), text: 'That file is over 15 MB. Try a smaller one, or a screenshot of the page that matters.' }); render(); return; }
  const b64: string = await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] ?? ''); r.readAsDataURL(file); });
  push({ from: 'you', text: '', card: { type: 'file', name: file.name, size: file.size } });
  P.files.push(file.name);
  const run = { id: rid('f'), kind: 'file', title: `Reading ${file.name}`, items: [] as any[], status: 'run', count: 0, t0: Date.now(), ms: 0, err: '' };
  const extracted: string[] = [];
  S.fileRuns[run.id] = run;
  push({ from: 'flash', time: clock(), text: `Reading **${esc(file.name)}**…`, card: { type: 'run', id: run.id }, chips: [] });
  render();
  await stream('/file', { name: file.name, b64, question: q?.q ?? '', section: q?.section ?? 'sell' }, run, (e) => {
    if (e.t === 'note') run.items.push({ k: 'note', text: e.text });
    if (e.t === 'row') { const r = run.items.find((x: any) => x.id === e.id); if (r) r.status = e.status; else run.items.push({ k: 'row', id: e.id, label: e.label, target: e.target, tool: e.tool, status: e.status }); }
    if (e.t === 'fact' && S.prof === P) {
      section(e.section).facts.push({ text: e.text, src: file.name, guess: e.confidence === 'guess' });
      extracted.push(`${e.section}: ${e.text}`);
      run.count++;
    }
    if (e.t === 'error') run.err = e.msg;
  });
  if (S.prof !== P) return;
  if (run.status === 'err' && !run.count) tpush(t, { from: 'flash', time: clock(), text: `Something went wrong while reading it: ${esc(run.err)}`, chips: ['Skip', 'Ask me later'] });
  else {
    if (q && run.count) q.done = 'file';
    tpush(t, { from: 'did', text: `Your business · ${run.count} facts from ${file.name}` });
    await profTurn(t, 'after-file', extracted.join('\n'));
  }
  render();
}

function askRequirement(phase: ProfileRequirement, reply = '', question: string = profileRequirements[phase].q) {
  const P = S.prof;
  P.phase = phase;
  P.qi = P.qs.push({ ...profileRequirements[phase], q: question, type: 'text', done: '' }) - 1;
  pf([reply, question].filter(Boolean).join('\n\n'), { card: { type: 'pq', i: P.qi }, chips: ['None'] });
  saveProf();
}

export function review(reply: string) {
  const P = S.prof;
  const missing = (['include', 'exclude'] as const).find((key) => !P.requirements?.[key]);
  if (missing) { askRequirement(missing, reply); return; }
  P.phase = 'review';
  const all = facts();
  const guesses = all.filter((x: any) => x.guess).length;
  const later = P.qs.filter((q: any) => q.done === 'later').length;
  const summary = `Your profile has **${all.length} facts**${guesses ? `, including ${guesses} guess${guesses === 1 ? '' : 'es'} you can check` : ''}.${later ? ` ${later} question${later === 1 ? ' is' : 's are'} saved for later on Your business.` : ''}`;
  const request = 'Check the facts in the profile beside this chat, including Must include and Never say. Confirm them, or tell me what to add, change or remove. You can also open Your business to see the full list.';
  pf([reply, summary, request].filter(Boolean).join('\n\n'), { card: { type: 'profile' }, chips: ['Confirm facts', 'Open Your business'] });
  saveProf();
}

export async function finishProfile(t: any) {
  const P = S.prof;
  if (!P.requirements?.include || !P.requirements?.exclude) { review(''); return; }
  if (profileBusy.has(t.chat)) return;
  // The guesses the owner saw become confirmed facts.
  const guesses = profSecs().flatMap((s) => s.facts.filter((f: any) => f.guess).map((f: any) => ({ section: s.id, text: f.text, src: f.src ?? '' })));
  profileBusy.add(t.chat);
  render();
  try {
    const confirmed = await api.confirmProfile(t.id, guesses);
    if (S.prof !== P) return;
    S.biz = confirmed.biz;
    api.rebase(S);
  } catch (e: any) {
    if (S.prof === P) review(esc(e.message));
    return;
  } finally {
    profileBusy.delete(t.chat);
    render();
  }
  S.prof.phase = 'done';
  saveProf();
  // No website read means no competitor search yet: start it now.
  if (!S.tasks.some((x: any) => x.flow === 'competitors')) { try { await api.startCompetitors(); } catch { /* shown in Activity */ } await refresh(); }
  doneTask(t, `${facts().length} facts${S.prof.url ? ` from ${siteHost(S.prof.url)}` : ''}${S.prof.files.length ? ` and ${S.prof.files.length} file${S.prof.files.length === 1 ? '' : 's'}` : ''}.`,
    `Saved. **${esc(bizName())}** is set up. Fix anything on Your business and the next draft gets it right.`, { type: 'link', href: '#/business', label: 'Open Your business' });
  render();
}

export function profStep(t: any, raw: string) {
  if (!S.prof) profRestore(t);
  const P = S.prof;
  const x = raw.toLowerCase().trim();
  const f = (text: string, extra: Partial<Msg> = {}) => push({ from: 'flash', time: clock(), text, ...extra });
  if (x === 'open your business') { location.hash = '#/business'; return; }
  if (profileBusy.has(t.chat)) { f('One moment: I’m still thinking about your last answer.'); return; }
  if (x === 'retry last message' && P.retry) { void profTurn(t, P.retry.action, P.retry.message); return; }
  if (P.phase === 'read') {
    if (x === 'stop') { void api.stopRun(P.run); f('Stopping. I’ll keep what I’ve found so far.'); return; }
    f('I’m still reading. I’ll ask my questions when I’m done, or say **stop** to stop here.', { chips: ['Stop'] });
    return;
  }
  if (P.phase === 'site' && x === 'try again' && P.url) { void startRead(P.url); return; }
  if (P.phase === 'review' && ['confirm facts', 'looks right'].includes(x)) { void finishProfile(t); return; }
  if (requirementPhase(P.phase)) {
    if (x === 'none') {
      const q = P.qs[P.qi];
      if (q) q.done = 'answered';
      (P.requirements ??= {})[P.phase] = true;
      review('');
    } else void profTurn(t, 'answer', raw);
    return;
  }
  if (Object.values(S.fileRuns).some((r: any) => r.status === 'run')) { f('Still reading your file. One moment.'); return; }
  void profTurn(t, x === 'skip' ? 'skip' : x === 'ask me later' ? 'later' : 'answer', raw);
}

/** A question saved for later, answered on Your business: the interview's agent saves the answer as facts. */
export async function answerDeferred(index: number, text: string) {
  const t = profTask();
  const P = t?.prof;
  const q = P?.qs?.[index];
  if (!q || !text.trim() || profileBusy.has(t.chat)) return;
  const bid = api.businessId();
  profileBusy.add(t.chat);
  render();
  try {
    const result = await api.profileTurn(profileInput(t, P, 'deferred', 'answer', text.trim(), questionContext(q)));
    if (bid !== api.businessId()) return;
    useProfileFacts(result);
    if (result.resolved) {
      q.done = 'answered';
      if (S.prof?.qs?.[index]) S.prof.qs[index].done = 'answered';
      saveTask(t, { prof: P });
    }
    toast(esc([result.reply, result.resolved ? '' : result.question?.q].filter(Boolean).join(' ') || 'Saved.'), 'book');
  } catch (e: any) {
    if (bid === api.businessId()) toast(esc(e.message), 'alert');
  } finally {
    profileBusy.delete(t.chat);
    render();
  }
}
