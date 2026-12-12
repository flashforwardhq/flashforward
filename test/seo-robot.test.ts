// A robot check on the free path (SEO 1.7.0): a job that meets "are you a robot?" in debug Chrome asks the owner to
// solve it (one task per site), and once it's solved Flash carries on with the job that was stopped. Checked on a
// throwaway database (never data/postgres). Debug Chrome isn't started here.
// Run: npm test
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startDb, stopDb, reset, addBusiness } from './helpers.ts';
import { discardable } from '../frontend/lib/ready-kinds.ts';

let store: typeof import('../src/store.ts');
let ready: typeof import('../src/ready.ts');
let robot: typeof import('../modules/seo/lib/robot.ts');
let db: typeof import('../src/db.ts');
let bid = 0;

before(async () => {
  process.env.FF_DEBUG_CHROME_PORT = '9'; // never the owner's debug Chrome (9333): nothing listens here
  await startDb();
  store = await import('../src/store.ts');
  ready = await import('../src/ready.ts');
  robot = await import('../modules/seo/lib/robot.ts');
  db = await import('../src/db.ts');
});
after(stopDb);
beforeEach(async () => { await reset(); bid = await addBusiness('Pillar'); });

const run = async (step: string, input: unknown = {}) =>
  Number((await db.q(`INSERT INTO runs (business_id, tool, step, status, why, input) VALUES ($1, 'seo', $2, 'failed', 'x', $3) RETURNING id`, [bid, step, JSON.stringify(input)]))[0].id);
const task = async (id: string) => (await store.listTasks(bid)).find((t: any) => t.id === id) as any;

test('a job stopped by a robot check raises one task per site, and remembers what to carry on with', async () => {
  assert.ok(robot.isRobot('it shows a bot check'));
  assert.ok(!robot.isRobot('it shows a “too many requests” page'), 'a rate limit isn’t something to click through');
  await robot.raiseRobot(bid, 'google', await run('rank_watch', { week: '2026-W50' }));
  await robot.raiseRobot(bid, 'google', await run('rank_watch', { week: '2026-W50' }));
  await robot.raiseRobot(bid, 'google', await run('ai_check'));
  const t = await task(robot.robotTaskId(bid, 'google'));
  assert.equal(t.title, 'Help Flash past a robot check on Google');
  assert.equal(t.status, 'open');
  assert.deepEqual(t.resume.map((r: any) => r.step), ['rank_watch', 'ai_check'], 'the same job is remembered once; the AI answers check carries on too (1.17.0)');
  assert.ok(t.resume.every((r: any) => Number(r.input.carry) > 0), 'each carries on from the run that stopped');
  assert.deepEqual(t.after, []);
  assert.equal(discardable({ kind: 'task', task: t }), false, 'Google is needed: it can be moved, not discarded');
  await robot.raiseRobot(bid, 'chatgpt', await run('ai_check'));
  assert.equal(discardable({ kind: 'task', task: await task(robot.robotTaskId(bid, 'chatgpt')) }), false, 'ChatGPT too, since 1.17.0 (owner’s call 2026-12-12)');
});

test('"I’ve solved it" looks again; while it isn’t solved the task stays open and nothing restarts', async () => {
  await robot.raiseRobot(bid, 'google', await run('rank_watch'));
  const t = await task(robot.robotTaskId(bid, 'google'));
  assert.deepEqual(ready.allowedFor({ kind: 'task', task: t }), ['check', 'research', 'later'], 'strict and needed: only its check closes it, never discarded');
  const r = await ready.checkTask(bid, t); // debug Chrome isn't running in the test
  assert.equal(r.closed, false);
  assert.match(r.text, /Not yet: Google: debug Chrome isn’t running[\s\S]*Open the window/);
  assert.equal((await db.q(`SELECT count(*)::int AS n FROM runs WHERE business_id = $1 AND status = 'queued'`, [bid]))[0].n, 0);
});

test('once solved, the stopped job starts again (once, even if it’s already queued) and the owner is told what’s next', async () => {
  await robot.raiseRobot(bid, 'google', await run('rank_watch', { week: '2026-W50' }));
  const ai = await run('ai_check', { engines: ['ai_overview', 'ai_mode'] });
  await robot.raiseRobot(bid, 'google', ai);
  const t = await task(robot.robotTaskId(bid, 'google'));
  const said = await robot.carryOn(bid, t);
  assert.match(said, /carrying on with watching your rankings and the AI answers check \(only the questions it didn’t get to\) now\./);
  await robot.carryOn(bid, t);
  const queued = await db.q(`SELECT input FROM runs WHERE business_id = $1 AND step = 'rank_watch' AND status = 'queued'`, [bid]);
  assert.equal(queued.length, 1);
  assert.equal(queued[0].input.week, '2026-W50', 'with the same input it had');
  const [check] = await db.q(`SELECT input FROM runs WHERE business_id = $1 AND step = 'ai_check' AND status = 'queued'`, [bid]);
  assert.deepEqual(check.input.engines, ['ai_overview', 'ai_mode'], 'the same engines');
  assert.equal(check.input.carry, ai, 'from where it stopped');
});

test('every free read asks for help: a robot check anywhere raises the task, and the caller still sees the error', async () => {
  const data = await import('../modules/seo/lib/data.ts');
  const dbg = await import('../modules/seo/lib/debug-chrome.ts');
  // The same error debug Chrome's readers throw on Google's robot check (debug-chrome.ts).
  await assert.rejects(data.free(bid, 'google', async () => { throw new dbg.EngineError('The page showed a bot check instead of results.', 'blocked'); }), /bot check/);
  assert.equal((await task(robot.robotTaskId(bid, 'google')))?.status, 'open');
  // A rate limit isn't something to click through: no task.
  await assert.rejects(data.free(bid, 'chatgpt', async () => { throw new dbg.EngineError('The page showed a “too many requests” page instead of results.', 'blocked'); }));
  assert.equal(await task(robot.robotTaskId(bid, 'chatgpt')), undefined);
  // Every free read in data.ts goes through it.
  const src = (await import('node:fs')).readFileSync(new URL('../modules/seo/lib/data.ts', import.meta.url), 'utf8');
  assert.deepEqual(src.match(/await dbg\.(googleSerp|googleAiMode|chatgpt)\(/g) ?? [], [], 'no debug Chrome read outside free()');
});

// SEO 1.16.4 (2026-12-12): Google let a popular search ("what is seo") through while it still refused the job's own
// searches, so the task's window showed no check, "I've solved it" passed, and the next job was refused again.
test('the robot task opens and re-checks the page the job was refused on, not a fixed one', async () => {
  const dbg = await import('../modules/seo/lib/debug-chrome.ts');
  const plain = dbg.serpUrl('ai social media manager');
  assert.equal(plain, 'https://www.google.com/search?q=ai%20social%20media%20manager&hl=en&gl=us');
  assert.doesNotMatch(plain, /num=|pws=/, 'Google sends a search with num= or pws=0 to its robot page');
  assert.equal(robot.robotPage('google', null), robot.ROBOT_SITES.google.url, 'nothing refused yet: the fixed page');
  assert.equal(robot.robotPage('google', 'https://www.google.com/search?q=saved'), 'https://www.google.com/search?q=saved', 'after a restart: the page saved on the task');
  dbg.rememberBlocked(plain);
  assert.equal(robot.robotPage('google', 'https://www.google.com/search?q=saved'), plain, 'this session’s refused page comes first');
  assert.equal(robot.robotPage('chatgpt', null), robot.ROBOT_SITES.chatgpt.url, 'a Google refusal doesn’t move ChatGPT’s page');
  await robot.raiseRobot(bid, 'google', await run('rank_watch'));
  const id = robot.robotTaskId(bid, 'google');
  assert.equal((await task(id)).url, plain, 'the refused page is saved on the task');
  await store.setTask(bid, id, 'done');
  await robot.raiseRobot(bid, 'google', await run('rank_watch'));
  assert.equal((await task(id)).url, plain, 'and kept when the task comes back');
});
