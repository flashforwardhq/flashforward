/* eslint-disable @typescript-eslint/no-explicit-any */
import { icon } from '../icons.ts';
import * as D from '../data.ts';
import * as api from '../api.ts';
import { MODULES } from '../modules/index.ts';
import { KEYLIKE, cdef, connectCard, submitKey } from './connect.ts';
import { profChat } from './profile.ts';
import { pageKey, pageName } from './routing.ts';
import { fileCard, pqCard, profSumCard } from './runs.ts';
import { S, chat, openTasks, render, toast } from './store.ts';
import type { Msg } from './store.ts';
import { helpers, refresh, startTask, taskStep, watchRun } from './tasks.ts';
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
  if (!t || S.fl.typing) return;
  S.fl.draft = '';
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
  if (/^next task$/i.test(t)) { const n = openTasks()[0]; if (n) startTask(n.id); else push({ from: 'flash', time: clock(), text: 'Nothing else is waiting.' }); render(); return; }
  if (/^back to ready for you$/i.test(t)) { location.hash = '#/ready'; return; }
  const task = S.tasks.find((x: any) => x.chat === c.id);
  if (task && task.status !== 'done') { taskStep(task, t); render(); return; }
  void ask(c);
}

// Flash's reply, written by Claude from Your business and this conversation (src/flash.ts → chat).
export let askCtl: AbortController | null = null;
export async function ask(c: any) {
  const msgs = c.msgs;
  S.fl.typing = true; render();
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
  askCtl = new AbortController();
  try {
    const res = await fetch(api.chatPath(), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ turns, page: pageName(), task: task?.id, ...(task ? {} : subjectRef(c)), chat: c.id, mode: c.msgs[0]?.mode ?? 'auto', problem: c.msgs[0]?.problem || undefined }), signal: askCtl.signal });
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
        if (e.t === 'row' && e.label) { S.fl.doing = e.label; render(); }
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
    err = e instanceof TypeError ? 'I can’t reach FlashForward. Is `npm start` still running?' : String(e?.message ?? e);
  } finally { askCtl = null; }
  S.fl.typing = false; S.fl.doing = '';
  // The server took Flash's PROPOSE line out and sent the proposal: a card in this message, for the owner's yes.
  text = takeProposal(text).text;
  const card = proposal && subjectOf(c) ? proposalCard(c, proposal) : null;
  msgs.push({ from: 'flash', time: clock(), text: text || (card ? 'Here’s what I’ll do. OK?' : `I couldn’t answer: ${err || 'no reply from Claude.'}`), ...(ran.length ? { ran } : {}), ...(card ? { card } : {}) });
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
}
