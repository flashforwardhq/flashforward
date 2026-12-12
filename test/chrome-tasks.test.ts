// The Chrome tasks (app 1.12.0, onboarding phase 4). Chrome put off at the start ("Set up later") gets a task,
// "Connect Chrome so Flash can work in it", that closes once a check passes. Chrome that was connected and then broke
// for a job (the extension off, Chrome closed) gets "Chrome stopped working for Flash", with why, closed by a check or
// the next Chrome run that works. Only Chrome's own state counts, never words a page wrote.
// On a throwaway database (never data/postgres). No agent and no Chrome are used: runs' outcomes are made up here.
// Run: npm test
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startDb, stopDb, reset, addBusiness } from './helpers.ts';

let store: typeof import('../src/store.ts');
let ready: typeof import('../src/ready.ts');
let tasks: typeof import('../src/chrome-tasks.ts');
let db: typeof import('../src/db.ts');
let core: typeof import('../src/tools/core.ts').core;
let a = 0, b = 0;
const fine = { chrome: true, extension: true, linked: true }; // this Mac, as explainChrome sees it

before(async () => {
  await startDb();
  store = await import('../src/store.ts');
  ready = await import('../src/ready.ts');
  tasks = await import('../src/chrome-tasks.ts');
  db = await import('../src/db.ts');
  core = (await import('../src/tools/core.ts')).core;
});
after(stopDb);
beforeEach(async () => { await reset(); await db.q(`DELETE FROM settings WHERE key = 'agent_setup'`); a = await addBusiness('Pillar'); b = await addBusiness('Second'); });

const setBrowser = (browser: string) => db.q(`INSERT INTO settings (key, value) VALUES ('agent_setup', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
  [JSON.stringify({ id: 'claude', version: '2.1', browser, revision: 'r1' })]);
const task = async (bid: number, id: string) => (await store.listTasks(bid)).find((x: any) => x.id === id) as any;

test('"Set up later": every business gets "Connect Chrome…", with the Chrome check; a check that passes closes it', async () => {
  await setBrowser('skipped');
  await tasks.syncChromeTasks();
  for (const bid of [a, b]) {
    const t = await task(bid, tasks.connectId(bid));
    assert.equal(t?.status, 'open');
    assert.equal(t.flow, 'chrome');
    assert.equal(t.step, 'chrome_check');
    assert.match(t.sub, /Set up later/);
  }
  assert.deepEqual(ready.capsOf(await task(a, tasks.connectId(a))), { save: false, done: false, check: true, strict: true }, 'closes only when Chrome really works');
  await tasks.syncChromeTasks(); // again: still one task
  assert.equal((await store.listTasks(a)).filter((x: any) => x.flow === 'chrome').length, 1);
  await setBrowser('connected');
  await tasks.syncChromeTasks();
  assert.equal((await task(a, tasks.connectId(a))).status, 'done');
  assert.equal((await task(b, tasks.connectId(b))).status, 'done');
});

test('a discarded "Connect Chrome…" isn\'t raised again by itself; another agent not checked yet opens it again', async () => {
  await setBrowser('skipped');
  await tasks.syncChromeTasks();
  await store.discardTask(a, tasks.connectId(a), 'later');
  await tasks.syncChromeTasks();
  assert.equal((await task(a, tasks.connectId(a))).status, 'done', 'the owner decided');
  await setBrowser('connected'); await tasks.syncChromeTasks();
  await setBrowser('pending'); await tasks.syncChromeTasks();
  const t = await task(b, tasks.connectId(b));
  assert.equal(t.status, 'open', 'closed by a check, opened again for the agent chosen now');
  assert.match(t.sub, /hasn’t been checked/);
});

test('Chrome connected, then a job can\'t reach Claude in Chrome: "Chrome stopped working for Flash" with why; the next run that works closes it', async () => {
  await setBrowser('connected');
  await tasks.afterChromeRun('claude', { ok: true, text: 'I could not connect.', chrome: { status: 'connected', errors: ['Browser extension is not connected. Please ensure the Claude browser extension is installed and running.'] } }, fine);
  for (const bid of [a, b]) {
    const t = await task(bid, tasks.brokenId(bid));
    assert.equal(t?.status, 'open');
    assert.equal(t.kind, 'fix');
    assert.equal(t.code, 'not_connected');
    assert.match(t.sub, /couldn’t reach Claude in Chrome/);
  }
  // The extension gone since: the same task, its reason brought up to date.
  await tasks.afterChromeRun('claude', { ok: false, error: 'exit 1', chrome: { status: 'failed', errors: [] } }, { ...fine, extension: false });
  assert.equal((await task(a, tasks.brokenId(a))).code, 'no_extension');
  assert.equal((await store.listTasks(a)).filter((x: any) => x.flow === 'chrome').length, 1);
  await tasks.afterChromeRun('claude', { ok: true, text: 'Done.', chrome: { status: 'connected', errors: [] } }, fine);
  assert.equal((await task(a, tasks.brokenId(a))).status, 'done');
  assert.equal((await task(b, tasks.brokenId(b))).status, 'done');
  // Broken again later: the same task opens again.
  await tasks.afterChromeRun('claude', { ok: false, error: 'x', chrome: { status: 'missing', errors: [] } }, fine);
  assert.equal((await task(a, tasks.brokenId(a))).status, 'open');
});

test('only Chrome\'s own state counts: a page saying "signed out", a page\'s error, a timeout or the agent\'s usage limit raise nothing', async () => {
  await setBrowser('connected');
  const quiet = [
    { ok: false, error: 'No answer in 10 minutes', text: 'Google says you are signed out. Please sign in.', chrome: { status: 'connected', errors: [] } },
    { ok: true, text: 'Done.', chrome: { status: 'connected', errors: ['No element found matching "Export"'] } },
    { ok: false, error: 'Claude usage limit reached. Your limit will reset at 5pm.', chrome: { status: 'connected', errors: [] } },
    { ok: false, error: 'Stopped.', chrome: { status: 'failed', errors: [] } },
  ];
  for (const r of quiet) await tasks.afterChromeRun('claude', r, fine);
  assert.equal(await task(a, tasks.brokenId(a)), undefined);
});

test('Chrome not connected yet: a broken run raises no second task ("Connect Chrome…" covers it)', async () => {
  await setBrowser('skipped');
  await tasks.afterChromeRun('claude', { ok: false, error: 'x', chrome: { status: 'failed', errors: [] } }, fine);
  assert.equal(await task(a, tasks.brokenId(a)), undefined);
});

test('FlashForward\'s own Chrome (Codex) didn\'t start for a job: the task says the reason it gave', async () => {
  await setBrowser('connected');
  await tasks.afterChromeRun('codex', { ok: false, error: 'Port 9334 is used by another FlashForward.', launch: true });
  assert.match((await task(a, tasks.brokenId(a))).sub, /Port 9334 is used by another FlashForward\./);
});

test('the Chrome tasks\' check is a job: core.chrome_check, quick, started by the owner, any hour', async () => {
  const s = core.steps.chrome_check;
  assert.ok(s?.manual && s.anytime && s.lane === 'quick' && !s.thinks);
  await setBrowser('skipped');
  await tasks.syncChromeTasks();
  const r = await ready.checkTask(a, await task(a, tasks.connectId(a)));
  assert.ok(r.run && !r.closed);
  const [run] = await db.q(`SELECT tool, step FROM runs WHERE id = $1`, [r.run]);
  assert.deepEqual({ ...run }, { tool: 'core', step: 'chrome_check' });
});
