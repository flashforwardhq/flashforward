// FlashForward's own tools for chats (src/app-tools.ts): the agent changes Your business through them and reads what
// really happened; the chat shows their receipts. The Mehbooba case (2026-12-15): a must-include rule saved under
// Never say moves to Must include when the owner says so, and the receipt says it moved.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startDb, stopDb, reset } from './helpers.ts';

let store: typeof import('../src/store.ts');
let tools: typeof import('../src/app-tools.ts');
let db: typeof import('../src/db.ts');
let bid = 0;

before(async () => { await startDb(); store = await import('../src/store.ts'); tools = await import('../src/app-tools.ts'); db = await import('../src/db.ts'); });
after(stopDb);
beforeEach(async () => { await reset(); bid = (await store.addBusiness('Mehbooba')).id; });

const idOf = async (text: string) => (await db.q('SELECT id FROM facts WHERE business_id = $1 AND text = $2', [bid, text]))[0]?.id;
const section = async (id: string) => (await store.getBusiness(bid)).find((s) => s.id === id)!.facts.map((f) => f.text);

test('a rule in the wrong list moves, and the receipt says so', async () => {
  await store.addFacts(bid, [{ section: 'never', text: 'Mention that the companions talk in your own language.' }]);
  const s = tools.openSession(bid, ['facts']);
  const r = await tools.callTool(s.id, 'change_fact', { id: await idOf('Mention that the companions talk in your own language.'), section: 'must' });
  assert.equal(r.isError, false);
  assert.match(r.text, /Moved fact #\d+ from Never say to Must include/);
  assert.deepEqual(await section('never'), []);
  assert.deepEqual(await section('must'), ['Mention that the companions talk in your own language.']);
  assert.deepEqual(s.close().map(tools.receiptLine), ['Moved from Never say to Must include · Mention that the companions talk in your own language.']);
});

test('add, correct and remove; a duplicate is not added twice', async () => {
  const s = tools.openSession(bid, ['facts']);
  assert.match((await tools.callTool(s.id, 'add_fact', { section: 'sell', text: 'Plans start at ₹99' })).text, /Added fact/);
  assert.match((await tools.callTool(s.id, 'add_fact', { section: 'sell', text: 'plans start at ₹99' })).text, /Already saved/);
  const id = await idOf('Plans start at ₹99');
  assert.match((await tools.callTool(s.id, 'change_fact', { id, text: 'Plans start at ₹69 with the Starter pack' })).text, /Changed fact/);
  assert.deepEqual(await section('sell'), ['Plans start at ₹69 with the Starter pack']);
  assert.match((await tools.callTool(s.id, 'remove_fact', { id })).text, /Removed fact/);
  assert.deepEqual(await section('sell'), []);
  assert.deepEqual(s.close().map((r) => r.op), ['add', 'change', 'remove']);
});

test('refusals are said, not silent: a missing fact, another business’s fact, a bad section, a closed turn', async () => {
  const other = (await store.addBusiness('Other')).id;
  await store.addFacts(other, [{ section: 'sell', text: 'Not yours' }]);
  const theirs = (await db.q('SELECT id FROM facts WHERE business_id = $1', [other]))[0].id;
  const s = tools.openSession(bid, ['facts']);
  for (const [name, input] of [['remove_fact', { id: 999999 }], ['remove_fact', { id: theirs }], ['add_fact', { section: 'competitors', text: 'x' }], ['add_fact', { section: 'sell', text: '  ' }]] as const) {
    const r = await tools.callTool(s.id, name, input);
    assert.equal(r.isError, true, name);
    assert.match(r.text, /^Not done: /);
  }
  assert.equal((await db.q('SELECT count(*)::int AS n FROM facts WHERE business_id = $1', [other]))[0].n, 1);
  assert.deepEqual(s.close(), []);
  assert.match((await tools.callTool(s.id, 'add_fact', { section: 'sell', text: 'Late' })).text, /turn has ended/);
});

test('the agent sees each fact with the id its tools take', async () => {
  await store.addFacts(bid, [{ section: 'must', text: 'Always say chats are private' }]);
  const text = await tools.factsForTools(bid);
  assert.match(text, new RegExp(`Must include \\(section must\\):\\n- #${await idOf('Always say chats are private')} Always say chats are private`));
  assert.match(text, /Never say \(section never\):\n- \(nothing yet\)/);
});
