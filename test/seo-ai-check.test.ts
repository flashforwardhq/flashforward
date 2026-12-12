// SEO's AI answers check (SEO 1.2.0, the owner's rules of 2026-12-06):
// - reading a page while it switches is our glitch, not the engine refusing: it's read again;
// - a site (Google, or ChatGPT) that blocks us, or doesn't answer in time twice in a row, isn't asked again in that
//   check; the other site carries on and the check still counts as complete, with what was blocked kept;
// - failed answers are kept but left out of the numbers;
// - our own side breaking (debug Chrome gone) is a crash: the check isn't complete.
// Runs on a throwaway database; app code is imported only after it's started.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startDb, stopDb, reset, addBusiness } from './helpers.ts';

let dbg: typeof import('../modules/seo/lib/debug-chrome.ts');
let ai: typeof import('../modules/seo/lib/ai-check.ts');
let S: typeof import('../modules/seo/lib/store.ts');
let q: typeof import('../src/db.ts').q;
let bid = 0;

before(async () => {
  await startDb();
  dbg = await import('../modules/seo/lib/debug-chrome.ts');
  ai = await import('../modules/seo/lib/ai-check.ts');
  S = await import('../modules/seo/lib/store.ts');
  ({ q } = await import('../src/db.ts'));
});
after(stopDb);
beforeEach(async () => {
  await reset();
  bid = await addBusiness('Pillar');
  await S.addQuestions(bid, [1, 2, 3, 4].map((n) => ({ question: `Question ${n}?`, kind: 'category' })), null);
});

// ---------------------------------------------------------------- reading a page that's switching
/** A fake tab whose evaluate fails with `errors` in turn, then answers 'ok'. */
function tab(errors: string[]) {
  let calls = 0;
  const c: any = { send: async () => ({}), isOpen: () => true, close: () => {}, evaluate: async () => { calls++; const e = errors.shift(); if (e) throw new Error(e); return 'ok'; } };
  return { c, calls: () => calls };
}
test('a read during a page switch is tried again, not reported', async () => {
  const t = tab(['Cannot find default execution context', 'Execution context was destroyed, most likely because of a navigation.']);
  assert.equal(await dbg.steady(t.c).evaluate('1'), 'ok');
  assert.equal(t.calls(), 3);
});
test('any other read error is reported at once', async () => {
  const t = tab(['Chrome disconnected.']);
  await assert.rejects(dbg.steady(t.c).evaluate('1'), /Chrome disconnected/);
  assert.equal(t.calls(), 1);
});
test('a page that never settles is reported after a few tries', async () => {
  const t = tab(Array(20).fill('Cannot find default execution context'));
  await assert.rejects(dbg.steady(t.c).evaluate('1'), /execution context/);
  assert.equal(t.calls(), 7);
});

// ---------------------------------------------------------------- blocked, slow, or broken
test('what a failure means', () => {
  assert.equal(ai.failKind(new dbg.EngineError('x', 'blocked')), 'blocked');
  assert.equal(ai.failKind(new dbg.EngineError('x', 'timeout')), 'timeout');
  assert.equal(ai.failKind(new Error('The page showed a bot check instead of results.')), 'blocked');
  assert.equal(ai.failKind(new Error('HTTP 429 Too Many Requests')), 'blocked');
  assert.equal(ai.failKind(new Error('ChatGPT didn’t answer in time.')), 'timeout');
  assert.equal(ai.failKind(new Error('Chrome disconnected.')), 'error');
  assert.equal(dbg.blocked({ url: 'https://chatgpt.com/', title: 'ChatGPT', text: 'Too many requests. Please try again later.', ms: 0 }), 'a “too many requests” page');
  assert.equal(dbg.blocked({ url: 'https://chatgpt.com/', title: 'ChatGPT', text: 'Log in  Sign up for free  What can I help with?', ms: 0 }), '', 'the usual logged-out page is not a wall');
});

/** Run the check with a stand-in for the engines: `answer(engine, n)` returns text or throws. */
async function check(answer: (engine: string, n: number) => string) {
  const progress: any[] = [];
  const ctrl = new AbortController();
  const ctx: any = { business: bid, run: null, input: { source: 'debug_chrome' }, signal: ctrl.signal, progress: (o: any) => progress.push(o), log: () => {} };
  const ask = async (_b: number, engine: any, question: string) => {
    const text = answer(engine, Number(question.match(/\d+/)![0]));
    return { engine, query: question, text, links: text ? ['https://pillar.example/'] : [], items: [], source: 'debug_chrome', at: '' } as any;
  };
  return ai.runAiCheck(ctx, { ask, pauseMs: 0 });
}
const saved = async () => q(`SELECT engine, failed, error FROM seo_ai_runs WHERE business_id = $1 ORDER BY id`, [bid]);

test('every site answers: complete, nothing blocked', async () => {
  const r = await check(() => 'Pillar is a good pick.');
  assert.equal(r.output.complete, true);
  assert.deepEqual(r.output.blocked, {});
  assert.equal(r.output.asked, 12);
  assert.equal((await saved()).length, 12);
});

test('ChatGPT blocks at question 3: Google carries on, ChatGPT is not asked again, the check is complete', async () => {
  await S.patchSite(bid, { first_report_at: new Date().toISOString() } as any); // a site past its first pass
  const r = await check((e, n) => { if (e === 'chatgpt' && n === 3) throw new dbg.EngineError('ChatGPT showed a “too many requests” page.', 'blocked'); return 'An answer.'; });
  assert.equal(r.output.complete, true);
  assert.deepEqual(r.output.blocked.chatgpt, { why: 'ChatGPT showed a “too many requests” page.', after: 2, of: 4 });
  assert.equal(r.output.blocked.google, undefined);
  const rows = await saved();
  assert.equal(rows.filter((x: any) => x.engine === 'chatgpt').length, 3, 'asked on questions 1–3 only');
  assert.equal(rows.filter((x: any) => x.engine !== 'chatgpt').length, 8, 'Google asked every question');
  assert.equal(r.output.asked, 10, 'the blocked answer is not counted');
  assert.match(r.summary, /ChatGPT blocked us after 2 of 4/);
});

test('one slow answer is just a failed answer; two in a row blocks the site', async () => {
  let r = await check((e, n) => { if (e === 'chatgpt' && n === 2) throw new dbg.EngineError('ChatGPT didn’t answer within 90 s.', 'timeout'); return 'An answer.'; });
  assert.deepEqual(r.output.blocked, {});
  assert.equal(r.output.failed, 1);
  await reset(); bid = await addBusiness('Pillar');
  await S.addQuestions(bid, [1, 2, 3, 4].map((n) => ({ question: `Question ${n}?`, kind: 'category' })), null);
  r = await check((e, n) => { if (e === 'ai_mode' && n >= 2) throw new dbg.EngineError('AI Mode didn’t answer within 60 s.', 'timeout'); return 'An answer.'; });
  assert.equal(r.output.complete, true);
  assert.match(r.output.blocked.google.why, /twice in a row/);
  assert.equal(r.output.blocked.google.after, 2, 'asked questions 1–2, blocked on 3');
  const rows = await saved();
  assert.equal(rows.filter((x: any) => x.engine === 'ai_overview').length, 3, 'a Google block stops AI Overview too');
  assert.equal(rows.filter((x: any) => x.engine === 'chatgpt').length, 4, 'ChatGPT carries on');
});

test('failed answers are kept but left out of the numbers; no AI Overview is a real result', async () => {
  await check((e, n) => { if (e === 'ai_overview') return ''; if (e === 'chatgpt' && n === 1) throw new dbg.EngineError('ChatGPT didn’t answer within 90 s.', 'timeout'); return 'Pillar.'; });
  const stats: any = await S.aiStats(bid);
  const q1 = Object.values(stats)[0] as any;
  assert.equal(q1.chatgpt, undefined, 'the failed ChatGPT answer is not a try');
  assert.equal(q1.ai_overview.runs, 1, 'no AI Overview shown is a try');
  assert.equal(q1.ai_mode.named, 1);
  const rows = await saved();
  assert.equal(rows.filter((x: any) => x.failed).length, 1);
});

test('both sites blocked: the check stops early and is still complete', async () => {
  await S.patchSite(bid, { first_report_at: new Date().toISOString() } as any); // a site past its first pass
  const r = await check(() => { throw new dbg.EngineError('The page showed a bot check instead of results.', 'blocked'); });
  assert.equal(r.output.complete, true);
  assert.ok(r.output.blocked.google && r.output.blocked.chatgpt);
  assert.equal((await saved()).length, 2, 'one try on each site, then nothing more');
});

test('in the first pass (SEO 1.16.0), a check where no engine answered fails with why instead of passing empty', async () => {
  await assert.rejects(check(() => { throw new dbg.EngineError('The page showed a bot check instead of results.', 'blocked'); }),
    /^Error: Waiting for you to solve the robot check on Google .*Google refused the AI answers check after 0 of 4 questions .*ChatGPT refused/, 'a robot check: the owner is asked (1.17.0)');
  await assert.rejects(check(() => { throw new dbg.EngineError('ChatGPT showed a “too many requests” page.', 'blocked'); }),
    /refused the AI answers check after 0 of 4 questions.*Flash never gets around a block/);
});

test('in the first pass (SEO 1.16.2), Google’s robot check fails the check; the run after asks only what’s missing', async () => {
  await S.patchSite(bid, { first_pass: 'report' } as any);
  const [cut] = await q(`INSERT INTO runs (tool, step, why, dedupe_key, input, business_id, status) VALUES ('seo', 'ai_check', 'x', 'k-first', '{}', $1, 'failed') RETURNING id`, [bid]);
  const ctx: any = { business: bid, run: Number(cut.id), input: { source: 'debug_chrome' }, signal: new AbortController().signal, progress: () => {}, log: () => {} };
  const robotWall = async (_b: number, engine: any, question: string) => {
    if (engine !== 'chatgpt') throw new dbg.EngineError('The page showed a bot check instead of results.', 'blocked');
    return { engine, query: question, text: 'An answer.', links: [], items: [], source: 'debug_chrome', at: '' } as any;
  };
  await assert.rejects(ai.runAiCheck(ctx, { ask: robotWall, pauseMs: 0 }),
    /^Error: Waiting for you to solve the robot check on Google .* Google refused the AI answers check after 0 of 4 questions \(.*bot check.*\)\. 4 answers kept\.$/);
  // Solved: the next run (a fill-in) asks Google every question, and ChatGPT none.
  const asked: string[] = [];
  const r = await ai.runAiCheck({ ...ctx, run: null, input: { source: 'debug_chrome', fill: true } }, { pauseMs: 0, ask: async (_b, engine, question) => { asked.push(engine); return { engine, query: question, text: 'x', links: [], items: [], source: 'debug_chrome', at: '' } as any; } });
  assert.equal(asked.filter((e) => e === 'chatgpt').length, 0);
  assert.equal(asked.length, 8, 'AI Overview and AI Mode, 4 questions each');
  assert.equal(r.output.complete, true);
  assert.deepEqual(r.output.blocked, {}, 'the old block isn’t kept in the first pass');
});

test('in the first pass, a site that was only slow doesn’t fail the check', async () => {
  await S.patchSite(bid, { first_pass: 'report' } as any);
  const r = await check((e) => { if (e === 'chatgpt') throw new dbg.EngineError('ChatGPT didn’t answer in time.', 'timeout'); return 'An answer.'; });
  assert.equal(r.output.complete, true);
  assert.equal(r.output.blocked.chatgpt?.kind, 'timeout');
});

test('our own side breaking is a crash, not a complete check', async () => {
  await assert.rejects(check(() => { throw new Error('Chrome disconnected.'); }), /three times in a row/);
});

// ---------------------------------------------------------------- when the next check runs
test('every 3 days in the evening from the last complete check; a fill-in the morning after a due check was cut off', () => {
  const at = (d: string) => new Date(d);
  const ok = at('2026-12-05T10:24:00');
  assert.equal(ai.aiCheckDue(ok, null, at('2026-12-07T20:00:00')), null, '2 days later: not yet');
  assert.equal(ai.aiCheckDue(ok, null, at('2026-12-08T18:00:00')), null, 'the 3rd day, before the evening');
  assert.equal(ai.aiCheckDue(ok, null, at('2026-12-08T19:05:00')), 'check');
  // A check you started (or a retry) before its due day was cut off: no fill-in, the cycle stays.
  assert.equal(ai.aiCheckDue(ok, at('2026-12-06T09:19:00'), at('2026-12-07T10:00:00')), null);
  assert.equal(ai.aiCheckDue(ok, at('2026-12-06T09:19:00'), at('2026-12-08T19:30:00')), 'check');
  // The due check (8 Dec evening) was cut off: the next morning from 09:00 it carries on.
  const cut = at('2026-12-08T19:10:00');
  assert.equal(ai.aiCheckDue(ok, cut, at('2026-12-08T21:00:00')), 'check', 'same evening: today’s check key is already used, so nothing new is queued');
  assert.equal(ai.aiCheckDue(ok, cut, at('2026-12-09T08:30:00')), null, 'before 09:00');
  assert.equal(ai.aiCheckDue(ok, cut, at('2026-12-09T09:00:00')), 'fill');
});

test('a fill-in asks only what the cut-off check didn’t get to, and keeps its blocked site skipped', async () => {
  await S.patchSite(bid, { first_report_at: new Date().toISOString() } as any); // a site past its first pass
  const qs: any[] = await S.liveQuestions(bid);
  const [cut] = await q(`INSERT INTO runs (tool, step, why, dedupe_key, input, business_id, status, error, output) VALUES ('seo', 'ai_check', 'x', 'k-cut', '{}', $1, 'failed', 'Stopped part-way', $2) RETURNING id`,
    [bid, JSON.stringify({ items: [], blocked: { chatgpt: { why: 'too many requests', after: 1, of: 4 } } })]);
  for (const x of qs.slice(0, 2)) for (const e of ['ai_overview', 'ai_mode']) await S.saveAiRun(bid, { question_id: x.id, engine: e, source: 'debug_chrome', answered: true, grounded: true, named: false, cited: false, rivals: [], links: [], answer: 'a', error: '', cost: 0, run_id: Number(cut.id) });
  const asked: string[] = [];
  const ctx: any = { business: bid, run: null, input: { source: 'debug_chrome', fill: true }, signal: new AbortController().signal, progress: () => {}, log: () => {} };
  const r = await ai.runAiCheck(ctx, { pauseMs: 0, ask: async (_b, engine, question) => { asked.push(`${question}:${engine}`); return { engine, query: question, text: 'x', links: [], items: [], source: 'debug_chrome', at: '' } as any; } });
  assert.deepEqual(asked.sort(), ['Question 3?:ai_mode', 'Question 3?:ai_overview', 'Question 4?:ai_mode', 'Question 4?:ai_overview']);
  assert.equal(r.output.complete, true);
  assert.ok(r.output.blocked.chatgpt, 'ChatGPT stays skipped for this check');
});

// ---------------------------------------------------------------- a site that keeps blocking
async function doneCheck(blocked: Record<string, unknown>, daysAgo: number) {
  await q(`INSERT INTO runs (tool, step, why, dedupe_key, input, business_id, status, ended_at, output) VALUES ('seo', 'ai_check', 'x', $1, '{}', $2, 'done', now() - make_interval(days => $3), $4)`,
    [`k-${Math.random()}`, bid, daysAgo, JSON.stringify({ complete: true, blocked })]);
}
const notes = async () => q(`SELECT title, source, status, seen, result, context FROM followups WHERE business_id = $1 ORDER BY id`, [bid]);
const cg = (after: number) => ({ chatgpt: { why: 'ChatGPT showed a “too many requests” page.', after, of: 4 } });

test('blocked in 2 checks in a row: no note yet; in 3: one note in Ready for you, once', async () => {
  await doneCheck(cg(1), 3);
  await ai.noteRepeatedBlocks(bid, cg(2));
  assert.equal((await notes()).length, 0);
  await doneCheck(cg(2), 0);
  await ai.noteRepeatedBlocks(bid, cg(0));
  let n: any[] = await notes();
  assert.equal(n.length, 1);
  assert.equal(n[0].source, 'note');
  assert.equal(n[0].status, 'done');
  assert.equal(n[0].seen, false);
  assert.match(n[0].title, /ChatGPT has blocked the AI answers check 3 times in a row/);
  assert.match(n[0].result.checked, /after 1 of 4 questions, ChatGPT showed a “too many requests” page\./);
  assert.match(n[0].result.did, /doesn’t retry/);
  // The 4th blocked check in the same run of blocks doesn't add another note.
  await doneCheck(cg(0), 0);
  await ai.noteRepeatedBlocks(bid, cg(0));
  n = await notes();
  assert.equal(n.length, 1);
});

test('a check where the site answered breaks the run of blocks', async () => {
  await doneCheck(cg(1), 9);
  await doneCheck(cg(1), 6);
  await doneCheck({}, 3); // ChatGPT answered
  await ai.noteRepeatedBlocks(bid, cg(1));
  assert.equal((await notes()).length, 0);
});

test('Google blocking doesn’t count toward ChatGPT', async () => {
  const g = { google: { why: 'The page showed a bot check instead of results.', after: 0, of: 4 } };
  await doneCheck(g, 6);
  await doneCheck(cg(1), 3);
  await ai.noteRepeatedBlocks(bid, cg(1));
  assert.equal((await notes()).length, 0);
});
