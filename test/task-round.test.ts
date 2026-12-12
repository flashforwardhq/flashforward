// A task raised again after it was closed is a new time of it (app 1.15.1): it gets its own chat, and the chat of the
// time before stays as history. The owner reopening it, an undo, a flow that closes and reopens it in one go, and
// "done, Flash confirms it later" coming back keep the same chat. Runs on a throwaway database. Run: npm test
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startDb, stopDb, reset, addBusiness } from './helpers.ts';

let store: typeof import('../src/store.ts');
let db: typeof import('../src/db.ts');
let robot: typeof import('../modules/seo/lib/robot.ts');
let bid = 0;

before(async () => {
  await startDb();
  store = await import('../src/store.ts');
  db = await import('../src/db.ts');
  robot = await import('../modules/seo/lib/robot.ts');
});
after(stopDb);
beforeEach(async () => { await reset(); bid = await addBusiness('Pillar'); });

const task = async (id: string): Promise<any> => (await store.listTasks(bid)).find((x: any) => x.id === id);
const chatFor = async (id: string, round?: number) => {
  const cid = `c-${Math.random().toString(36).slice(2, 8)}`;
  await db.q(`INSERT INTO chats (id, business_id, title, msgs) VALUES ($1, $2, 'x', $3)`,
    [cid, bid, JSON.stringify([{ from: 'flash', card: { type: 'task', id, ...(round ? { round } : {}) } }, { from: 'flash', text: 'The task is closed.' }])]);
  return cid;
};

test('a robot check again after it was solved: a new time of the task, with its own chat', async () => {
  const id = robot.robotTaskId(bid, 'google');
  await robot.raiseRobot(bid, 'google');
  let t = await task(id);
  assert.equal(t.round, undefined, 'the first time has no round');
  const first = await chatFor(id);
  assert.equal(await store.taskChat(bid, id), first);

  await store.setTask(bid, id, 'done', 'Checked by Flash: Google opens');
  await robot.raiseRobot(bid, 'google'); // Google asks again the next day
  t = await task(id);
  assert.equal(t.status, 'open');
  assert.equal(t.round, 1);
  assert.ok(t.back_at && t.closed_at, 'when it came back, and when it was closed');
  assert.equal(await store.taskChat(bid, id), null, 'yesterday’s chat isn’t this time’s');
  const second = await chatFor(id, 1);
  assert.equal(await store.taskChat(bid, id), second);

  await robot.raiseRobot(bid, 'google'); // raised again while still open: the same time, the same chat
  assert.equal((await task(id)).round, 1, 'a module writing the task again keeps its round');
  assert.equal(await store.taskChat(bid, id), second);
});

test('the owner reopening a task, an undo, or a flow reopening it in one go: the same chat', async () => {
  await store.putTask(bid, { id: 't-a', kind: 'fix', title: 'Sign in', flow: 'retry_step' });
  const chat = await chatFor('t-a');
  await store.setTask(bid, 't-a', 'done');
  await store.setTask(bid, 't-a', 'open', '', { again: false });
  assert.equal((await task('t-a')).round, undefined);
  assert.equal(await store.taskChat(bid, 't-a'), chat);
});

test('a discarded task: Bring back keeps its chat; its module raising it again later is a new time', async () => {
  await store.putTask(bid, { id: 't-b', kind: 'fix', title: 'Chrome stopped working for Flash', flow: 'chrome' });
  await store.discardTask(bid, 't-b', 'not now');
  await store.setTask(bid, 't-b', 'open', '', { again: false }); // History → Bring back (the dashboard's own route)
  let t = await task('t-b');
  assert.equal(t.round, undefined);
  assert.equal(t.discarded_at, undefined);
  await store.discardTask(bid, 't-b', 'not now');
  await store.setTask(bid, 't-b', 'open'); // Chrome broke again, days later
  t = await task('t-b');
  assert.equal(t.round, 1);
});

test('“done, Flash confirms it later” coming back the same day keeps its chat: that was the promise', async () => {
  await store.putTask(bid, { id: 't-c', kind: 'fix', title: 'Publish the fix', flow: 'seo_publish' });
  await store.setTask(bid, 't-c', 'done', 'Done; Flash confirms it later');
  await store.patchTask(bid, 't-c', { flash_note: { at: new Date().toISOString(), ok: true, check: true, later: true, saw: 'published' } });
  await store.setTask(bid, 't-c', 'open'); // the live page doesn't show it
  assert.equal((await task('t-c')).round, undefined);
  // The same promise a week on isn't one any more: that's a new time.
  await store.setTask(bid, 't-c', 'done');
  await db.q(`UPDATE tasks SET done_at = now() - interval '7 days' WHERE business_id = $1 AND id = 't-c'`, [bid]);
  await store.setTask(bid, 't-c', 'open');
  assert.equal((await task('t-c')).round, 1);
});

test('the server’s route for the dashboard reopens in the same chat', async () => {
  const src = await (await import('node:fs/promises')).readFile(new URL('../src/server.ts', import.meta.url), 'utf8');
  assert.match(src, /store\.setTask\(bid, id, b\.status, b\.note \?\? '', \{ again: false \}\)/);
});
