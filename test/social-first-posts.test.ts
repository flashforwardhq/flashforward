// A new business's first 3 posts (modules/social/lib/first-posts.ts): started at once when the owner finishes setting
// up, each on its own calendar day with a purpose its style fits, and only once. Run: npm test
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { startDb, stopDb, reset, LOCAL_TZ } from './helpers.ts';

let q: typeof import('../src/db.ts').q;
let F: typeof import('../modules/social/lib/first-posts.ts');
let store: typeof import('../src/store.ts');
let listStyles: typeof import('../modules/social/lib/styles.ts').listStyles;
let BUSINESSES = '';
// Business files have no test folder: these businesses use ids no real one has, and their folders go at the end.
const IDS = [990_201, 990_202];

before(async () => {
  const app = await startDb();
  q = app.db.q;
  F = await import('../modules/social/lib/first-posts.ts');
  store = await import('../src/store.ts');
  listStyles = (await import('../modules/social/lib/styles.ts')).listStyles;
  BUSINESSES = (await import('../src/files.ts')).BUSINESSES;
  app.heartbeat.useTools([(await import('../modules/social/module.ts')).social]);
  console.error = () => {};
  console.log = () => {};
});
const clean = () => { for (const id of IDS) rmSync(`${BUSINESSES}/${id}`, { recursive: true, force: true }); };
beforeEach(async () => { await reset(); clean(); });
after(async () => { clean(); await stopDb(); });

async function business(id: number) {
  await q(`INSERT INTO businesses (id, name, settings) OVERRIDING SYSTEM VALUE VALUES ($1, 'Tea shop', $2)`, [id, JSON.stringify({ tz: LOCAL_TZ, social: { perWeek: 7 } })]);
  await q(`INSERT INTO facts (business_id, section, text, src, guess, position) VALUES ($1, 'about', 'Sells tea', 'you', false, 0)`, [id]);
  return id;
}
const runs = (bid: number) => q(`SELECT id, step, input, status FROM runs WHERE business_id = $1 AND tool = 'social' ORDER BY id`, [bid]);

test('the first 3 posts start at once: a picture post, a UGC hook Reel and a GIF Reel, each on its own day', async () => {
  const bid = await business(IDS[0]);
  const { runs: started } = await F.startFirstPosts(bid);
  assert.equal(started.length, 3);
  assert.deepEqual(started.map((r) => r.title), ['Picture post', 'UGC hook Reel', 'GIF Reel']);
  const rows = await runs(bid);
  assert.equal(rows.length, 3);
  assert.ok(rows.every((r: any) => r.step === 'write_post' && r.status === 'queued' && r.input.first && r.input.now));
  const usable = new Set(listStyles().filter((s) => s.usable).map((s) => s.id));
  assert.deepEqual(rows.map((r: any) => r.input.style), ['@post', usable.has('ugc-hook-reel') ? 'ugc-hook-reel' : '@reel', usable.has('green-screen-meme-reel') ? 'green-screen-meme-reel' : '@reel']);
  assert.equal(rows[0].input.photo, true, 'the picture post shows a real photo when there is one');
  const slots = rows.map((r: any) => Number(r.input.slot));
  assert.equal(new Set(slots).size, 3, 'three different days');
  // The GIF Reel's day has a purpose that style is for.
  if (usable.has('green-screen-meme-reel')) {
    const [s] = await q(`SELECT purpose, style FROM social_slots WHERE id = $1`, [slots[2]]);
    assert.ok(['entertain', 'connect'].includes(s.purpose), s.purpose);
    assert.equal(s.style, 'green-screen-meme-reel');
  }
});

test('only once: asking again returns the same runs and starts nothing', async () => {
  const bid = await business(IDS[0]);
  const a = await F.startFirstPosts(bid);
  const b = await F.startFirstPosts(bid);
  assert.deepEqual(b.runs.map((r) => r.run), a.runs.map((r) => r.run));
  assert.equal((await runs(bid)).length, 3);
});

test('not for a business that already has posts, or has Social posts off', async () => {
  const bid = await business(IDS[0]);
  await store.putItem(bid, { tool: 'social', kind: 'post', title: 'An old post' });
  assert.deepEqual((await F.startFirstPosts(bid)).runs, []);
  const off = await business(IDS[1]);
  await q(`UPDATE businesses SET settings = settings || '{"tools":{"social":false}}' WHERE id = $1`, [off]);
  assert.deepEqual((await F.startFirstPosts(off)).runs, []);
  assert.equal((await runs(bid)).length + (await runs(off)).length, 0);
});
