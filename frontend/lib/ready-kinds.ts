// Ready for you, for every module (app 1.4.0): what an item asks of the owner, what Flash may propose about it, and the
// owner's yes / no. Plain code with no browser or database: the server (src/ready.ts, src/flash.ts), the dashboard and
// the tests all use it.
//
// The owner types; Flash reads it and, when it calls for doing something, proposes it ("Here's what I'll do: … OK?").
// Nothing runs before the owner says yes (owner's call, 2026-12-09): not a save, a task for Flash, a new day, a discard.
/* eslint-disable @typescript-eslint/no-explicit-any */

/** What an item asks of the owner. do: they act (log in, connect, a host setting). tell: knowledge only they have.
 *  ok: Flash's draft or decision, waiting for their OK. */
export type Ask = 'do' | 'tell' | 'ok';

export type Step =
  | { do: 'save'; answer: string; label?: string }
  | { do: 'done' }
  | { do: 'check'; note?: string }
  | { do: 'approve' }
  | { do: 'change'; text: string }
  | { do: 'research'; text: string }
  | { do: 'later'; day: string }
  | { do: 'discard'; reason: string };
export type StepKind = Step['do'];
export const STEP_KINDS: StepKind[] = ['save', 'done', 'check', 'approve', 'change', 'research', 'later', 'discard'];
/** One thing Flash would also do after a follow-up (app 1.7.0): offered on a card of the server's, never proposed by
 *  Flash itself. Yes runs it (src/ready.ts applyOffer). */
export type OfferStep = { do: 'offer'; fu: number; text: string };
/** Any line of a proposal card. */
export type CardStep = Step | OfferStep;

/** What a chat is about while it waits in Ready for you: an open Flash task, or an approval (one or more pages). */
export type Subject = { kind: 'task'; task: any } | { kind: 'item'; item: any; ids: string[] };
export type Proposal = { id?: number; say: string; steps: Step[] };

/** The task's kind column (answer, do, fix, reply, decide) says what it asks; a module's flow can say otherwise. */
export function askOf(s: Subject): Ask {
  if (s.kind === 'item') return 'ok';
  const t = s.task ?? {};
  if (t.ask === 'do' || t.ask === 'tell' || t.ask === 'ok') return t.ask;
  if (t.flow === 'competitors') return 'do'; // the owner reviews Flash's list and keeps it (app 1.7.0)
  if (t.kind === 'answer') return 'tell';
  if (t.kind === 'decide' || t.kind === 'reply') return 'ok';
  return 'do';
}

/** Essentials can't be discarded, only moved later: the business profile, a connector a tool can't run without, and
 *  anything raised with `essential: true` (owner's call, 2026-12-09). Approvals can always be discarded. */
export function discardable(s: Subject): boolean {
  if (s.kind === 'item') return true;
  const t = s.task ?? {};
  if (t.essential) return false;
  if (t.flow === 'profile') return false;
  if (t.flow === 'connect' && !t.optional) return false;
  return true;
}

/** What Flash may propose about this item. `caps`: what its module can do (a question it can save, a task it can mark
 *  done, a task it can check: app 1.6.0); the server knows that from the module's ready hooks. A task that can be
 *  checked is checked when the owner says it's done; "done" by hand ("close it anyway") only when it isn't `strict`. */
export function allowedSteps(s: Subject, caps: { save?: boolean; done?: boolean; check?: boolean; strict?: boolean } = {}): StepKind[] {
  const ask = askOf(s);
  const out: StepKind[] = [];
  if (s.kind === 'item') out.push('approve', 'change');
  else if (ask === 'tell') { if (caps.save) out.push('save'); }
  else if (ask === 'do') {
    // A task the owner does can also take something they tell Flash (app 1.7.0: competitors they name), when its module saves it.
    if (caps.save) out.push('save');
    if (caps.check) out.push('check');
    if (caps.done && !(caps.check && caps.strict)) out.push('done');
  }
  else { if (caps.save) out.push('save'); out.push('change'); } // a decision for the owner (decide, reply)
  out.push('research', 'later');
  if (discardable(s)) out.push('discard');
  return out;
}

// ---------------------------------------------------------------- Flash's PROPOSE line
const ymd = (d: Date) => d.toLocaleDateString('en-CA');
const clip = (v: unknown, n: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

/** One step as Flash wrote it, checked: unknown kinds, empty texts and days outside tomorrow…a year from now are dropped. */
export function cleanStep(x: any, today = new Date()): Step | null {
  const k = String(x?.do ?? '').toLowerCase();
  if (k === 'save') { const answer = clip(x.answer, 1500); return answer ? { do: 'save', answer } : null; }
  if (k === 'done' || k === 'approve') return { do: k };
  if (k === 'check') { const note = clip(x.note, 1000); return note ? { do: 'check', note } : { do: 'check' }; }
  if (k === 'change' || k === 'research') { const text = clip(x.text, 2000); return text ? { do: k, text } : null; }
  if (k === 'later') {
    const day = String(x.day ?? '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(new Date(`${day}T12:00:00`).getTime())) return null;
    const max = new Date(today.getTime() + 366 * 864e5);
    return day > ymd(today) && day <= ymd(max) ? { do: 'later', day } : null;
  }
  if (k === 'discard') return { do: 'discard', reason: clip(x.reason, 300) };
  return null;
}

/**
 * Flash's reply may end with one line: PROPOSE {"say": "…", "steps": [{"do": "…", …}]}. Take it out of the text (the
 * owner never sees the line itself) and return the proposal, or null when there is none or it doesn't read. Older
 * replies' ANSWER: and DO: lines are taken out too.
 */
export function takeProposal(text: string, today = new Date()): { text: string; proposal: Proposal | null } {
  let proposal: Proposal | null = null;
  const kept: string[] = [];
  for (const line of String(text ?? '').split('\n')) {
    const m = line.trim().match(/^PROPOSE\s*(\{.*\})\s*$/);
    if (m) {
      try {
        const o = JSON.parse(m[1]);
        const steps = (Array.isArray(o.steps) ? o.steps : []).slice(0, 4).map((x: any) => cleanStep(x, today)).filter(Boolean) as Step[];
        // One step of each kind: a second "later" or "save" in one proposal is a slip.
        const seen = new Set<string>();
        const uniq = steps.filter((st) => (seen.has(st.do) ? false : (seen.add(st.do), true)));
        if (uniq.length) proposal = { say: clip(o.say, 300), steps: uniq };
      } catch { /* not JSON: no proposal */ }
      continue;
    }
    if (/^\s*(ANSWER:|DO:\s*(LATER|DISCARD|CHANGE|RESEARCH)\b)/.test(line)) continue;
    kept.push(line);
  }
  return { text: kept.join('\n').trim(), proposal };
}

/** The steps this item allows, and the ones it doesn't (Flash's reply says why). Done and approve, which finish it,
 *  can't come with later or discard. */
export function checkSteps(steps: Step[], allowed: StepKind[]): { ok: Step[]; dropped: Step[] } {
  const ok: Step[] = [], dropped: Step[] = [];
  for (const st of steps) (allowed.includes(st.do) ? ok : dropped).push(st);
  const finishes = ok.some((st) => st.do === 'save' || st.do === 'done' || st.do === 'approve' || st.do === 'check');
  // Checking it and closing it by hand at once is a slip: the check decides, or the owner closes it anyway after.
  if (ok.some((st) => st.do === 'check') && ok.some((st) => st.do === 'done')) { const d = ok.find((st) => st.do === 'done')!; ok.splice(ok.indexOf(d), 1); dropped.push(d); }
  const away = ok.filter((st) => st.do === 'later' || st.do === 'discard');
  if (finishes && away.length) for (const st of away) { ok.splice(ok.indexOf(st), 1); dropped.push(st); }
  if (ok.some((st) => st.do === 'discard')) { // discarded: nothing else to do with it but look into something
    for (const st of [...ok]) if (st.do !== 'discard' && st.do !== 'research') { ok.splice(ok.indexOf(st), 1); dropped.push(st); }
  }
  return { ok, dropped };
}

/** "Mon 15 Dec". */
export const dayName = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

/** One step as the owner reads it on the proposal. */
export function stepLabel(st: CardStep): string {
  switch (st.do) {
    case 'offer': return st.text;
    case 'save': return `${st.label || 'Save as your answer'}: “${st.answer}”`;
    case 'done': return 'Mark it done';
    case 'check': return st.note ? `Try it again with what you said (“${st.note}”), and close it once it works` : 'Check it really works (the same check as its button), and close it if it does';
    case 'approve': return 'Approve it';
    case 'change': return `Make a new version: ${st.text}`;
    case 'research': return `Look into it and report back here: ${st.text}`;
    case 'later': return `Move it to ${dayName(st.day)}; it comes back to Ready for you then`;
    case 'discard': return st.reason ? `Discard it (your reason: “${st.reason}”)` : 'Discard it';
  }
}

/** What the server can't do, as Flash says it. */
export function droppedNote(dropped: Step[], s: Subject): string {
  if (!dropped.length) return '';
  const kinds = new Set(dropped.map((d) => d.do));
  if (kinds.has('discard') && !discardable(s)) return 'This one can’t be discarded: FlashForward needs it to work. I can move it to another day instead.';
  if (kinds.has('change') && askOf(s) === 'tell') return 'This is a question for you, so there’s nothing for me to change: tell me your answer and I’ll save it once you say yes.';
  return `I left out what I can’t do here (${[...kinds].join(', ')}).`;
}

// ---------------------------------------------------------------- the owner's yes / no to an open proposal
const norm = (t: string) => String(t ?? '').toLowerCase().replace(/[’']/g, '').replace(/[^\p{L}\p{N}\s👍👎]/gu, ' ').replace(/\s+/g, ' ').trim()
  .replace(/\s+(please|pls|thanks|thank you|thx)$/, '').replace(/^(ok|okay)\s+(yes|sure)$/, 'yes');
const YES = new Set(['yes', 'y', 'yep', 'yeah', 'yup', 'ok', 'okay', 'k', 'sure', 'go ahead', 'do it', 'yes do it', 'save it', 'yes save it', 'save',
  'confirm', 'confirmed', 'approve', 'approve it', 'sounds good', 'looks good', 'perfect', 'correct', 'right', 'thats right', 'go', 'proceed', 'agreed',
  'haan', 'ha', 'han', 'haa', 'ji', 'theek hai', 'thik hai', 'kar do', 'karo', '👍']);
const NO = new Set(['no', 'n', 'nope', 'nah', 'cancel', 'dont', 'do not', 'stop', 'leave it', 'not that', 'no thanks', 'nahi', 'nahin', 'mat karo', 'rehne do', '👎']);

/** A plain yes or no answers the open proposal at once; anything longer ("yes, but…") goes to Flash. */
export function yesNo(text: string): 'yes' | 'no' | null {
  const t = norm(text);
  if (YES.has(t)) return 'yes';
  if (NO.has(t)) return 'no';
  return null;
}

/** The proposal a typed yes / no answers: only one that is Flash's latest message in the chat and still open. */
export function openProposalOf(msgs: any[]): any | null {
  const last = [...(msgs ?? [])].reverse().find((m) => m?.from !== 'did');
  return last?.from === 'flash' && last.card?.type === 'proposal' && last.card.state === 'open' ? last.card : null;
}
