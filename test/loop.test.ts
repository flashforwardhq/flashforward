// The loop's promises (src/heartbeat.ts), checked against a throwaway database with fake steps.
// Run: npm test
import { test, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { startDb, stopDb, reset, addBusiness, addRun, addDone, getRun, setEngine, fake, ran, until } from './helpers.ts';

let hb: typeof import('../src/heartbeat.ts');
let q: typeof import('../src/db.ts').q;

/** A time of day, today (local time), for the quiet-hours check. */
const at = (h: number, m = 0) => { const d = new Date(); d.setHours(h, m, 0, 0); return d; };
const noon = at(12);
const tick = (o: Parameters<typeof hb.tick>[0] = {}) => hb.tick({ now: noon, ...o });

before(async () => {
  const app = await startDb();
  hb = app.heartbeat;
  q = app.db.q;
  hb.useTools([fake]);
  console.error = () => {}; // failing fake steps log on purpose
  console.log = () => {};
});
after(stopDb);
beforeEach(async () => { await reset(); ran.length = 0; fake.planned = []; });
// Jobs started without waiting (wait: false) are stopped and finished before the next test.
afterEach(async () => {
  for (const r of await q(`SELECT id, business_id FROM runs WHERE status = 'running'`)) await hb.stopRun(Number(r.id), Number(r.business_id));
  await hb.idle();
});
const running = async () => (await q(`SELECT step, business_id FROM runs WHERE status = 'running' ORDER BY id`)).map((r) => `${r.step}:${r.business_id}`);

// ---------------------------------------------------------------- what's due

test('a due job runs and is marked done', async () => {
  const b = await addBusiness('A');
  const id = await addRun({ step: 'quick', business: b });
  assert.equal(await tick(), 1);
  const r = await getRun(id);
  assert.equal(r.status, 'done');
  assert.equal(r.summary, 'quick done');
  assert.equal(r.attempts, 1);
  assert.ok(r.started_at && r.ended_at);
});

test('a job booked for later waits until its time', async () => {
  const b = await addBusiness('A');
  const id = await addRun({ step: 'quick', business: b, runAt: 60 });
  assert.equal(await tick(), 0);
  assert.equal((await getRun(id)).status, 'queued');
  await q(`UPDATE runs SET run_at = now() - interval '1 second' WHERE id = $1`, [id]);
  assert.equal(await tick(), 1);
  assert.equal((await getRun(id)).status, 'done');
});

test('within a lane, the oldest due job goes first; at most maxRuns per tick', async () => {
  const b = await addBusiness('A');
  const second = await addRun({ step: 'quick', business: b, runAt: -1 });
  const first = await addRun({ step: 'quick', business: b, runAt: -5 });
  assert.equal(await tick({ maxRuns: 1 }), 1);
  assert.equal((await getRun(first)).status, 'done');
  assert.equal((await getRun(second)).status, 'queued');
  for (let i = 0; i < 6; i++) await addRun({ step: 'quick', business: b });
  assert.equal(await tick(), 5);
});

test('a job without a business (app work) runs too', async () => {
  const id = await addRun({ step: 'quick', business: null });
  await tick();
  assert.equal((await getRun(id)).status, 'done');
  assert.deepEqual(ran, ['quick:-']);
});

// ---------------------------------------------------------------- failures

test('a failed job is retried once, 5 minutes later, then marked failed', async () => {
  const b = await addBusiness('A');
  const id = await addRun({ step: 'fail', business: b });
  await tick();
  let r = await getRun(id);
  assert.equal(r.status, 'queued');
  assert.equal(r.attempts, 1);
  assert.equal(r.error, 'it broke');
  const wait = (Date.parse(r.run_at) - Date.now()) / 60_000;
  assert.ok(wait > 4.5 && wait <= 5, `retry in ~5 min, got ${wait.toFixed(2)}`);
  await q(`UPDATE runs SET run_at = now() WHERE id = $1`, [id]);
  await tick();
  r = await getRun(id);
  assert.equal(r.status, 'failed');
  assert.equal(r.attempts, 2);
  assert.equal(r.summary, 'fail failed');
});

test('a job allowed one try fails at once', async () => {
  const b = await addBusiness('A');
  const id = await addRun({ step: 'fail', business: b, maxAttempts: 1 });
  await tick();
  assert.equal((await getRun(id)).status, 'failed');
});

test('a job that runs past its time limit is stopped and counts as a failure', { timeout: 20_000 }, async () => {
  const b = await addBusiness('A');
  const id = await addRun({ step: 'hang', business: b, maxAttempts: 1 });
  await tick();
  const r = await getRun(id);
  assert.equal(r.status, 'failed');
  assert.match(r.error, /Took longer than/);
});

test('a job left running by a crash goes back in the queue and runs', async () => {
  const b = await addBusiness('A');
  const id = await addRun({ step: 'quick', business: b });
  await q(`UPDATE runs SET status = 'running', attempts = 1, lease_until = now() - interval '1 minute' WHERE id = $1`, [id]);
  await tick();
  const r = await getRun(id);
  assert.equal(r.status, 'done');
  assert.equal(r.attempts, 2);
});

test('a crashed job that has used its tries is marked failed', async () => {
  const b = await addBusiness('A');
  const id = await addRun({ step: 'quick', business: b, maxAttempts: 1 });
  await q(`UPDATE runs SET status = 'running', attempts = 1, lease_until = now() - interval '1 minute' WHERE id = $1`, [id]);
  await tick();
  const r = await getRun(id);
  assert.equal(r.status, 'failed');
  assert.match(r.error, /closed or crashed/);
});

test('a running job whose lease has not run out is left alone', async () => {
  const b = await addBusiness('A');
  const id = await addRun({ step: 'quick', business: b });
  await q(`UPDATE runs SET status = 'running', attempts = 1, lease_until = now() + interval '10 minutes' WHERE id = $1`, [id]);
  assert.equal(await tick(), 0);
  assert.equal((await getRun(id)).status, 'running');
});

test('a queued job for a step that no longer exists is marked failed', async () => {
  const b = await addBusiness('A');
  const id = await addRun({ step: 'gone', business: b });
  await tick();
  const r = await getRun(id);
  assert.equal(r.status, 'failed');
  assert.match(r.error, /no longer exists/);
});

// ---------------------------------------------------------------- Stop

test('Stop on a waiting job: it never starts', async () => {
  const b = await addBusiness('A');
  const id = await addRun({ step: 'quick', business: b });
  assert.equal((await hb.stopRun(id, b)).ok, true);
  await tick();
  const r = await getRun(id);
  assert.equal(r.status, 'skipped');
  assert.deepEqual(ran, []);
});

test('Stop on a running job: it stops where it is', async () => {
  const b = await addBusiness('A');
  const id = await addRun({ step: 'slow', business: b });
  const ticking = tick();
  await until(async () => (await getRun(id)).status === 'running');
  assert.equal((await hb.stopRun(id, b)).ok, true);
  await ticking;
  const r = await getRun(id);
  assert.equal(r.status, 'skipped');
  assert.match(r.summary, /stopped by you/);
});

test('Stop only works for the business the job belongs to', async () => {
  const a = await addBusiness('A');
  const b = await addBusiness('B');
  const id = await addRun({ step: 'quick', business: a });
  assert.equal((await hb.stopRun(id, b)).ok, false);
  assert.equal((await getRun(id)).status, 'queued');
});

test('Stop and run again at: the job stops, and the same step with the same input is queued for that time', async () => {
  const b = await addBusiness('A');
  const id = await addRun({ step: 'quick', business: b, input: { page: '/about' } });
  const when = new Date(Date.now() + 3600_000);
  const r = await hb.stopRun(id, b, when);
  assert.equal(r.ok, true);
  assert.equal((await getRun(id)).status, 'skipped');
  const next = await getRun(r.next!.id);
  assert.deepEqual({ step: next.step, status: next.status, page: next.input.page, now: next.input.now, tries: next.max_attempts },
    { step: 'quick', status: 'queued', page: '/about', now: true, tries: 1 });
  assert.equal(+new Date(next.run_at), +when);
  assert.equal(await tick(), 0); // not before its time
});

test('Stop and run again at, on a running job: it stops, and runs again at the time, even in quiet hours', async () => {
  const b = await addBusiness('A', { quiet: { on: true, from: '00:00', to: '23:59' } });
  const id = await addRun({ step: 'slow', business: b, input: { now: true } });
  const ticking = tick();
  await until(async () => (await getRun(id)).status === 'running');
  const r = await hb.stopRun(id, b, new Date(Date.now() + 60_000));
  await ticking;
  assert.equal((await getRun(id)).status, 'skipped');
  await q(`UPDATE runs SET run_at = now() - interval '1 second' WHERE id = $1`, [r.next!.id]);
  hb.useTools([{ ...fake, steps: { ...fake.steps, slow: { ...fake.steps.slow, run: async () => ({ summary: 'slow done' }) } } } as any]);
  try { assert.equal(await tick(), 1); } finally { hb.useTools([fake]); }
  assert.equal((await getRun(r.next!.id)).status, 'done');
});

test('a job that already failed can be booked again for a time', async () => {
  const b = await addBusiness('A');
  const id = await addRun({ step: 'fail', business: b, maxAttempts: 1 });
  await tick();
  assert.equal((await getRun(id)).status, 'failed');
  const r = await hb.stopRun(id, b, new Date(Date.now() + 60_000));
  assert.equal(r.ok, true);
  assert.equal((await getRun(r.next!.id)).status, 'queued');
  assert.equal((await getRun(id)).status, 'failed');
});

test('the time to run again must be in the future', () => {
  assert.throws(() => hb.futureRunDate(new Date(Date.now() - 1000).toISOString()), /future/);
  assert.throws(() => hb.futureRunDate('tomorrow'), /future/);
  assert.ok(hb.futureRunDate(new Date(Date.now() + 60_000).toISOString()) instanceof Date);
});

// ---------------------------------------------------------------- planning right after a job

test('when a job finishes, its tool is asked again for that business, and what is due starts', async () => {
  const a = await addBusiness('A');
  const b = await addBusiness('B');
  const id = await addRun({ step: 'quick', business: a });
  await tick(); // plans now (nothing planned yet) and runs the job
  assert.equal((await getRun(id)).status, 'done');
  // Something became due because of that job: it's queued for A only, without waiting for the next plan.
  fake.planned = [{ step: 'later', why: 'next step', key: 'after' }];
  const id2 = await addRun({ step: 'quick', business: a });
  await tick();
  assert.equal((await getRun(id2)).status, 'done');
  const queued = await q(`SELECT business_id, status FROM runs WHERE step = 'later' ORDER BY id`);
  assert.deepEqual(queued.map((r) => Number(r.business_id)), [a]);
  assert.ok(ran.includes(`later:${a}`));
  assert.ok(!ran.includes(`later:${b}`));
});

test('after a job, a paused business or a tool switched off is not planned', async () => {
  const a = await addBusiness('A', { tools: { fake: false } });
  const id = await addRun({ step: 'quick', business: a, input: { now: true } });
  await tick();
  fake.planned = [{ step: 'later', why: 'next step', key: 'after2' }];
  const id2 = await addRun({ step: 'quick', business: a, input: { now: true } });
  await tick();
  assert.equal((await getRun(id)).status, 'done');
  assert.equal((await getRun(id2)).status, 'done');
  assert.equal((await q(`SELECT 1 FROM runs WHERE step = 'later'`)).length, 0);
});

// ---------------------------------------------------------------- business rules

test('a paused business runs nothing; others carry on', async () => {
  const a = await addBusiness('A', { paused: true });
  const b = await addBusiness('B');
  const ja = await addRun({ step: 'quick', business: a });
  const jb = await addRun({ step: 'quick', business: b });
  await tick();
  assert.equal((await getRun(ja)).status, 'queued');
  assert.equal((await getRun(jb)).status, 'done');
});

test('quiet hours (default 22:00–07:00): thinking waits, "anytime" steps run', async () => {
  const b = await addBusiness('A');
  const think = await addRun({ step: 'think', business: b });
  const quick = await addRun({ step: 'quick', business: b });
  const later = await addRun({ step: 'later', business: b });
  await tick({ now: at(23) });
  assert.equal((await getRun(think)).status, 'queued');
  assert.equal((await getRun(quick)).status, 'queued', 'today every step not marked anytime waits, not only thinking ones');
  assert.equal((await getRun(later)).status, 'done');
  await tick({ now: at(7, 30) });
  assert.equal((await getRun(think)).status, 'done');
});

test('quiet hours are each business’s own', async () => {
  const a = await addBusiness('A', { quiet: { on: true, from: '12:00', to: '13:00' } });
  const b = await addBusiness('B');
  const ja = await addRun({ step: 'think', business: a });
  const jb = await addRun({ step: 'think', business: b });
  await tick({ now: at(12, 30) });
  assert.equal((await getRun(ja)).status, 'queued');
  assert.equal((await getRun(jb)).status, 'done');
  await tick({ now: at(14) });
  assert.equal((await getRun(ja)).status, 'done');
});

test('quiet hours can be turned off', async () => {
  const b = await addBusiness('A', { quiet: { on: false, from: '22:00', to: '07:00' } });
  const id = await addRun({ step: 'think', business: b });
  await tick({ now: at(23) });
  assert.equal((await getRun(id)).status, 'done');
});

test('quiet hours follow the business’s time zone', async () => {
  // 06:30 UTC is 12:00 in India and 01:30 in New York.
  const india = await addBusiness('India', { tz: 'Asia/Kolkata' });
  const ny = await addBusiness('New York', { tz: 'America/New_York' });
  const ji = await addRun({ step: 'think', business: india });
  const jn = await addRun({ step: 'think', business: ny });
  await tick({ now: new Date('2026-12-02T06:30:00Z') });
  assert.equal((await getRun(ji)).status, 'done');
  assert.equal((await getRun(jn)).status, 'queued');
});

test('the daily Claude limit (Light = 4) stops thinking jobs, not others', async () => {
  const b = await addBusiness('A', { level: 'light' });
  for (let i = 0; i < 4; i++) {
    const done = await addRun({ step: 'think', business: b });
    await q(`UPDATE runs SET status = 'done', started_at = now() WHERE id = $1`, [done]);
  }
  const think = await addRun({ step: 'think', business: b });
  const quick = await addRun({ step: 'quick', business: b });
  await tick();
  assert.equal((await getRun(think)).status, 'queued');
  assert.equal((await getRun(quick)).status, 'done');
});

test('the daily limit is per business', async () => {
  const a = await addBusiness('A', { level: 'light' });
  const b = await addBusiness('B', { level: 'light' });
  for (let i = 0; i < 4; i++) {
    const done = await addRun({ step: 'think', business: a });
    await q(`UPDATE runs SET status = 'done', started_at = now() WHERE id = $1`, [done]);
  }
  const ja = await addRun({ step: 'think', business: a });
  const jb = await addRun({ step: 'think', business: b });
  await tick();
  assert.equal((await getRun(ja)).status, 'queued');
  assert.equal((await getRun(jb)).status, 'done');
});

test('Custom sets the business’s own daily limit', async () => {
  const b = await addBusiness('A', { level: 'custom', dailyLimit: 2 });
  await addDone('think', b);
  const one = await addRun({ step: 'think', business: b });
  const two = await addRun({ step: 'think', business: b });
  await tick();
  assert.equal((await getRun(one)).status, 'done');
  assert.equal((await getRun(two)).status, 'queued');
});

test('a retry doesn’t use a second slot of the daily limit', async () => {
  const b = await addBusiness('A', { level: 'custom', dailyLimit: 1 });
  const id = await addRun({ step: 'think', business: b });
  // Its first try failed earlier today: started today, back in the queue.
  await q(`UPDATE runs SET attempts = 1, started_at = now() - interval '6 minutes', error = 'it broke' WHERE id = $1`, [id]);
  await tick();
  assert.equal((await getRun(id)).status, 'done');
  // Now the day's one run is used.
  const next = await addRun({ step: 'think', business: b });
  await tick();
  assert.equal((await getRun(next)).status, 'queued');
});

test('yesterday’s Claude runs don’t count today', async () => {
  const b = await addBusiness('A', { level: 'custom', dailyLimit: 1 });
  await addDone('think', b, 26 * 60);
  const id = await addRun({ step: 'think', business: b });
  await tick();
  assert.equal((await getRun(id)).status, 'done');
});

test('a job you start yourself skips quiet hours and the daily limit', async () => {
  const b = await addBusiness('A', { level: 'light' });
  for (let i = 0; i < 4; i++) {
    const done = await addRun({ step: 'think', business: b });
    await q(`UPDATE runs SET status = 'done', started_at = now() WHERE id = $1`, [done]);
  }
  const id = await addRun({ step: 'think', business: b, input: { now: true } });
  await tick({ now: at(23) });
  assert.equal((await getRun(id)).status, 'done');
});

// ---------------------------------------------------------------- planning

test('planning asks each tool for every active business, once per key', async () => {
  const a = await addBusiness('A');
  const b = await addBusiness('B');
  await addBusiness('Paused', { paused: true });
  await addBusiness('Off', { tools: { fake: false } });
  fake.planned = [{ step: 'quick', why: 'test', key: 'fake.quick:today' }];
  await tick({ forcePlan: true, maxRuns: 0 });
  await tick({ forcePlan: true, maxRuns: 0 });
  const rows = await q(`SELECT business_id FROM runs ORDER BY business_id`);
  assert.deepEqual(rows.map((r) => Number(r.business_id)), [a, b]);
});

test('enqueue with the same key twice queues one job', async () => {
  const b = await addBusiness('A');
  const one = await hb.enqueue('fake', { step: 'quick', why: 'x', key: 'same', business: b });
  const two = await hb.enqueue('fake', { step: 'quick', why: 'x', key: 'same', business: b });
  assert.ok(one);
  assert.equal(two, undefined);
});

// ---------------------------------------------------------------- lanes

test('a long job running doesn’t hold up a quick one', async () => {
  const b = await addBusiness('A');
  const slow = await addRun({ step: 'slow', business: b });
  await tick({ wait: false });
  await until(async () => (await getRun(slow)).status === 'running');
  const post = await addRun({ step: 'quick', business: b });
  await tick({ wait: false });
  await until(async () => (await getRun(post)).status === 'done');
  assert.equal((await getRun(slow)).status, 'running');
});

test('each lane runs one job at a time by default', async () => {
  const a = await addBusiness('A');
  const b = await addBusiness('B');
  await addRun({ step: 'slow', business: a });
  await addRun({ step: 'slow', business: b });
  await tick({ wait: false });
  assert.equal((await running()).length, 1);
});

test('more long jobs at once when the engine allows, but one per business', async () => {
  await setEngine({ long: 3 });
  const a = await addBusiness('A');
  const b = await addBusiness('B');
  await addRun({ step: 'slow', business: a });
  await addRun({ step: 'slow', business: a });
  await addRun({ step: 'slow', business: b });
  await tick({ wait: false });
  assert.deepEqual(await running(), [`slow:${a}`, `slow:${b}`]);
});

test('engine settings work at the next tick, without a restart', async () => {
  const a = await addBusiness('A');
  const b = await addBusiness('B');
  await addRun({ step: 'slow', business: a });
  await addRun({ step: 'slow', business: b });
  await tick({ wait: false });
  assert.equal((await running()).length, 1);
  await setEngine({ long: 2 });
  await tick({ wait: false });
  assert.equal((await running()).length, 2);
});

test('steps get a lane: thinking or over 5 minutes is long, otherwise quick, unless the step says', () => {
  assert.equal(hb.laneOf({ label: '', thinks: true, run: async () => ({ summary: '' }) }), 'long');
  assert.equal(hb.laneOf({ label: '', timeoutMs: 6 * 60_000, run: async () => ({ summary: '' }) }), 'long');
  assert.equal(hb.laneOf({ label: '', timeoutMs: 60_000, run: async () => ({ summary: '' }) }), 'quick');
  assert.equal(hb.laneOf({ label: '', run: async () => ({ summary: '' }) }), 'long', 'no limit = the 10-minute default');
  assert.equal(hb.laneOf({ label: '', lane: 'quick', timeoutMs: 12 * 60_000, run: async () => ({ summary: '' }) }), 'quick');
});

// ---------------------------------------------------------------- turns

test('businesses take turns: 10 jobs from one don’t hold up another', async () => {
  const a = await addBusiness('A');
  const b = await addBusiness('B');
  for (let i = 0; i < 4; i++) await addRun({ step: 'quick', business: a, runAt: -10 + i });
  await addRun({ step: 'quick', business: b, runAt: -1 });
  await addRun({ step: 'quick', business: b, runAt: -1 });
  await tick({ maxRuns: 4 });
  assert.deepEqual(ran, [`quick:${a}`, `quick:${b}`, `quick:${a}`, `quick:${b}`]);
});

test('the business that ran least recently goes first', async () => {
  const a = await addBusiness('A');
  const b = await addBusiness('B');
  await addDone('quick', a, 1);
  await addDone('quick', b, 60);
  await addRun({ step: 'quick', business: a, runAt: -30 });
  await addRun({ step: 'quick', business: b, runAt: -1 });
  await tick({ maxRuns: 1 });
  assert.deepEqual(ran, [`quick:${b}`]);
});

test('a job booked for a set time goes before other due jobs', async () => {
  const a = await addBusiness('A');
  const b = await addBusiness('B');
  await addDone('quick', a, 1); // A ran just now, so by turns B would go first
  await addRun({ step: 'quick', business: b, runAt: -30 });
  await addRun({ step: 'quick', business: a, runAt: -1, booked: true });
  await tick({ maxRuns: 1 });
  assert.deepEqual(ran, [`quick:${a}`]);
});

test('a job you start yourself goes first', async () => {
  const a = await addBusiness('A');
  const b = await addBusiness('B');
  await addRun({ step: 'quick', business: a, runAt: -1, booked: true });
  await addRun({ step: 'quick', business: b, runAt: -1, input: { now: true } });
  await tick({ maxRuns: 1 });
  assert.deepEqual(ran, [`quick:${b}`]);
});

// ---------------------------------------------------------------- why a job waits (Settings → Loop, ff loop)

const reasons = async (bid: number, now = noon) => Object.fromEntries((await hb.loopState(bid, now))!.waiting.map((w) => [w.id, `${w.kind}: ${w.reason}`]));

test('the loop says why each job waits', async () => {
  const a = await addBusiness('A', { level: 'custom', dailyLimit: 1 });
  await addDone('think', a);
  const scheduled = await addRun({ step: 'quick', business: a, runAt: 60 });
  const limit = await addRun({ step: 'think', business: a });
  const next = await addRun({ step: 'quick', business: a });
  const r = await reasons(a);
  assert.match(r[scheduled], /^scheduled: Scheduled for /);
  assert.match(r[limit], /^limit: Today’s Claude runs are used \(1 of 1\)/);
  assert.equal(r[next], 'next: Starts at the next check');
  const st = (await hb.loopState(a, noon))!;
  assert.equal(st.used, 1);
  assert.equal(st.settings.dailyLimit, 1);
});

test('…quiet hours, paused, and a retry', async () => {
  const a = await addBusiness('A');
  const think = await addRun({ step: 'think', business: a });
  const later = await addRun({ step: 'later', business: a });
  let r = await reasons(a, at(23));
  assert.equal(r[think], 'quiet: Paused for quiet hours until 07:00');
  assert.equal(r[later], 'next: Starts at the next check', 'anytime steps run in quiet hours');
  const retry = await addRun({ step: 'fail', business: a, runAt: 5 });
  await q(`UPDATE runs SET attempts = 1, error = 'it broke' WHERE id = $1`, [retry]);
  await q(`UPDATE businesses SET settings = settings || '{"paused": true}' WHERE id = $1`, [a]);
  r = await reasons(a);
  assert.match(r[think], /^paused: /);
  assert.match(r[retry], /^retry: Trying again at \d\d:\d\d after an error: it broke/);
});

test('…waiting behind its own job, or another business’s', async () => {
  const a = await addBusiness('A');
  const b = await addBusiness('B');
  await addRun({ step: 'slow', business: b });
  await tick({ wait: false });
  const mine = await addRun({ step: 'slow', business: a });
  let r = await reasons(a);
  assert.equal(r[mine], 'behind: Waiting behind “slow” for B');
  await setEngine({ long: 2 });
  await tick({ wait: false });
  const second = await addRun({ step: 'slow', business: a });
  r = await reasons(a);
  assert.equal(r[second], 'behind: Waiting behind “slow” (one long job at a time per business)');
  const st = (await hb.loopState(a, noon))!;
  assert.deepEqual(st.running.map((x) => `${x.business}:${x.lane}`), ['B:long', 'A:long']);
});

// ---------------------------------------------------------------- freeze regressions

test('an active job whose lease ran out in SQL is not killed or re-queued by recover()', async () => {
  const b = await addBusiness('A');
  const id = await addRun({ step: 'slow', business: b, maxAttempts: 1 });
  await tick({ wait: false });
  await until(async () => (await getRun(id)).status === 'running');
  // Simulate a job running longer than LEASE_MINUTES without wait for a 5-minute renewal.
  await q(`UPDATE runs SET lease_until = now() - interval '1 minute' WHERE id = $1`, [id]);
  await tick({ wait: false });
  const r = await getRun(id);
  assert.equal(r.status, 'running');
  assert.equal(r.attempts, 1);
});

test('Stop on a running step that saves partial work and returns cleanly still marks it skipped', async () => {
  const b = await addBusiness('A');
  hb.useTools([{
    ...fake,
    steps: {
      ...fake.steps,
      saveAndReturn: {
        label: 'Save and return', lane: 'long', timeoutMs: 60_000,
        async run(ctx) {
          await new Promise<void>((res) => ctx.signal.addEventListener('abort', () => res(), { once: true }));
          ctx.progress({ partial: true });
          return { summary: 'saved 1', output: { partial: true } };
        },
      },
    },
  }]);
  try {
    const id = await addRun({ step: 'saveAndReturn', business: b });
    const ticking = tick();
    await until(async () => (await getRun(id)).status === 'running');
    assert.equal((await hb.stopRun(id, b)).ok, true);
    await ticking;
    const r = await getRun(id);
    assert.equal(r.status, 'skipped');
    assert.match(r.summary, /stopped by you/);
    assert.deepEqual(r.output, { partial: true });
  } finally {
    hb.useTools([fake]);
  }
});

test('tick({ wait: false }) fills quick and long lanes past 5 total jobs when engine allows', async () => {
  await setEngine({ quick: 5, long: 2 });
  const b = await Promise.all(['Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'L1', 'L2'].map((n) => addBusiness(n)));
  hb.useTools([{
    ...fake,
    steps: {
      ...fake.steps,
      holdQuick: { label: 'holdQuick', lane: 'quick', run: (ctx) => new Promise((_, no) => ctx.signal.addEventListener('abort', () => no(new Error('stopped')))) },
    },
  }]);
  try {
    for (let i = 0; i < 5; i++) await addRun({ step: 'holdQuick', business: b[i] });
    for (let i = 5; i < 7; i++) await addRun({ step: 'slow', business: b[i] });
    const started = await tick({ wait: false });
    assert.equal(started, 7);
    assert.equal((await running()).length, 7);
  } finally {
    for (const r of await q(`SELECT id, business_id FROM runs WHERE status = 'running'`)) await hb.stopRun(Number(r.id), Number(r.business_id));
    await hb.idle();
    hb.useTools([fake]);
  }
});

test('a failed retry does not jump ahead of another business’s due job', async () => {
  const a = await addBusiness('A');
  const b = await addBusiness('B');
  await addDone('quick', a, 1); // A ran more recently than B (B has never run)
  const retryA = await addRun({ step: 'quick', business: a, runAt: -1 });
  // Simulate a 5-minute retry: attempts = 1 and run_at > created_at + 1 minute.
  await q(`UPDATE runs SET attempts = 1, created_at = now() - interval '10 minutes', run_at = now() - interval '1 minute' WHERE id = $1`, [retryA]);
  await addRun({ step: 'quick', business: b, runAt: -1 });
  await tick({ maxRuns: 1 });
  assert.deepEqual(ran, [`quick:${b}`]);
});
