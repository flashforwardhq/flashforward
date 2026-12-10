// Ready for you, from any chat (app 1.2.0): "Later" hides a task or an approval until its day, a discarded task is kept
// (done, with when) and can come back, and a module re-saving its task doesn't undo either. Run: npm test
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startDb, stopDb, reset, addBusiness } from './helpers.ts';

let store: typeof import('../src/store.ts');
let flash: typeof import('../src/flash.ts');
let bid = 0;

before(async () => {
  await startDb();
  store = await import('../src/store.ts');
  flash = await import('../src/flash.ts');
});
after(stopDb);
beforeEach(async () => { await reset(); bid = await addBusiness('Pillar'); });

const day = (n: number) => new Date(Date.now() + n * 864e5);

test('a task moved later keeps its day when its module saves it again, and comes back when cleared', async () => {
  await store.putTask(bid, { id: 't-x', kind: 'do', title: 'Decide on /tools', flow: 'seo_task', seoTask: 1 });
  assert.ok(await store.setTaskLater(bid, 't-x', day(30)));
  // The module re-saves the task (putTask replaces its payload): Later stays.
  await store.putTask(bid, { id: 't-x', kind: 'do', title: 'Decide on /tools', flow: 'seo_task', seoTask: 1, sub: 'new words' });
  let t: any = (await store.listTasks(bid)).find((x: any) => x.id === 't-x');
  assert.ok(t.later && new Date(t.later).getTime() > Date.now(), 'still later');
  assert.equal(t.sub, 'new words');
  await store.setTaskLater(bid, 't-x', null);
  t = (await store.listTasks(bid)).find((x: any) => x.id === 't-x');
  assert.equal(t.later, undefined);
});

test('a discarded task is done with when; opening it again clears that', async () => {
  await store.putTask(bid, { id: 't-y', kind: 'do', title: 'Connect Instagram' });
  assert.ok(await store.discardTask(bid, 't-y', 'not using Instagram'));
  let t: any = (await store.listTasks(bid)).find((x: any) => x.id === 't-y');
  assert.equal(t.status, 'done');
  assert.ok(t.discarded_at);
  assert.match(t.note, /Discarded by you: not using Instagram/);
  await store.putTask(bid, { id: 't-y', kind: 'do', title: 'Connect Instagram' }); // re-saved: stays discarded
  assert.ok((await store.listTasks(bid)).find((x: any) => x.id === 't-y')!.discarded_at);
  await store.setTask(bid, 't-y', 'open'); // brought back, or raised again by its module
  t = (await store.listTasks(bid)).find((x: any) => x.id === 't-y');
  assert.equal(t.status, 'open');
  assert.equal(t.discarded_at, undefined);
});

test('an approval moved later leaves Ready for you until its day; deciding on it clears Later', async () => {
  await store.putItem(bid, { id: 'r-a', tool: 'seo', kind: 'fix', title: 'Fix the title', status: 'ready' } as any);
  await store.putItem(bid, { id: 'r-b', tool: 'seo', kind: 'fix', title: 'Fix the meta', status: 'ready' } as any);
  assert.ok(await store.setItemLater(bid, 'r-a', day(7)));
  let st: any = await store.state(bid);
  assert.deepEqual(st.ready.map((i: any) => i.id), ['r-b']);
  assert.deepEqual(st.laterItems.map((i: any) => i.id), ['r-a']);
  // Its day came: back by itself.
  assert.ok(await store.setItemLater(bid, 'r-a', day(-0.01)));
  st = await store.state(bid);
  assert.deepEqual(st.ready.map((i: any) => i.id).sort(), ['r-a', 'r-b']);
  await store.setItemLater(bid, 'r-a', day(7));
  await store.moveItem(bid, 'r-a', 'approve');
  assert.equal((await store.getItem(bid, 'r-a'))!.later, undefined);
  assert.equal(await store.setItemLater(bid, 'r-a', day(3)), false, 'only a waiting approval can be moved');
});

test('the chat prompt offers PROPOSE only for something in Ready for you, with today for the dates and only its steps', () => {
  assert.equal(flash.proposeLines(null), '');
  const t = flash.proposeLines({ kind: 'task', ask: 'do', title: 'Decide on /tools', allowed: ['done', 'research', 'later', 'discard'] }, new Date('2026-12-05T12:00:00'));
  assert.match(t, /Today is Saturday 2026-12-05/);
  assert.match(t, /PROPOSE \{"say"/);
  for (const k of ['done', 'research', 'later', 'discard']) assert.match(t, new RegExp(`\\{"do":"${k}"`));
  assert.doesNotMatch(t, /"do":"save"|"do":"change"|"do":"approve"/);
  assert.match(t, /nothing happens before they say yes/);
  assert.match(flash.proposeLines({ kind: 'approval', title: 'Post', dated: 'Goes up Mon 7 Dec, 19:30' }), /moving it later moves it to the new day/);
  // A question: save, never change; an essential: never discard.
  const q = flash.proposeLines({ kind: 'task', ask: 'tell', title: 'Who signs the guides?', allowed: ['save', 'research', 'later'], discardable: false });
  assert.match(q, /"do":"save"/);
  assert.doesNotMatch(q, /"do":"change"|"do":"discard"/);
  assert.match(q, /can.t be discarded/);
  assert.match(q, /nothing to change/);
});
