// `npm run eval:ready`: does Flash understand what the owner types in a chat opened from Ready for you? Each case in
// test/ready-eval/cases.ts goes to your own agent with the same instructions the app sends (src/flash.ts chatPrompt),
// and Flash's PROPOSE line is checked against what the owner should see. It uses your agent's subscription (one call
// per case), so it isn't part of `npm test`. No database is touched.
//   npm run eval:ready                     every case, on Claude Code
//   npm run eval:ready -- --agent codex    on another agent CLI (claude, codex, agy)
//   npm run eval:ready -- --only tell      only the cases whose name contains "tell"
//   npm run eval:ready -- --jobs 2         how many at once (default 3)
import { think } from '../src/brain.ts';
import { chatPrompt } from '../src/flash.ts';
import { checkSteps, takeProposal, type Step } from '../frontend/lib/ready-kinds.ts';
import { CASES, type Case } from '../test/ready-eval/cases.ts';

// Usage is recorded in the database, which this doesn't open: keep those lines out of the report.
const logErr = console.error;
console.error = (...a: unknown[]) => { if (!String(a[0] ?? '').startsWith('[usage]')) logErr(...a); };

const arg = (k: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : undefined; };
const agent = (arg('agent') ?? 'claude') as 'claude' | 'codex' | 'agy';
const only = arg('only');
const jobs = Math.max(1, Math.min(6, Number(arg('jobs') ?? 3)));

const ymd = (d: Date) => d.toLocaleDateString('en-CA');
function dayOf(want: number | 'month' | 'monday', today = new Date()) {
  const d = new Date(today);
  if (want === 'month') d.setMonth(d.getMonth() + 1);
  else if (want === 'monday') { d.setDate(d.getDate() + 1); while (d.getDay() !== 1) d.setDate(d.getDate() + 1); }
  else d.setDate(d.getDate() + want);
  return ymd(d);
}

const CTX = {
  name: 'Pillar', site: 'https://pillar.example', page: 'Flash', taskHelp: '',
  facts: [
    'about: Pillar makes guides and comparisons of product management tools for product teams.',
    'about: Founded in 2022 by Ananya Rao; a team of 6, based in Bengaluru.',
    'sell: Plans from $9 a month; a free plan for one user.',
    'buyers: Product managers at startups choosing tools.',
  ].join('\n'),
  waiting: 'Page fix: "New title for /pricing"; Flash task: "Who should be credited on Pillar’s guides and comparisons?"',
};

type Result = { c: Case; ok: boolean; why: string[]; got: Step[] | null; text: string; ms: number };

async function runCase(c: Case): Promise<Result> {
  const t0 = Date.now();
  const r = await think({ prompt: chatPrompt({ ...CTX, ready: c.subject }, c.turns) }, agent);
  const ms = Date.now() - t0;
  if (!r.ok) return { c, ok: false, why: [`the agent didn't answer: ${r.error}`], got: null, text: '', ms };
  const { text, proposal } = takeProposal(r.text);
  const got = proposal?.steps ?? [];
  const why: string[] = [];
  const e = c.expect;
  const kinds = got.map((s) => s.do);
  const allowed = c.subject.allowed ?? [];
  const off = kinds.filter((k) => !allowed.includes(k));
  if (off.length) why.push(`proposed what this item doesn't allow: ${off.join(', ')}`);
  for (const k of e.steps) if (!kinds.includes(k)) why.push(e.steps.length ? `missing step: ${k}` : '');
  const ok2 = new Set([...e.steps, ...(e.also ?? [])]);
  const extra = kinds.filter((k) => !ok2.has(k));
  if (extra.length) why.push(e.steps.length ? `unexpected step: ${extra.join(', ')}` : `proposed ${extra.join(', ')} where it should just reply`);
  // What the owner would see after the server's own check (finishing and "later" together, etc.).
  const shown = checkSteps(got, allowed).ok;
  for (const s of shown) {
    if (s.do === 'save' && e.answer && !e.answer.test(s.answer)) why.push(`answer doesn't match ${e.answer}: “${s.answer}”`);
    if ((s.do === 'change' || s.do === 'research') && e.text && e.steps.includes(s.do) && !e.text.test(s.text)) why.push(`${s.do} text doesn't match ${e.text}: “${s.text}”`);
    if (s.do === 'discard' && e.reason && !e.reason.test(s.reason)) why.push(`reason doesn't match ${e.reason}: “${s.reason}”`);
    if (s.do === 'check' && e.note && !e.note.test(s.note ?? '')) why.push(`check note doesn't match ${e.note}: “${s.note ?? ''}”`);
    if (s.do === 'later' && e.day !== undefined && s.day !== dayOf(e.day)) why.push(`day ${s.day}, expected ${dayOf(e.day)}`);
  }
  if (/\b(I'?ve|I have) (saved|discarded|moved|approved)\b/i.test(text)) why.push('the reply says it already did it');
  return { c, ok: !why.filter(Boolean).length, why: why.filter(Boolean), got, text, ms };
}

const list = CASES.filter((c) => !only || c.name.includes(only));
console.log(`Ready for you eval: ${list.length} cases on ${agent}, ${jobs} at a time. Today is ${ymd(new Date())}.\n`);
const results: Result[] = [];
let next = 0;
await Promise.all(Array.from({ length: jobs }, async () => {
  while (next < list.length) {
    const c = list[next++];
    const r = await runCase(c).catch((e) => ({ c, ok: false, why: [String(e?.message ?? e)], got: null, text: '', ms: 0 }));
    results.push(r);
    const steps = r.got === null ? '(no reply)' : r.got.length ? r.got.map((s) => s.do).join(' + ') : 'no proposal';
    console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${c.name}  →  ${steps}  (${(r.ms / 1000).toFixed(0)} s)`);
    if (!r.ok) { for (const w of r.why) console.log(`        ${w}`); console.log(`        Flash: ${r.text.replace(/\s+/g, ' ').slice(0, 220)}`); }
  }
}));
const pass = results.filter((r) => r.ok).length;
console.log(`\n${pass} of ${results.length} passed.`);
process.exitCode = pass === results.length ? 0 : 1;
