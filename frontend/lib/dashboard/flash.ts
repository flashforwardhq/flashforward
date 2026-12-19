/* eslint-disable @typescript-eslint/no-explicit-any */
import { icon } from '../icons.ts';
import * as D from '../data.ts';
import * as api from '../api.ts';
import { MODULES } from '../modules/index.ts';
import { KEYLIKE, cdef, connectCard, submitKey } from './connect.ts';
import { profChat, readFile as readProfileFile, stopProfileTurn } from './profile.ts';
import { pageKey, pageName } from './routing.ts';
import { fileCard, pqCard, profSumCard } from './runs.ts';
import { S, chat, openTasks, render, toast } from './store.ts';
import type { Msg } from './store.ts';
import { helpers, nextCardHTML, nextTask, refresh, startTask, taskStep, watchRun } from './tasks.ts';
import { clock, esc } from './util.ts';
import { confirmProposal, declineProposal, doCard, proposalCard, subjectOf, subjectRef } from './ready-chat.ts';
import { openProposalOf, takeProposal, yesNo } from '../ready-kinds.ts';
// ---------------------------------------------------------------- flash: messages and cards
/** Claude Code asked to run something (a Flash task's working chat): the exact command, and Allow / Deny. */
export function permitHTML(p: any): string {
  const inp = p.input ?? {};
  const cmd = p.tool === 'Bash' ? String(inp.command ?? '') : `${p.tool} ${String(inp.file_path ?? inp.path ?? '')}`.trim();
  const what = p.tool === 'Bash' ? String(inp.description ?? '') : p.tool === 'Edit' || p.tool === 'Write' ? `Change ${String(inp.file_path ?? 'a file').split('/').slice(-2).join('/')}` : '';
  const st: Record<string, [string, string]> = { allowed: ['Allowed', 'ok'], denied: ['Denied', 'no'], expired: ['Not run: no answer in time', 'no'] };
  const done = st[p.status];
  return `<div class="fc permit ${done ? `pm-${done[1]}` : 'pm-wait'}"><div class="pm-h">${icon(done ? (done[1] === 'ok' ? 'check' : 'x') : 'alert', 14)}<b>${done ? esc(done[0]) : 'Flash wants to run this'}</b></div>
    ${what ? `<p class="pm-what">${esc(what)}</p>` : ''}<pre class="pm-cmd">${esc(cmd.slice(0, 1200))}</pre>
    ${done ? (p.note && p.status === 'denied' ? `<p class="pm-note">“${esc(p.note)}”</p>` : '') : `<div class="pm-acts"><button class="btn sm primary" data-act="permitAnswer" data-arg="${p.id}:1">${icon('check', 13)} Allow</button><button class="btn sm" data-act="permitAnswer" data-arg="${p.id}:0">Deny</button><span class="muted sm-t">or type yes / no</span></div>`}</div>`;
}
/** The cards React doesn't draw itself (frontend/screens/flash): Allow / Deny, connecting a service, the profile's
 *  questions and summary, a file, and modules' cards. */
export function cardHTML(c: any): string {
  if (c.type === 'permit') return permitHTML(c.permit);
  if (c.type === 'connect') return connectCard(c);
  if (c.type === 'pq') return pqCard(c);
  if (c.type === 'profile') return profSumCard();
  if (c.type === 'file') return fileCard(c);
  if (c.type === 'do') return doCard(c);
  if (c.type === 'next') return nextCardHTML(c);
  if (c.type === 'mod') return MODULES[c.mod]?.cards?.[c.card]?.(c, { S, data: S.mods[c.mod], h: helpers() }) ?? '';
  return '';
}

export function suggestions(): string[] {
  // A proposal waiting for the owner's yes: its own Yes / No, nothing else.
  if (openProposalOf(S.fl.msgs)) return [];
  const last = [...S.fl.msgs].reverse().find((m: Msg) => m.from !== 'did');
  if (last?.from === 'flash' && last.chips) return last.chips;
  if (profChat()) return [];
  // A task's chat, or a chat about an approval: about that, so no general page suggestions.
  if (S.tasks.some((x: any) => x.chat === S.chatId) || subjectOf(chat())) return [];
  return D.SUGGEST[pageKey()] ?? D.SUGGEST.home;
}

// ---------------------------------------------------------------- flash: behaviour
export function push(...msgs: Msg[]) { S.fl.msgs.push(...msgs); S.fl.stick = true; }
export const WORK_FLOWS = new Set(['seo_unblock', 'seo_deploy']);
export async function answerPermit(id: number, allow: boolean, note = '') {
  try { const r = await api.permit(id, allow, note); for (const c of S.chats) for (const m of c.msgs) if (m.card?.type === 'permit' && m.card.permit.id === id) m.card.permit = r.permit; }
  catch (e: any) { toast(e.message, 'alert'); }
  render();
}
/** The composer's draft is sent: forget it for this chat. */
export function clearDraft() {
  S.fl.draft = '';
  if (S.drafts && S.chatId in S.drafts) { delete S.drafts[S.chatId]; saveDrafts(); }
}
export function saveDrafts() { try { localStorage.setItem('ff-drafts', JSON.stringify(S.drafts ?? {})); } catch { /* private mode */ } }

/** Files attached in the composer (app 1.16.2): in the business profile they're read for facts as before; in any other
 *  chat they're kept with the chat, and Flash can read them in this turn and every later one. */
async function sendFiles(files: File[], text: string) {
  if (profChat()) {
    for (const f of files) await readProfileFile(f);
    if (text) say(text);
    return;
  }
  const c = chat();
  if (!c) return;
  const sent: string[] = [];
  for (const f of files) {
    if (f.size > 15e6) { push({ from: 'flash', time: clock(), text: `**${esc(f.name)}** is over 15 MB, so I didn’t attach it. Try a smaller file or a screenshot.` }); continue; }
    try {
      const b64: string = await new Promise((ok, fail) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] ?? ''); r.onerror = () => fail(r.error); r.readAsDataURL(f); });
      const r = await api.chatFile(c.id, f.name, b64);
      push({ from: 'you', text: '', card: { type: 'file', name: r.name, size: r.size } });
      sent.push(r.name);
    } catch (e: any) { push({ from: 'flash', time: clock(), text: `I couldn’t attach **${esc(f.name)}**: ${esc(e.message)}` }); }
    render();
  }
  if (text || sent.length) say(text || `I attached ${sent.join(', ')}.`);
}
export function attach(list: FileList | File[] | null | undefined) {
  const files = [...(list ?? [])];
  if (!files.length) return;
  S.fl.att = [...(S.fl.att ?? []), ...files].slice(0, 10);
  render();
}

/** Stop the reply Flash is working on (the Stop button, or Esc). What it already saved stays. */
export function stopReply() {
  if (!S.fl.typing) return;
  askCtl?.abort();
  stopProfileTurn();
}
/** The next message typed while Flash worked, for the open chat. */
export function drainQueue() {
  if (S.fl.typing) return;
  const i = S.fl.queue.findIndex((x: any) => x.chat === S.chatId);
  if (i < 0) return;
  const [next] = S.fl.queue.splice(i, 1);
  setTimeout(() => say(next.text), 0);
}

export function say(text: string) {
  const t = text.trim();
  // A card is waiting for Allow / Deny: "yes" / "no" typed in the chat answers it (Flash is still working meanwhile).
  const wait = [...(S.fl.msgs ?? [])].reverse().find((m: Msg) => m.card?.type === 'permit' && m.card.permit.status === 'waiting');
  if (t && wait) {
    const yes = /^(yes|yep|yeah|y|ok|okay|sure|allow|go ahead|do it|run it|haan|ha)\b/i.test(t), no = /^(no|nope|n|deny|don'?t|stop|cancel|nahi|mat)\b/i.test(t);
    if (yes || no) { S.fl.draft = ''; push({ from: 'you', text: t }); void answerPermit(wait.card.permit.id, yes, no ? t : ''); return; }
  }
  // A proposal waiting for the owner's yes (Flash's latest message): a plain yes or no answers it at once. Anything
  // longer ("yes, but…") goes to Flash, which proposes again.
  const open = t ? openProposalOf(S.fl.msgs) : null;
  const yn = open ? yesNo(t) : null;
  if (open && yn) { S.fl.draft = ''; push({ from: 'you', text: t }); render(); void (yn === 'yes' ? confirmProposal(open.id) : declineProposal(open.id)); return; }
  const files: File[] = S.fl.att ?? [];
  if (!t && !files.length) return;
  // Flash is still working (app 1.16.2): the message waits its turn and goes when the reply is done; files wait in the box.
  if (S.fl.typing) { if (t) { S.fl.queue.push({ chat: S.chatId, text: t }); clearDraft(); render(); } return; }
  clearDraft();
  if (files.length) { S.fl.att = []; void sendFiles(files, t); return; }
  const c = chat();
  if (!c) return;
  if (c.title === 'New chat' || c.title === 'Hello') c.title = t.length > 34 ? `${t.slice(0, 32).trim()}…` : t;
  c.updated_at = new Date().toISOString();
  S.chats = [c, ...S.chats.filter((x: any) => x !== c)];
  // An API key pasted into a chat is never shown, saved or sent to Claude; in a setup task it connects.
  const key = t.match(KEYLIKE)?.[1];
  if (key) {
    push({ from: 'you', text: '•••••••• (a key, hidden)' });
    const task = S.tasks.find((x: any) => x.chat === c.id && x.flow === 'connect' && x.status !== 'done');
    const id = key.startsWith('AIza') ? 'gemini' : key.startsWith('sk-or-') ? 'openrouter' : '';
    if (task && id && (task.conns ?? []).includes(id)) { push({ from: 'flash', time: clock(), text: `That’s a ${esc(cdef(id)?.name ?? id)} key. Checking it now; it isn’t saved in this chat.` }); void submitKey(id, key, task.id); }
    else push({ from: 'flash', time: clock(), text: 'That looks like an API key, so I didn’t keep it in this chat or send it to Claude. To connect a service, use the key box in its setup task (Connectors shows them all).' });
    render();
    return;
  }
  push({ from: 'you', text: t });
  // The chips Flash offers after finishing a task work in any chat.
  if (/^next task$/i.test(t)) { const n = nextTask(S.tasks.find((x: any) => x.chat === S.chatId)?.id); if (n) startTask(n.id); else push({ from: 'flash', time: clock(), text: 'Nothing else is waiting.' }); render(); return; }
  if (/^back to ready for you$/i.test(t)) { location.hash = '#/ready'; return; }
  const task = S.tasks.find((x: any) => x.chat === c.id);
  if (task && task.status !== 'done') { taskStep(task, t); render(); return; }
  void ask(c);
}

/** The "Flash is working" block (app 1.16.2), like Workbench's chat: started when a reply is asked for, fed by the
 *  server's live events (think, row), and gone when the reply comes. */
export function liveStart() { S.fl.typing = true; S.fl.live = { at: Date.now(), think: '', thought: false, steps: [] }; S.fl.stick = true; render(); }
export function liveEvent(e: any) {
  const L = S.fl.live;
  if (!L) return;
  if (e.t === 'think') { L.thought = true; if (e.text?.trim()) L.think = e.text.trim(); }
  else if (e.t === 'row') {
    const s = L.steps.find((x: any) => x.id === e.id);
    if (s) { if (e.status) s.status = e.status; if (e.label) s.label = e.label; if (e.detail) s.detail = String(e.detail); }
    else if (e.label) L.steps.push({ id: String(e.id), label: String(e.label), status: e.status ?? 'run', ...(e.detail ? { detail: String(e.detail) } : {}) });
    if (e.label) S.fl.doing = e.label;
  } else return;
  render();
}
/** What the working block showed, kept on the reply as its expandable steps. */
export function liveSteps(): Pick<Msg, 'steps' | 'secs'> {
  const L = S.fl.live;
  if (!L) return {};
  const steps = L.steps.map((x: any) => ({ ...x, status: x.status === 'run' ? 'ok' : x.status }));
  return { ...(steps.length ? { steps } : {}), secs: Math.max(1, Math.round((Date.now() - L.at) / 1000)) };
}
export function liveEnd() { S.fl.typing = false; S.fl.doing = ''; S.fl.live = null; }

// Flash's reply, written by Claude from Your business and this conversation (src/flash.ts → chat).
export let askCtl: AbortController | null = null;
export async function ask(c: any) {
  const msgs = c.msgs;
  liveStart();
  // What Flash ran in earlier replies (and what the owner allowed or denied) goes back with the conversation.
  const permitLine = (p: any) => `(${p.status === 'allowed' ? 'Owner allowed' : p.status === 'denied' ? `Owner denied${p.note ? ` (“${p.note}”)` : ''}` : 'Not answered, not run'}: ${String(p.input?.command ?? p.tool)})`;
  const turns = msgs.filter((m: Msg) => ((m.from === 'you' || m.from === 'flash') && m.text) || m.card?.type === 'permit').map((m: Msg) => m.card?.type === 'permit'
    ? { from: 'flash', text: permitLine(m.card.permit) }
    : { from: m.from, text: `${m.text}${m.ran?.length ? `\n(Flash ran: ${m.ran.join('; ')})` : ''}` });
  const task = S.tasks.find((x: any) => x.chat === c.id && (x.status !== 'done' || WORK_FLOWS.has(x.flow)));
  let runs: number[] = [];
  let text = '';
  let err = '';
  let ran: string[] = [];
  let proposal: any = null;
  let changed = false;
  const asks: any[] = [];
  const ctl = askCtl = new AbortController();
  try {
    const res = await fetch(api.chatPath(), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ turns, page: pageName(), task: task?.id, ...(task ? {} : subjectRef(c)), chat: c.id, ...(c.msgs[0]?.mode ? { mode: c.msgs[0].mode } : {}), problem: c.msgs[0]?.problem || undefined }), signal: askCtl.signal });
    if (!res.ok || !res.body) throw new Error(`The server answered ${res.status}.`);
    // Read as it comes: a working chat can stop to ask the owner (an Allow / Deny card) before the reply is done.
    const rd = res.body.getReader(), dec = new TextDecoder();
    let buf = '';
    const onLine = (line: string) => {
      if (!line.trim()) return;
      try {
        const e = JSON.parse(line);
        if (e.t === 'reply') { text = e.text; ran = e.ran ?? []; runs = e.runs ?? []; }
        if (e.t === 'error') err = e.msg;
        if (e.t === 'proposal') proposal = e.proposal; // what Flash will do once the owner says yes (src/ready.ts)
        if (e.t === 'row' || e.t === 'think') liveEvent(e);
        // What Flash changed in Your business (app 1.16.2): the tools' receipts, shown as they are.
        if (e.t === 'did' && e.text) { msgs.push({ from: 'did', text: e.text }); changed = true; render(); }
        // A question with answers to pick from (the ask_owner tool): a card under the reply.
        if (e.t === 'ask' && e.q && Array.isArray(e.options)) asks.push({ type: 'ask', id: `a${Date.now().toString(36)}${asks.length}`, q: String(e.q), options: e.options.map(String) });
        if (e.t === 'permit') {
          const have = msgs.find((m: Msg) => m.card?.type === 'permit' && m.card.permit.id === e.permit.id);
          if (have) have.card.permit = e.permit; else msgs.push({ from: 'flash', time: clock(), card: { type: 'permit', permit: e.permit } });
          c.updated_at = new Date().toISOString();
          if (msgs === S.fl.msgs) S.fl.stick = true;
          render();
        }
      } catch { /* skip a broken line */ }
    };
    for (;;) {
      const { done, value } = await rd.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split('\n'); buf = lines.pop() ?? '';
      lines.forEach(onLine);
    }
    onLine(buf);
  } catch (e: any) {
    err = ctl.signal.aborted ? '' : e instanceof TypeError ? 'I can’t reach FlashForward. Is `npm start` still running?' : String(e?.message ?? e);
  } finally { askCtl = null; }
  const stopped = ctl.signal.aborted;
  const kept = liveSteps();
  liveEnd();
  if (stopped) {
    msgs.push({ from: 'did', text: 'Stopped. Anything Flash had already saved stays.' });
    void refresh().then(render);
    if (msgs === S.fl.msgs) S.fl.stick = true;
    render(); drainQueue(); return;
  }
  if (changed) void refresh().then(render);
  // The server took Flash's PROPOSE line out and sent the proposal: a card in this message, for the owner's yes.
  text = takeProposal(text).text;
  const card = proposal && subjectOf(c) ? proposalCard(c, proposal) : null;
  msgs.push({ from: 'flash', time: clock(), text: text || (card ? 'Here’s what I’ll do. OK?' : asks.length ? '' : `I couldn’t answer: ${err || 'no reply from Claude.'}`), ...(ran.length ? { ran } : {}), ...(card ? { card } : {}), ...kept });
  for (const a of asks) msgs.push({ from: 'flash', card: a });
  // A run Flash started from the chat (TRY_PUBLISH): Flash reports back in the same chat when it ends.
  for (const id of runs) watchRun(id, async (r: any) => {
    await refresh();
    const pub = S.mods.seo?.publish ?? {};
    const failed = (pub.failed ?? []).filter((f: any) => f.why && /changed since|isn’t there/.test(f.why)).map((f: any) => f.page);
    const lines = r.status === 'done'
      ? [`**Done:** ${r.summary || 'publishing finished'}.`, failed.length ? `Not published: ${failed.join(', ')}. Their text changed on the site since I drafted them, so I’ll redraft those and they’ll come back to Ready for you.` : '', (pub.checking ?? []).length ? `I’m checking the live pages now (after 5, 15 and 45 minutes); each shows “Live and checked” in SEO & AEO when it’s there.` : '']
      : [`**It didn’t go through:** ${r.error || r.summary || 'see Activity'}.`, 'Tell me and we’ll sort it out here.'];
    msgs.push({ from: 'flash', time: clock(), text: lines.filter(Boolean).join('\n\n') });
    c.updated_at = new Date().toISOString();
    if (msgs === S.fl.msgs) S.fl.stick = true;
    render();
  });
  if (task?.flow === 'seo_unblock') void refresh().then(render);
  if (msgs === S.fl.msgs) S.fl.stick = true;
  render();
  drainQueue();
}
