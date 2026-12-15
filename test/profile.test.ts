// The business profile interview's changes to Your business (store.applyProfileFacts): add, correct, remove, no
// duplicates, and a correction keeps the fact's place. The agent's turn itself needs a real agent CLI, so it isn't here.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startDb, stopDb, reset } from './helpers.ts';

let store: typeof import('../src/store.ts');
let bid = 0;

before(async () => { await startDb(); store = await import('../src/store.ts'); });
after(stopDb);
beforeEach(async () => { await reset(); bid = (await store.addBusiness('Asha’s Bakery')).id; });

const section = async (id: string) => (await store.getBusiness(bid)).find((s) => s.id === id)!.facts.map((f) => f.text);

test('Must include is a section of Your business, between Proof and Never say', async () => {
  const ids = (await store.getBusiness(bid)).map((s) => s.id);
  assert.ok(ids.indexOf('must') > ids.indexOf('proof') && ids.indexOf('must') < ids.indexOf('never'));
});

test('adds new facts, and never the same fact twice', async () => {
  const n = await store.applyProfileFacts(bid, [
    { after: { section: 'sell', text: 'Sourdough loaves from ₹180' } },
    { after: { section: 'sell', text: 'sourdough loaves from ₹180' } },
    { after: { section: 'must', text: 'Mention free delivery in Indiranagar' } },
  ]);
  assert.equal(n, 2);
  assert.deepEqual(await section('sell'), ['Sourdough loaves from ₹180']);
  assert.deepEqual(await section('must'), ['Mention free delivery in Indiranagar']);
});

test('a correction replaces the fact in its place; a removal drops it', async () => {
  await store.applyProfileFacts(bid, [
    { after: { section: 'sell', text: 'Croissants' } },
    { after: { section: 'sell', text: 'Cakes to order' } },
    { after: { section: 'sell', text: 'Cookies' } },
  ]);
  const [, cakes, cookies] = (await store.getBusiness(bid)).find((s) => s.id === 'sell')!.facts;
  const n = await store.applyProfileFacts(bid, [
    { before: { ...cakes, section: 'sell' }, after: { section: 'sell', text: 'Cakes to order, 2 days’ notice' } },
    { before: { ...cookies, section: 'sell' } },
  ]);
  assert.equal(n, 2);
  assert.deepEqual(await section('sell'), ['Croissants', 'Cakes to order, 2 days’ notice']);
});

test('a change to a fact that is no longer there does nothing', async () => {
  const n = await store.applyProfileFacts(bid, [{ before: { section: 'sell', text: 'Gone already', src: '' }, after: { section: 'sell', text: 'New' } }]);
  assert.equal(n, 0);
  assert.deepEqual(await section('sell'), []);
});

test('prompts label Must include and Never say with what they mean', async () => {
  await store.applyProfileFacts(bid, [{ after: { section: 'never', text: 'Do not mention wholesale prices.' } }]);
  assert.match(await store.factsText(bid), /Never say \(Keep these facts and claims out of marketing\):\n- Do not mention wholesale prices\./);
});

test('when the agent asks nothing next, plain code picks the next step', async () => {
  const { nextStep } = await import('../src/profile.ts');
  // What it does was known, who buys wasn't (2026-12-15).
  const next = nextStep(['about', 'sell'], []);
  assert.equal(next.ready, false);
  assert.equal(next.question?.section, 'buyers');
  // A question the owner skipped isn't asked again while another section is still empty.
  assert.equal(nextStep(['about', 'sell'], [next.question!.q]).question?.section, 'channels');
  // What it offers and who buys: enough to review.
  assert.deepEqual(nextStep(['sell', 'buyers'], []), { ready: true, question: null });
  assert.equal(nextStep([], []).question?.section, 'about');
});
