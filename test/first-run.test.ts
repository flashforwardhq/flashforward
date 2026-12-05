// A step that must finish once (src/first-run.ts, GAMEPLAN 6D): queued now the first time, retried the next morning
// after a stop or failure (once a day), and after 3 failed days a Flash task instead of more tries.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startDb, stopDb, reset, addBusiness, addRun } from './helpers.ts';

let fr: typeof import('../src/first-run.ts');
let q: typeof import('../src/db.ts').q;
let bid = 0;
const TZ = 'Asia/Kolkata';
const b = () => ({ id: bid, settings: { tz: TZ } });
/** 2026-12-10 at `h`:00 in Kolkata. */
const at = (day: number, h: number) => new Date(`2026-12-${String(day).padStart(2, '0')}T${String(h).padStart(2, '0')}:00:00+05:30`);

before(async () => { await startDb(); fr = await import('../src/first-run.ts'); q = (await import('../src/db.ts')).q; });
after(stopDb);
beforeEach(async () => {
  await reset();
  await q('TRUNCATE tasks');
  bid = await addBusiness('Test', { tz: TZ });
});

async function ended(status: 'done' | 'failed' | 'skipped', when: Date, error = '') {
  const id = await addRun({ tool: 'seo', step: 'research', business: bid });
  await q(`UPDATE runs SET status = $2, error = $3, ended_at = $4 WHERE id = $1`, [id, status, error, when]);
  return id;
}
const plan = (now: Date) => fr.firstRun(b(), 'seo', 'research', 'The first research', 'First research', undefined, now);

test('never tried: queued now, with a key of its own', async () => {
  const p = await plan(at(10, 3));
  assert.ok(p && p !== 'done');
  assert.equal(p.key, `seo.research:${bid}:first`);
});

test('queued or running: waits; done: says so', async () => {
  const id = await addRun({ tool: 'seo', step: 'research', business: bid });
  assert.equal(await plan(at(10, 12)), null);
  await q(`UPDATE runs SET status = 'running' WHERE id = $1`, [id]);
  assert.equal(await plan(at(10, 12)), null);
  await q(`UPDATE runs SET status = 'done', ended_at = now() WHERE id = $1`, [id]);
  assert.equal(await plan(at(10, 12)), 'done');
});

test('stopped or failed: tried again the next morning from 09:00 (its clock), once a day', async () => {
  await ended('skipped', at(10, 14));
  assert.equal(await plan(at(10, 20)), null, 'not the same day');
  assert.equal(await plan(at(11, 8)), null, 'not before 09:00');
  const p = await plan(at(11, 9));
  assert.ok(p && p !== 'done');
  assert.equal(p.key, `seo.research:${bid}:retry:2026-12-11`);
});

test('failed on 3 days: no more tries, one Flash task; Try again then a new failure opens it again', async () => {
  await ended('failed', at(10, 12), 'Search timed out');
  await ended('skipped', at(11, 10)); // a stop doesn't count as a failed day
  await ended('failed', at(12, 10), 'Search timed out');
  assert.ok(await plan(at(13, 10)), 'two failed days: still trying');
  await ended('failed', at(13, 10), 'No results');
  assert.equal(await plan(at(14, 10)), null);
  const id = fr.failingTaskId(bid, 'seo', 'research');
  const [t] = await q(`SELECT status, title, payload FROM tasks WHERE id = $1`, [id]);
  assert.equal(t.status, 'open');
  assert.equal(t.title, 'The first research keeps failing');
  assert.equal(t.payload.flow, 'retry_step');
  assert.match(t.payload.sub, /No results/);
  assert.equal(await plan(at(15, 10)), null);
  assert.equal((await q(`SELECT count(*)::int AS n FROM tasks`))[0].n, 1, 'asked once');
  // The owner pressed Try again (the task closes) and that run failed too: the task opens again.
  await q(`UPDATE tasks SET status = 'done', done_at = $2 WHERE id = $1`, [id, at(15, 11)]);
  await ended('failed', at(15, 12), 'Still no results');
  await plan(at(15, 13));
  const [t2] = await q(`SELECT status, payload FROM tasks WHERE id = $1`, [id]);
  assert.equal(t2.status, 'open');
  assert.match(t2.payload.sub, /Still no results/);
  // If they try again and stop that run, the task also opens again instead of stranding the step.
  await q(`UPDATE tasks SET status = 'done', done_at = $2 WHERE id = $1`, [id, at(15, 14)]);
  await ended('skipped', at(15, 15));
  await plan(at(15, 16));
  const [t3] = await q(`SELECT status, payload FROM tasks WHERE id = $1`, [id]);
  assert.equal(t3.status, 'open');
  assert.match(t3.payload.sub, /stopped the last retry/);
});

test('once it finishes, its Flash task closes', async () => {
  for (const d of [10, 11, 12]) await ended('failed', at(d, 10), 'x');
  await plan(at(13, 10));
  await ended('done', at(13, 11));
  assert.equal(await plan(at(13, 12)), 'done');
  const [t] = await q(`SELECT status FROM tasks WHERE id = $1`, [fr.failingTaskId(bid, 'seo', 'research')]);
  assert.equal(t.status, 'done');
});
