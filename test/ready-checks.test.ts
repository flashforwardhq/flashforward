// Ready for you → tasks that check themselves (app 1.6.0, SEO & AEO 1.5.0). "It's done" (or the task's own button) runs
// the task's check; it closes only if the check passes. A check that is a job waits under With Flash, and its result
// is written on the task and in its chat when the job ends. Checked on a throwaway database (never data/postgres): the
// loop isn't started, so checks' jobs are only queued, and their ends are written here by hand. No agent is called.
// Run: npm test
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startDb, stopDb, reset, addBusiness } from './helpers.ts';
import { allowedSteps, checkSteps, takeProposal } from '../frontend/lib/ready-kinds.ts';

let store: typeof import('../src/store.ts');
let ready: typeof import('../src/ready.ts');
let db: typeof import('../src/db.ts');
let bid = 0;

before(async () => {
  await startDb();
  store = await import('../src/store.ts');
  ready = await import('../src/ready.ts');
  db = await import('../src/db.ts');
});
after(stopDb);
beforeEach(async () => { await reset(); bid = await addBusiness('Pillar'); });

const taskOf = async (id: string) => (await store.listTasks(bid)).find((x: any) => x.id === id) as any;
const chatMsgs = async (id: string) => ((await db.q(`SELECT msgs FROM chats WHERE business_id = $1 AND id = $2`, [bid, id]))[0]?.msgs ?? []) as any[];
/** The check's job ends the way the heartbeat would end it. */
const end = (run: number, status: 'done' | 'failed' | 'skipped', o: { summary?: string; error?: string; output?: unknown } = {}) =>
  db.q(`UPDATE runs SET status = $2, summary = $3, error = $4, output = $5, ended_at = now() WHERE id = $1`, [run, status, o.summary ?? '', o.error ?? '', JSON.stringify(o.output ?? null)]);
const runOf = async (id: number) => (await db.q(`SELECT tool, step, status, input FROM runs WHERE id = $1`, [id]))[0];

test('what Flash may propose: a check for tasks that have one; "close it anyway" only when the task isn\'t strict', async () => {
  const task = (t: any) => ({ kind: 'task' as const, task: t });
  assert.deepEqual(allowedSteps(task({ kind: 'fix', flow: 'retry_step' }), ready.capsOf({ flow: 'retry_step' })), ['check', 'research', 'later', 'discard']);
  assert.deepEqual(allowedSteps(task({ kind: 'do', flow: 'seo_setup' }), ready.capsOf({ flow: 'seo_setup', tool: 'seo' })), ['check', 'research', 'later', 'discard']);
  assert.deepEqual(allowedSteps(task({ kind: 'do', flow: 'seo_task' }), ready.capsOf({ flow: 'seo_task', tool: 'seo' })), ['check', 'done', 'research', 'later', 'discard']);
  assert.deepEqual(allowedSteps(task({ kind: 'do' }), ready.capsOf({})), ['done', 'research', 'later', 'discard'], 'a task with nothing to check: "it\'s done" closes it');
  // Checking it and closing it by hand at once: the check decides.
  assert.deepEqual(checkSteps([{ do: 'check' }, { do: 'done' }], ['check', 'done']).ok, [{ do: 'check' }]);
  assert.deepEqual(takeProposal('ok\nPROPOSE {"say":"Check it","steps":[{"do":"check"}]}').proposal?.steps, [{ do: 'check' }]);
});

test('"try again" tasks: the check is the step run again; the task stays open under With Flash, and closes only once it works', async () => {
  await store.putTask(bid, { id: 't-r', kind: 'fix', title: 'Reading your website keeps failing', flow: 'retry_step', tool: 'business', step: 'read_site', input: { url: 'https://pillar.example' } });
  await store.putChat(bid, 'c-r', 'Task', [{ from: 'flash', text: 'It keeps failing', card: { type: 'task', id: 't-r' } }]);
  const s = (await ready.loadSubject(bid, { task: 't-r' }))!;
  const { proposal } = await ready.propose(bid, 'c-r', s, { say: 'Try it again', steps: [{ do: 'check' }] });
  const { outcome } = await ready.confirm(bid, proposal.id);
  assert.equal(outcome.closed, false, 'not closed when it starts (it used to be)');
  const run = outcome.checking!;
  assert.deepEqual({ ...(await runOf(run)), input: undefined }, { tool: 'business', step: 'read_site', status: 'queued', input: undefined });
  assert.equal((await taskOf('t-r')).status, 'open');
  let st: any = await store.state(bid);
  assert.deepEqual(st.checking.map((c: any) => c.task), ['t-r'], 'under With Flash');

  await ready.settleChecks(bid); // still running: nothing yet
  assert.equal((await taskOf('t-r')).checking.run, run);

  await end(run, 'done', { summary: 'Read 14 pages of pillar.example' });
  await ready.settleChecks(bid);
  await ready.settleChecks(bid); // a second tab, or the plan: written once
  const t = await taskOf('t-r');
  assert.equal(t.status, 'done');
  assert.match(t.note, /Checked by Flash: Read 14 pages/);
  assert.equal(t.checking, undefined);
  const mine = (await chatMsgs('c-r')).filter((m) => m.srv === `check-${run}`);
  assert.equal(mine.length, 1);
  assert.match(mine[0].text, /It works: Read 14 pages/);
  st = await store.state(bid);
  assert.deepEqual(st.checking, []);
});

test('a check that fails: the task stays open with what Flash saw; a strict one says it can\'t be closed anyway', async () => {
  await store.putTask(bid, { id: 't-g', kind: 'fix', title: 'Sign in to Google in FlashForward’s Chrome', flow: 'retry_step', tool: 'seo', step: 'gsc_read', input: {} });
  const r = await ready.checkTask(bid, await taskOf('t-g'), 'c-g');
  await end(r.run!, 'failed', { error: 'Google asks to choose an account' });
  await ready.settleChecks(bid);
  const t = await taskOf('t-g');
  assert.equal(t.status, 'open');
  assert.equal(t.flash_note.ok, false);
  assert.match(t.flash_note.saw, /choose an account/);
  // No chat was opened for it: nothing written anywhere else, and nothing breaks.
  assert.equal((await chatMsgs('c-g')).length, 0);
  // Strict: closing it by hand isn't on offer.
  const s = (await ready.loadSubject(bid, { task: 't-g' }))!;
  const p = await ready.propose(bid, 'c-g', s, { say: 'Close it', steps: [{ do: 'done' }] });
  assert.equal(p.proposal, null);
});

test('stopped under With Flash: the task stays open and says the check didn\'t finish', async () => {
  await store.putTask(bid, { id: 't-s', kind: 'fix', title: 'Reading your website keeps failing', flow: 'retry_step', tool: 'business', step: 'read_site', input: {} });
  const r = await ready.checkTask(bid, await taskOf('t-s'), '');
  const { stopRun } = await import('../src/heartbeat.ts');
  await stopRun(r.run!, bid);
  await ready.settleChecks(bid);
  const t = await taskOf('t-s');
  assert.equal(t.status, 'open');
  assert.match(t.flash_note.saw, /stopped/);
});

test('your Game plan task: "it\'s done" checks its proof on the live site; not yet keeps it open, and you can still close it anyway', async () => {
  const S = await import('../modules/seo/lib/store.ts');
  await S.addTasks(bid, [{ title: 'Undo the change on /pricing', why: 'The old title did better', steps: [['you', 'Open History and press Undo']], proof: 'The page shows its old version again', who: 'you', kind: 'fix', impact: 'medium', pages: ['/pricing'], check_id: 'undo:/pricing', due: null }], { from: 'test' });
  const [row] = await db.q(`SELECT id FROM seo_tasks WHERE business_id = $1`, [bid]);
  await store.putTask(bid, { id: 't-u', kind: 'do', title: 'Undo the change on /pricing', flow: 'seo_task', tool: 'seo', seoTask: Number(row.id) });
  await store.putChat(bid, 'c-u', 'Task', [{ from: 'flash', text: 'Undo it', card: { type: 'task', id: 't-u' } }]);

  let s = (await ready.loadSubject(bid, { task: 't-u' }))!;
  const p1 = (await ready.propose(bid, 'c-u', s, { say: 'Check it', steps: [{ do: 'check' }] })).proposal;
  const run1 = (await ready.confirm(bid, p1.id)).outcome.checking!;
  assert.equal((await runOf(run1)).step, 'check_proof');
  await end(run1, 'done', { output: { verdict: 'not_yet', saw: '/pricing still shows the new title.', next: 'Press Undo in History.' } });
  await ready.settleChecks(bid);
  assert.equal((await taskOf('t-u')).status, 'open');
  const said = (await chatMsgs('c-u')).find((m) => m.srv === `check-${run1}`).text;
  assert.match(said, /Not yet: \/pricing still shows the new title/);
  assert.match(said, /What’s left:\*\* Press Undo/);
  assert.match(said, /close it/, 'not strict: it says the owner can close it anyway');
  assert.equal((await S.getTask(bid, Number(row.id))).status === 'done', false);

  // "Close it anyway": allowed, and it closes the Game plan task too.
  s = (await ready.loadSubject(bid, { task: 't-u' }))!;
  const p2 = (await ready.propose(bid, 'c-u', s, { say: 'Close it', steps: [{ do: 'done' }] })).proposal;
  assert.ok(p2);
  await ready.confirm(bid, p2.id);
  assert.equal((await taskOf('t-u')).status, 'done');
  assert.equal((await S.getTask(bid, Number(row.id))).status, 'done');
});

test('your Game plan task, checked: done closes it with what Flash saw; "later" closes it as to be confirmed', async () => {
  const S = await import('../modules/seo/lib/store.ts');
  await S.addTasks(bid, [
    { title: 'Add the logo to Google Business', why: 'x', steps: [], proof: 'The profile shows the logo', who: 'you', kind: 'fix', impact: 'low', pages: [], check_id: 'a', due: null },
    { title: 'Ask Google to re-crawl /pricing', why: 'x', steps: [], proof: 'Next week’s indexing report shows it', who: 'you', kind: 'fix', impact: 'low', pages: [], check_id: 'b', due: null },
  ], { from: 'test' });
  const rows = await db.q(`SELECT id, check_id FROM seo_tasks WHERE business_id = $1 ORDER BY id`, [bid]);
  for (const r of rows) await store.putTask(bid, { id: `t-${r.check_id}`, kind: 'do', title: r.check_id, flow: 'seo_task', tool: 'seo', seoTask: Number(r.id) });

  const a = await ready.checkTask(bid, await taskOf('t-a'), '');
  await end(a.run!, 'done', { output: { verdict: 'done', saw: 'The profile shows the new logo.', next: '' } });
  const b = await ready.checkTask(bid, await taskOf('t-b'), '');
  await end(b.run!, 'done', { output: { verdict: 'later', saw: 'The re-crawl request can only be seen in next week’s report.', next: '' } });
  await ready.settleChecks(bid);
  assert.match((await taskOf('t-a')).note, /Checked by Flash: The profile shows the new logo/);
  assert.match((await taskOf('t-b')).note, /Done; Flash confirms it later/);
  for (const r of rows) assert.equal((await S.getTask(bid, Number(r.id))).status, 'done');
});

test('your Game plan task: a check that couldn\'t run never counts as done', async () => {
  const S = await import('../modules/seo/lib/store.ts');
  await S.addTasks(bid, [{ title: 'Fix the footer link', why: 'x', steps: [], proof: 'The link works', who: 'you', kind: 'fix', impact: 'low', pages: [], check_id: 'f', due: null }], { from: 'test' });
  const [row] = await db.q(`SELECT id FROM seo_tasks WHERE business_id = $1`, [bid]);
  await store.putTask(bid, { id: 't-f', kind: 'do', title: 'Fix the footer link', flow: 'seo_task', tool: 'seo', seoTask: Number(row.id) });
  const r = await ready.checkTask(bid, await taskOf('t-f'), '');
  await end(r.run!, 'failed', { error: 'The check didn’t give a clear answer.' });
  await ready.settleChecks(bid);
  assert.equal((await taskOf('t-f')).status, 'open');
  assert.notEqual((await S.getTask(bid, Number(row.id))).status, 'done');
});

test('the proof check reads only a clear verdict', async () => {
  const { readVerdict } = await import('../modules/seo/lib/check.ts');
  assert.deepEqual(readVerdict('{"verdict":"done","saw":"It shows.","next":"ignored"}'), { verdict: 'done', saw: 'It shows.', next: '' });
  assert.throws(() => readVerdict('Looks done to me!'), /clear answer/);
  assert.throws(() => readVerdict('{"verdict":"probably","saw":"x","next":""}'), /whether it’s done/);
  assert.throws(() => readVerdict('{"verdict":"done","saw":"","next":""}'), /what it saw/);
});

test('setup: "it\'s done" runs the same check as the card\'s button; a step that is a form says so and starts nothing', async () => {
  await store.putTask(bid, { id: 't-web', kind: 'do', title: 'Connect your website and set your goals', flow: 'seo_setup', tool: 'seo', group: 'website' });
  const r1 = await ready.checkTask(bid, await taskOf('t-web'), '');
  assert.equal(r1.run, undefined);
  assert.equal(r1.closed, false);
  assert.match(r1.text, /filled in on the card/);
  assert.match(r1.text, /FlashForward needs this/, 'strict');

  await store.putTask(bid, { id: 't-pc', kind: 'do', title: 'Get your computer ready for SEO & AEO', flow: 'seo_setup', tool: 'seo', group: 'computer' });
  const r2 = await ready.checkTask(bid, await taskOf('t-pc'), '');
  assert.equal((await runOf(r2.run!)).step, 'check_chrome', 'the job the card’s “Check Chrome” button starts');
  await end(r2.run!, 'failed', { error: 'No Chrome profile has the Claude extension' });
  await ready.settleChecks(bid);
  const t = await taskOf('t-pc');
  assert.equal(t.status, 'open');
  assert.match(t.flash_note.saw, /Claude extension/);
});

test('"Sign in to Claude Code again": checked by itself while it\'s open', async () => {
  await db.q(`INSERT INTO settings (key, value) VALUES ('agent_setup', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [JSON.stringify({ id: 'claude', browser: 'skipped' })]);
  const { core } = await import('../src/tools/core.ts');
  const b = await store.getBusinessRow(bid);
  const keys = async () => (await core.plan!({ businesses: [b as any] })).map((p) => p.key);
  assert.equal((await keys()).filter((k) => k.includes(':signin:')).length, 0, 'nothing extra while signed in');
  await store.putTask(bid, { id: `t-agent-signin-${bid}`, kind: 'fix', title: 'Sign in to Claude Code again', flow: 'retry_step', tool: 'core', step: 'check', input: {} });
  assert.equal((await keys()).filter((k) => k.includes(':signin:')).length, 1, 'a check, about every 15 minutes');
});
