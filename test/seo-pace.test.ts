// Google read gently, and every check finished (SEO 1.17.0, owner's calls 2026-12-12): Google is read at most 10 pages
// an hour from every step and business together; a step that reaches that keeps what it read and carries on by itself
// when a page is free; a robot check waits for the owner and the step then carries on where it stopped. Checked on a
// throwaway database (never data/postgres). Debug Chrome isn't started here.
// Run: npm test
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startDb, stopDb, reset, addBusiness } from './helpers.ts';

let db: typeof import('../src/db.ts');
let store: typeof import('../src/store.ts');
let S: typeof import('../modules/seo/lib/store.ts');
let gp: typeof import('../modules/seo/lib/google-pause.ts');
let data: typeof import('../modules/seo/lib/data.ts');
let robot: typeof import('../modules/seo/lib/robot.ts');
let ai: typeof import('../modules/seo/lib/ai-check.ts');
let dbg: typeof import('../modules/seo/lib/debug-chrome.ts');
let bid = 0;

before(async () => {
  process.env.FF_DEBUG_CHROME_PORT = '9'; // never the owner's debug Chrome: nothing listens here
  await startDb();
  db = await import('../src/db.ts');
  store = await import('../src/store.ts');
  S = await import('../modules/seo/lib/store.ts');
  gp = await import('../modules/seo/lib/google-pause.ts');
  data = await import('../modules/seo/lib/data.ts');
  robot = await import('../modules/seo/lib/robot.ts');
  ai = await import('../modules/seo/lib/ai-check.ts');
  dbg = await import('../modules/seo/lib/debug-chrome.ts');
});
after(stopDb);
beforeEach(async () => {
  await reset();
  await db.q(`DELETE FROM settings WHERE key IN ('seo_google_reads', 'seo_serp_cache', 'seo_google_pause')`);
  bid = await addBusiness('Pillar');
  await S.addQuestions(bid, [1, 2, 3, 4].map((n) => ({ question: `Question ${n}?`, kind: 'category' })), null);
});

const run = async (step: string, input: Record<string, unknown> = {}) =>
  Number((await db.q(`INSERT INTO runs (business_id, tool, step, status, why, input, dedupe_key) VALUES ($1, 'seo', $2, 'running', 'x', $3, $4) RETURNING id`,
    [bid, step, JSON.stringify(input), `t:${Math.random()}`]))[0].id);

test('the pace: 10 Google pages in any hour, then the next one when the oldest is an hour old', async () => {
  const t0 = Date.parse('2026-12-12T10:00:00Z');
  const times = Array.from({ length: 10 }, (_, i) => t0 + i * 60_000);
  assert.equal(gp.paceFree(times.slice(0, 9), t0 + 10 * 60_000), null, '9 in the hour: one is free');
  assert.equal(gp.paceFree(times, t0 + 10 * 60_000)?.toISOString(), '2026-12-12T11:00:00.000Z', '10: free when the first is an hour old');
  assert.equal(gp.paceFree(times, t0 + 61 * 60_000), null, 'an hour later it’s free again');
  for (let i = 0; i < gp.PACE_MAX; i++) assert.equal(await gp.takeGoogleRead(), null, `page ${i + 1}`);
  const until = await gp.takeGoogleRead();
  assert.ok(until && until.getTime() > Date.now() + 59 * 60_000, 'the 11th waits about an hour');
  assert.match(gp.paceMessage(until!), /reads Google at most 10 pages an hour/);
});

test('every free Google read takes a page; one from the cache doesn’t; at the limit nothing is asked of Google', async () => {
  let calls = 0;
  const read = async () => { calls++; return { results: [] }; };
  for (let i = 0; i < gp.PACE_MAX; i++) await data.free(bid, 'google', read, `serp|q${i}|us|en`);
  await data.free(bid, 'google', read, 'serp|q0|us|en'); // read a minute ago: from the cache
  assert.equal(calls, gp.PACE_MAX);
  await assert.rejects(data.free(bid, 'google', read, 'serp|new|us|en'), (e: any) => e instanceof gp.PaceError && gp.isPace(e));
  assert.equal(calls, gp.PACE_MAX, 'Google wasn’t asked');
  assert.equal(await data.free(bid, 'chatgpt', async () => 'an answer'), 'an answer', 'ChatGPT isn’t Google: no pace');
});

test('while a robot check waits for the owner, that site isn’t read at all, and the caller sees a robot check', async () => {
  await robot.raiseRobot(bid, 'google', await run('rank_watch'));
  let calls = 0;
  await assert.rejects(data.free(bid, 'google', async () => { calls++; return 1; }), (e: any) => robot.isRobot(e.message) && robot.WAIT_RE.test(e.message));
  assert.equal(calls, 0);
  assert.equal(await data.free(bid, 'chatgpt', async () => 'fine'), 'fine', 'ChatGPT still works');
  const other = await addBusiness('Other');
  await assert.rejects(data.free(other, 'google', async () => 1), /Waiting for you/, 'another business: the same Debug Chrome');
  await store.setTask(bid, robot.robotTaskId(bid, 'google'), 'done');
  assert.equal(await data.free(bid, 'google', async () => 2), 2, 'solved: Google is read again');
});

/** A stand-in for the engines: Google gives `googleOk` pages, then its pace says wait; ChatGPT always answers. */
function engines(googleOk: number, log: string[]) {
  let g = 0;
  return async (_b: number, engine: any, question: string) => {
    if (engine !== 'chatgpt' && ++g > googleOk) throw new gp.PaceError(new Date(Date.now() + 30 * 60_000));
    log.push(`${engine}:${question}`);
    return { engine, query: question, text: 'An answer.', links: [], items: [], source: 'debug_chrome', at: '' } as any;
  };
}
const ctxOf = (id: number, input: Record<string, unknown>) =>
  ({ business: bid, run: id, input: { source: 'debug_chrome', ...input }, signal: new AbortController().signal, progress: () => {}, log: () => {} }) as any;

test('the AI answers check at Google’s pace: ChatGPT goes on, the check carries on later, and then asks only what’s left', async () => {
  await S.patchSite(bid, { first_pass: 'report' } as any);
  const first = await run('ai_check');
  const asked: string[] = [];
  const r: any = await ai.runAiCheck(ctxOf(first, {}), { ask: engines(3, asked), pauseMs: 0 });
  assert.equal(asked.filter((x) => x.startsWith('chatgpt')).length, 4, 'ChatGPT answered every question');
  assert.equal(asked.filter((x) => !x.startsWith('chatgpt')).length, 3, 'Google gave its 3 pages');
  assert.ok(r.output.carried, 'not complete: it carries on');
  assert.notEqual(r.output.complete, true);
  assert.match(r.summary, /7 of 12 answers in\. Flash reads Google at most 10 pages an hour, so it carries on at \d\d:\d\d by itself/);
  const [next] = await db.q(`SELECT id, input, run_at, status FROM runs WHERE business_id = $1 AND step = 'ai_check' AND status = 'queued'`, [bid]);
  assert.equal(next.input.carry, first, 'it carries on this piece of work');
  assert.ok(new Date(next.run_at).getTime() > Date.now() + 25 * 60_000, 'when the next Google page is free');

  const again: string[] = [];
  const r2: any = await ai.runAiCheck(ctxOf(Number(next.id), next.input), { ask: engines(99, again), pauseMs: 0 });
  assert.equal(again.length, 5, 'only the 5 Google answers it didn’t get');
  assert.ok(again.every((x) => !x.startsWith('chatgpt')));
  assert.equal(r2.output.complete, true);
});

test('in the first pass a robot check after more than half still waits for the owner, and carries on from there once solved', async () => {
  await S.patchSite(bid, { first_pass: 'report' } as any);
  const first = await run('ai_check', { engines: ['ai_overview', 'ai_mode'] });
  let g = 0;
  const wall = async (_b: number, engine: any, question: string) => {
    if (++g > 6) throw new dbg.EngineError('The page showed a bot check instead of results.', 'blocked');
    return { engine, query: question, text: 'An answer.', links: [], items: [], source: 'debug_chrome', at: '' } as any;
  };
  await assert.rejects(ai.runAiCheck(ctxOf(first, { engines: ['ai_overview', 'ai_mode'] }), { ask: wall, pauseMs: 0 }),
    /^Error: Waiting for you to solve the robot check on Google .*after 3 of 4 questions.*6 answers kept\.$/);
  const t: any = (await store.listTasks(bid)).find((x: any) => x.id === robot.robotTaskId(bid, 'google'));
  assert.deepEqual(t.resume.map((x: any) => [x.step, x.input.carry]), [['ai_check', first]]);
  // Solved: "I've solved it" carries on with the same engines, from where it stopped.
  await db.q(`UPDATE runs SET status = 'failed' WHERE id = $1`, [first]); // as the loop leaves it
  await store.setTask(bid, t.id, 'done');
  await robot.carryOn(bid, t);
  const [next] = await db.q(`SELECT id, input FROM runs WHERE business_id = $1 AND step = 'ai_check' AND status = 'queued'`, [bid]);
  const asked: string[] = [];
  const r: any = await ai.runAiCheck(ctxOf(Number(next.id), next.input), { ask: engines(99, asked), pauseMs: 0 });
  assert.equal(asked.length, 2, 'only question 4 on both Google engines');
  assert.equal(r.output.complete, true);
});

test('a task raised before 1.17.0 (the AI answers check "next time") carries it on too, from its last run', async () => {
  const last = await run('ai_check', { engines: ['ai_overview', 'ai_mode'], now: true });
  await store.putTask(bid, { id: robot.robotTaskId(bid, 'google'), kind: 'do', title: 'Help Flash past a robot check on Google', flow: 'seo_robot', tool: 'seo', site: 'google', resume: [], after: ['ai_check'] });
  const t: any = (await store.listTasks(bid)).find((x: any) => x.id === robot.robotTaskId(bid, 'google'));
  await db.q(`UPDATE runs SET status = 'done' WHERE id = $1`, [last]);
  assert.match(await robot.carryOn(bid, t), /the AI answers check \(only the questions it didn’t get to\)/);
  const [next] = await db.q(`SELECT input FROM runs WHERE business_id = $1 AND step = 'ai_check' AND status = 'queued'`, [bid]);
  assert.equal(next.input.carry, last);
  assert.deepEqual(next.input.engines, ['ai_overview', 'ai_mode']);
});
