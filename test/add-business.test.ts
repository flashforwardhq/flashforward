// Adding a business with the owner's choices (app 1.16.2): which modules Flash works on and how much work it does a
// day are asked while adding it, and kept on the business from the start. Checked on a throwaway database.
// Run: npm test
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startDb, stopDb, reset } from './helpers.ts';

let store: typeof import('../src/store.ts');
let businessLoop: typeof import('../src/loop-settings.ts').businessLoop;
before(async () => { await startDb(); store = await import('../src/store.ts'); businessLoop = (await import('../src/loop-settings.ts')).businessLoop; });
after(stopDb);
beforeEach(reset);

test('a new business keeps the modules and the level chosen while adding it', async () => {
  const b = await store.addBusiness('Pillar', '', { tools: { social: false, seo: true }, level: 'custom', dailyLimit: 6 });
  assert.deepEqual(b.settings.tools, { social: false, seo: true });
  const l = businessLoop(b.settings);
  assert.equal(l.level, 'custom');
  assert.equal(l.dailyLimit, 6);
  const tasks = await store.listTasks(b.id);
  assert.deepEqual(tasks.map((t: any) => t.title), ['Create your business profile'], 'the profile task still comes first');
});

test('without choices, a new business starts with the defaults (every module on, Normal)', async () => {
  const b = await store.addBusiness('Corner Café');
  assert.deepEqual(b.settings, {});
  assert.equal(businessLoop(b.settings).dailyLimit, 10);
});
