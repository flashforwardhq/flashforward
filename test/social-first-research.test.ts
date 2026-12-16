// A new business's first Social posts wait for its first research, so they're built on findings (and research
// doesn't need Instagram). Run: npm test
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startDb, stopDb, reset, addBusiness } from './helpers.ts';

let q: typeof import('../src/db.ts').q;
let social: import('../src/tools/types.ts').Tool;
let data: typeof import('../modules/social/lib/data.ts');
let isoWeek: typeof import('../src/files.ts').isoWeek;
let researchPrompt: typeof import('../modules/social/lib/making.ts').researchPrompt;

before(async () => {
  const app = await startDb();
  q = app.db.q;
  social = (await import('../modules/social/module.ts')).social;
  data = await import('../modules/social/lib/data.ts');
  isoWeek = (await import('../src/files.ts')).isoWeek;
  researchPrompt = (await import('../modules/social/lib/making.ts')).researchPrompt;
  console.error = () => {};
  console.log = () => {};
});
after(stopDb);
beforeEach(reset);

/** A business with a profile and posts every day, so tomorrow always has an open day. */
async function newBusiness() {
  const bid = await addBusiness('Shop', { social: { perWeek: 7 } });
  await q(`INSERT INTO facts (business_id, section, text, src, guess, position) VALUES ($1, 'about', 'Sells tea', 'you', false, 0)`, [bid]);
  return bid;
}
const steps = async (bid: number) => {
  const rows = await q('SELECT id, name, settings, site FROM businesses WHERE id = $1', [bid]);
  const due = await social.plan!({ businesses: rows.map((r: any) => ({ ...r, id: Number(r.id) })) } as any);
  return due.filter((d) => d.business === bid).map((d) => d.step);
};
const researchRun = (bid: number, status: string) => q(`INSERT INTO runs (tool, step, business_id, run_at, status, dedupe_key) VALUES ('social', 'research', $1, now(), $2, $3)`,
  [bid, status, `social.research:${bid}:${isoWeek()}`]);

test('no research yet: research is due, ideas and posts wait for it (even for tomorrow)', async () => {
  const bid = await newBusiness();
  const s = await steps(bid);
  assert.ok(s.includes('research'));
  assert.ok(!s.includes('ideas'), s.join(','));
  assert.ok(!s.includes('write_post'), s.join(','));
});

test('research running: still waiting', async () => {
  const bid = await newBusiness();
  await researchRun(bid, 'running');
  const s = await steps(bid);
  assert.ok(!s.includes('ideas') && !s.includes('write_post'), s.join(','));
});

test('first research done: ideas and tomorrow’s post go ahead', async () => {
  const bid = await newBusiness();
  await researchRun(bid, 'done');
  await data.addNote(bid, { kind: 'moment', text: 'Diwali is coming', week: isoWeek() });
  const s = await steps(bid);
  assert.ok(s.includes('ideas'), s.join(','));
  assert.ok(s.includes('write_post'), s.join(','));
});

test('first research failed or was stopped: posts aren’t held back', async () => {
  for (const status of ['failed', 'skipped']) {
    await reset();
    const bid = await newBusiness();
    await researchRun(bid, status);
    const s = await steps(bid);
    assert.ok(s.includes('ideas'), `${status}: ${s.join(',')}`);
    assert.ok(s.includes('write_post'), `${status}: ${s.join(',')}`);
  }
});

test('research without Instagram: competitors are looked at on the web', () => {
  const p = researchPrompt('brief', [], [], 'today', [{ name: 'Rival Tea', site: 'rivaltea.in', instagram: '' }]);
  assert.match(p, /Rival Tea \(rivaltea\.in\)/);
  assert.doesNotMatch(p, /write no `competitor` findings/);
  assert.match(researchPrompt('brief', [], [], 'today', []), /No competitors known yet/);
  const read = researchPrompt('brief', [], [{ competitor: 'Rival Tea', shows: 'a reel', url: 'u' }], 'today', [{ name: 'Rival Tea' }]);
  assert.doesNotMatch(read, /look at these competitors on the web/);
});
