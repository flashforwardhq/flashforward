// A new site's first pass, connected first (SEO 1.16.0, owner's calls 2026-12-11): only the audit starts before setup
// is done; a failed step asks the owner at once with one task, runs again as soon as its cause is fixed, and any
// Search Console read that worked counts for step 2. Checked on a throwaway database (never data/postgres).
// Run: npm test
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startDb, stopDb, reset, addBusiness } from './helpers.ts';
import { passNext, passRows, stuckText, FIX_SIGNALS, REPORT_PASS } from '../modules/seo/lib/first-pass.ts';

let store: typeof import('../src/store.ts');
let db: typeof import('../src/db.ts');
let S: typeof import('../modules/seo/lib/store.ts');
let seo: typeof import('../modules/seo/module.ts')['seo'];
let bid = 0;

before(async () => {
  process.env.FF_DEBUG_CHROME_PORT = '9'; // never the owner's debug Chrome: nothing listens here
  await startDb();
  store = await import('../src/store.ts');
  db = await import('../src/db.ts');
  S = await import('../modules/seo/lib/store.ts');
  seo = (await import('../modules/seo/module.ts')).seo;
});
after(stopDb);
beforeEach(async () => {
  await reset();
  bid = await addBusiness('Pillar', { quiet: { on: false, from: '22:00', to: '07:00' } });
  await store.addFacts(bid, [{ section: 'about', text: 'Pillar makes accounting software for small shops in India. '.repeat(8) } as any]);
  await S.patchSite(bid, { url: 'https://pillar.example', source: 'folder', folder: '/nonexistent/pillar', first_pass: 'report' } as any);
});

const business = async () => (await db.q('SELECT id, name, settings FROM businesses WHERE id = $1', [bid]))[0];
const due = async () => (await seo.plan!({ businesses: [await business()] } as any)).filter((p: any) => REPORT_PASS.some((s) => s.step === p.step) && p.key?.startsWith('seo.'));
const ran = async (step: string, status: 'done' | 'failed', error = '') =>
  db.q(`INSERT INTO runs (business_id, tool, step, status, why, error, dedupe_key, attempts, max_attempts, started_at, ended_at)
        VALUES ($1, 'seo', $2, $3, 'x', $4, $5, 2, 2, now(), now())`, [bid, step, status, error, `t:${Math.random()}`]);
const connectAll = async () => {
  await S.setCheck(bid, 'claude_chrome', { ok: true, note: '', agent: 'claude' } as any);
  await S.setCheck(bid, 'debug_chrome', { ok: true, note: '' } as any);
  await S.setCheck(bid, 'planner', { ok: true, note: '' } as any);
  await S.patchSite(bid, { goals: { lead: 'A demo booked', market: 'India' }, gsc_via: 'chrome', gsc_property: 'sc-domain:pillar.example' } as any);
};
const task = async (id: string) => (await db.q('SELECT status, payload FROM tasks WHERE business_id = $1 AND id = $2', [bid, id]))[0];

test('only the audit starts before setup is done; the rest waits and says for what', async () => {
  assert.deepEqual((await due()).map((p: any) => p.step), ['audit']);
  await ran('audit', 'done');
  assert.deepEqual(await due(), [], 'Search Console doesn’t start before it’s connected');
  const { steps } = ((await seo.state!(bid)) as any).firstPass;
  const row = steps.find((r: any) => r.step === 'gsc_read');
  assert.equal(row.status, 'you');
  assert.match(row.detail, /^Waiting for you: .*Connect Google \(Search Console, Keyword Planner\)/);
  assert.match(row.detail, /your goals/);
});

test('once everything is connected the pass starts, past the daily limit, with its own retry', async () => {
  await ran('audit', 'done');
  await connectAll();
  const [j]: any[] = await due();
  assert.equal(j.step, 'gsc_read');
  assert.equal(j.input.now, true, 'like work the owner started: the daily limit doesn’t hold it');
  assert.equal(j.maxAttempts, 2);
});

test('a failed step: one task at once; a fix after the failure runs it again; a read that worked counts', async () => {
  await ran('audit', 'done');
  await connectAll();
  await ran('gsc_read', 'failed', 'This Google account can’t access the Search Console property');
  assert.deepEqual(await due(), [], 'failed today: not again before tomorrow morning, unless fixed');
  const t = await task(`t-seo-firstpass-${bid}`);
  assert.equal(t.status, 'open');
  assert.match(t.payload.sub, /Search Console: This Google account can’t access/);
  assert.deepEqual(t.payload.steps, ['gsc_read']);
  assert.equal(t.payload.flow, 'retry_step');
  assert.equal(t.payload.step, 'pass_retry');

  await new Promise((r) => setTimeout(r, 20));
  await S.setCheck(bid, 'gsc_sites', { ok: true, note: 'Reading pillar.example' } as any); // connected again, after the failure
  const [j] = await due();
  assert.equal(j.step, 'gsc_read');
  assert.match(j.key, /:fixed:/);

  await ran('gsc_chrome', 'done'); // the owner's own Search Console read worked
  const next = await due();
  assert.deepEqual(next.map((p: any) => p.step), ['research_seeds'], 'step 2 counts as done');
  assert.equal((await task(`t-seo-firstpass-${bid}`)).status, 'done', 'the task closes by itself');
});

test('no second task while one already asks about the cause', async () => {
  await ran('audit', 'done');
  await connectAll();
  await store.putTask(bid, { id: `t-chrome-broken-${bid}`, kind: 'fix', title: 'Chrome stopped working for Flash' });
  await ran('gsc_read', 'failed', 'Chrome isn’t connected');
  await due();
  assert.equal(await task(`t-seo-firstpass-${bid}`), undefined);
});

test('a stopped step never raises the task', async () => {
  await ran('audit', 'done');
  await connectAll();
  await db.q(`INSERT INTO runs (business_id, tool, step, status, why, dedupe_key, ended_at) VALUES ($1, 'seo', 'gsc_read', 'skipped', 'x', 'stop', now())`, [bid]);
  await due();
  assert.equal(await task(`t-seo-firstpass-${bid}`), undefined);
});

// Pure parts (lib/first-pass.ts).
const day = (iso: string) => new Date(iso);
const o = (now: string, fixedAt: string | null = null) => ({ fixedAt: fixedAt ? day(fixedAt) : null, now: day(now), tz: 'UTC', retryHour: 9, failDays: 3 });

test('passNext: first, waiting, morning retry, fixed at once, and no more after 3 failed days', () => {
  assert.deepEqual(passNext([], o('2026-12-11T10:00Z')), { kind: 'first' });
  assert.equal(passNext([{ status: 'running', at: '2026-12-11T09:00Z' }], o('2026-12-11T10:00Z')), null);
  assert.equal(passNext([{ status: 'failed', at: '2026-12-11T09:00Z' }, { status: 'done', at: '2026-12-10T09:00Z' }], o('2026-12-11T10:00Z')), 'done');
  const failed = [{ status: 'failed', at: '2026-12-11T09:24Z' }];
  assert.equal(passNext(failed, o('2026-12-11T12:00Z')), null, 'failed today, nothing fixed');
  assert.deepEqual(passNext(failed, o('2026-12-11T12:43Z', '2026-12-11T12:43Z')), { kind: 'fixed', at: '2026-12-11T12:43:00.000Z' });
  assert.equal(passNext(failed, o('2026-12-11T12:00Z', '2026-12-11T08:00Z')), null, 'a fix from before the failure isn’t one');
  assert.equal(passNext(failed, o('2026-12-12T08:00Z')), null, 'not before 09:00');
  assert.deepEqual(passNext(failed, o('2026-12-12T09:30Z')), { kind: 'retry', day: '2026-12-12' });
  assert.equal(passNext([{ status: 'skipped', at: '2026-12-11T09:24Z' }], o('2026-12-11T12:43Z', '2026-12-11T12:43Z')), null, 'stopped by the owner: no rerun on a fix');
  const three = ['2026-12-11', '2026-12-10', '2026-12-09'].map((d) => ({ status: 'failed', at: `${d}T10:00Z` }));
  assert.equal(passNext(three, o('2026-12-12T10:00Z')), null, '3 failed days: the stuck task asks the owner');
});

test('every step of the pass knows what can fix it', () => {
  for (const s of REPORT_PASS) assert.ok(FIX_SIGNALS[s.step]?.length, s.step);
});

test('the Game plan rows: waiting for setup, stuck, why a queued step waits, quiet hours, stopped', () => {
  const by = (rows: any[]) => Object.fromEntries(rows.map((r) => [r.step, r]));
  const a = by(passRows(REPORT_PASS, { audit: { status: 'done' } }, new Set(), { gate: 'Connect Google (Keyword Planner)' }));
  assert.equal(a.gsc_read.status, 'you');
  assert.equal(a.gsc_read.detail, 'Waiting for you: Connect Google (Keyword Planner)');
  assert.equal(a.research_seeds.status, 'waiting');
  const b = by(passRows(REPORT_PASS, { audit: { status: 'done' }, gsc_read: { status: 'failed', error: 'Google said no.' } }, new Set(), { stuck: new Set(['gsc_read']) }));
  assert.equal(b.gsc_read.status, 'you');
  assert.match(b.gsc_read.detail, /Google said no\. Fix it, then press Try again on “Your first plan is stuck”/);
  const c = by(passRows(REPORT_PASS, { audit: { status: 'queued' } }, new Set(), { reasons: { audit: 'Waiting behind “Reading your website”' } }));
  assert.match(c.audit.detail, /Waiting behind/);
  assert.match(by(passRows(REPORT_PASS, {}, new Set(), { quietUntil: '07:00' })).audit.detail, /Starts at 07:00, after quiet hours/);
  assert.match(by(passRows(REPORT_PASS, { audit: { status: 'skipped' } }, new Set())).audit.detail, /You stopped it/);
  assert.match(by(passRows(REPORT_PASS, { audit: { status: 'skipped' } }, new Set(), { pauses: { audit: 'Starts at 20:00: a break' } })).audit.detail, /You stopped it/, 'a stopped step waits for the morning, not the break');
});

test('the stuck task’s words name each failed step and say what happens next', () => {
  assert.match(stuckText([{ label: 'Keyword Planner', error: 'Keyword Planner isn’t connected.' }]), /^This step failed, so the steps after it wait\. Keyword Planner: Keyword Planner isn’t connected\./);
  assert.match(stuckText([{ label: 'A', error: 'x' }, { label: 'B', error: '' }]), /^2 steps failed.*B: it failed without saying why.*closes by itself/);
});

// Google refusing Debug Chrome (SEO 1.16.1): its 403 page is a block, never a result; Google gets a break; reads are
// reused; and the first pass waits for it by itself, without a task.
test('Google’s 403 page is a block, not “no results”', async () => {
  const dbg = await import('../modules/seo/lib/debug-chrome.ts');
  const page = { url: 'https://www.google.com/search?q=postiz%20alternative', title: 'Error 403 (Forbidden)!!1', ms: 0,
    text: '403. That’s an error.\nYour client does not have permission to get URL /search?q=postiz%20alternative from this server. That’s all we know.' };
  assert.equal(dbg.blocked(page), 'Google’s “403 Forbidden” page');
  assert.equal(dbg.blocked({ ...page, title: 'postiz alternative - Google Search', text: 'Results 403 Main Street bakery' }), '');
});

test('after a 403 Google gets a break; a read from the last hours is reused', async () => {
  const data = await import('../modules/seo/lib/data.ts');
  const dbg = await import('../modules/seo/lib/debug-chrome.ts');
  const gp = await import('../modules/seo/lib/google-pause.ts');
  let calls = 0;
  const read = async () => { calls++; return { results: [{ url: 'https://a.example/' }] }; };
  await data.free(bid, 'google', read, 'serp|x|us|en');
  assert.deepEqual(await data.free(bid, 'google', read, 'serp|x|us|en'), { results: [{ url: 'https://a.example/' }] });
  assert.equal(calls, 1, 'the second read came from the last one');
  await assert.rejects(data.free(bid, 'google', async () => { throw new dbg.EngineError('The page showed Google’s “403 Forbidden” page instead of results.', 'blocked'); }), /403 Forbidden/);
  assert.ok(await gp.pausedUntil(), 'a break started');
  await assert.rejects(data.free(bid, 'google', read, 'serp|y|us|en'), /refusing Debug Chrome for now/);
  assert.equal(calls, 1, 'nothing is asked of Google during the break');
  assert.equal(await task(robotTask()), undefined, 'nothing for the owner to click: no robot task');
});
const robotTask = () => `t-seo-robot-${bid}-google`;

test('the first pass waits out Google’s break by itself: no stuck task, the row says until when, then it runs again', async () => {
  const gp = await import('../modules/seo/lib/google-pause.ts');
  await connectAll();
  for (const st of ['audit', 'gsc_read', 'research_seeds', 'kw_planner']) await ran(st, 'done');
  await ran('serp_read', 'failed', 'Google couldn’t be read for any search (The page showed Google’s “403 Forbidden” page instead of results.).');
  await gp.pauseGoogle('test');
  assert.deepEqual(await due(), [], 'nothing reads Google during the break');
  assert.equal(await task(`t-seo-firstpass-${bid}`), undefined, 'not the owner’s to fix');
  const row = ((await seo.state!(bid)) as any).firstPass.steps.find((r: any) => r.step === 'serp_read');
  assert.equal(row.status, 'waiting');
  assert.match(row.detail, /^Starts at \d\d:\d\d: Google refused Debug Chrome/);
  await gp.pauseGoogle('test', -60_000); // the break is over
  await db.q(`UPDATE runs SET ended_at = now() - interval '1 hour' WHERE business_id = $1`, [bid]); // and no Google read in the last 30 minutes
  const [j]: any[] = await due();
  assert.equal(j?.step, 'serp_read');
  assert.match(j.key, /:fixed:/);
});

test('a step held by Google’s pace still counts as done: the Competitor study starts right after Ranking watch (SEO 1.16.2, 1.17.0)', async () => {
  await connectAll();
  for (const st of ['audit', 'gsc_read', 'research_seeds', 'kw_planner', 'serp_read', 'research', 'questions', 'ai_check', 'index_watch']) await ran(st, 'done');
  await ran('rank_watch', 'done');
  const gp = await import('../modules/seo/lib/google-pause.ts');
  for (let i = 0; i < gp.PACE_MAX; i++) assert.equal(await gp.takeGoogleRead(), null);
  assert.ok(await gp.googleWait(), 'Google’s pace is full');
  assert.deepEqual((await due()).map((j: any) => j.step), ['serp_study']);
});

test('the first Ranking watch isn’t done until every search is read, and says what happens next (1.17.0)', async () => {
  const { missingRead } = await import('../modules/seo/lib/ranks.ts');
  assert.equal(missingRead(10, 10), '', 'all read');
  assert.equal(missingRead(0, 10), '', 'none read has its own message');
  assert.match(missingRead(9, 10), /^Google was read for 9 of 10 target searches\. The 9 read are kept; Flash reads the rest/);
  assert.match(missingRead(1, 10, 'ai social media manager: The page showed a bot check instead of results.', true),
    /^Waiting for you to solve the robot check on Google .* Google was read for 1 of 10 target searches so far; they’re kept\.$/);
});

// SEO 1.17.0 (owner's calls 2026-12-12): the first pass finishes every check. A step that stopped for Google's pace
// isn't done (the run after it is); a robot check waits for the owner as long as it takes, and is never a failed day.
const runWith = (step: string, status: string, o: { error?: string; output?: unknown; input?: unknown } = {}) =>
  db.q(`INSERT INTO runs (business_id, tool, step, status, why, error, output, input, dedupe_key, attempts, max_attempts, started_at, ended_at)
        VALUES ($1, 'seo', $2, $3, 'x', $4, $5, $6, $7, 2, 2, now(), now()) RETURNING id`,
  [bid, step, status, o.error ?? '', o.output ? JSON.stringify(o.output) : null, JSON.stringify(o.input ?? {}), `t:${Math.random()}`]).then((r: any) => Number(r[0].id));

test('a Ranking watch that stopped for Google’s pace isn’t done: the Competitor study waits, and it carries on', async () => {
  await connectAll();
  for (const st of ['audit', 'gsc_read', 'research_seeds', 'kw_planner', 'serp_read', 'research', 'questions', 'ai_check', 'index_watch']) await ran(st, 'done');
  const part = await runWith('rank_watch', 'done', { output: { read: 4, carried: { at: new Date().toISOString(), run: null } } });
  const jobs = await due();
  assert.ok(!jobs.some((j: any) => j.step === 'serp_study'), 'the Competitor study needs every search');
  const j: any = jobs.find((x: any) => x.step === 'rank_watch');
  assert.ok(j, 'the Ranking watch carries on (its queued run was lost here)');
  assert.equal(j.input.carry, part);
  assert.match(j.key, /:carry:/);
  const row = ((await seo.state!(bid)) as any).firstPass.steps.find((r: any) => r.step === 'rank_watch');
  assert.notEqual(row.status, 'done');
});

test('a robot check in the first pass: no task but the robot task, held while it’s open, never “stuck”, then carries on from there', async () => {
  await connectAll();
  for (const st of ['audit', 'gsc_read', 'research_seeds', 'kw_planner', 'serp_read', 'research', 'questions', 'index_watch']) await ran(st, 'done');
  const robot = await import('../modules/seo/lib/robot.ts');
  const r = await runWith('rank_watch', 'failed', { error: robot.waitMessage('google') });
  await db.q(`UPDATE runs SET ended_at = now() - interval '3 days' WHERE id = $1`, [r]); // days ago: still not a failed day
  await robot.raiseRobot(bid, 'google', r);
  const held = (await due()).map((j: any) => j.step);
  assert.ok(!held.includes('rank_watch') && !held.includes('ai_check'), 'nothing reads Google while the owner is asked');
  assert.equal(await task(`t-seo-firstpass-${bid}`), undefined, 'not “Your first plan is stuck”');
  const row = ((await seo.state!(bid)) as any).firstPass.steps.find((x: any) => x.step === 'rank_watch');
  assert.equal(row.status, 'you');
  assert.match(row.detail, /Waiting for you: Waiting for you to solve the robot check on Google/);
  await store.setTask(bid, robot.robotTaskId(bid, 'google'), 'done');
  const j: any = (await due()).find((x: any) => x.step === 'rank_watch');
  assert.ok(j, 'solved: it carries on at once');
  assert.equal(j.input.carry, r);
  assert.match(j.key, /:robot:/);
});

// SEO 1.18.3 (2026-12-15): on Mehbooba.chat's first pass Claude Code hit its 5-hour limit, the seed searches failed
// twice, and the pass waited for the next morning while the error said "Flash tries again after it resets".
const LIMIT = (at: string) => `Claude Code has reached its usage limit for now. Flash tries again after it resets. (It said: “You've hit your 5-hour limit · resets ${at} (Asia/Calcutta)”)`;
const ranAt = async (step: string, error: string, ended: Date) =>
  db.q(`INSERT INTO runs (business_id, tool, step, status, why, error, dedupe_key, attempts, max_attempts, started_at, ended_at)
        VALUES ($1, 'seo', $2, 'failed', 'x', $3, $4, 2, 2, $5, $5)`, [bid, step, error, `t:${Math.random()}`, ended]);
const clock = (d: Date) => `${((d.getHours() + 11) % 12) + 1}:${String(d.getMinutes()).padStart(2, '0')}${d.getHours() < 12 ? 'am' : 'pm'}`;

test('the agent’s usage limit: the step waits for the reset, says when, and is no failed day', async () => {
  await ran('audit', 'done');
  await connectAll();
  await ran('gsc_read', 'done');
  const reset = new Date(Date.now() + 2 * 3600e3); reset.setSeconds(0, 0);
  await ranAt('research_seeds', LIMIT(clock(reset)), new Date());
  assert.deepEqual(await due(), [], 'before the reset: nothing queued');
  assert.equal((await task(`t-seo-firstpass-${bid}`))?.status ?? 'none', 'none', 'not “Your first plan is stuck”');
  const row = ((await seo.state!(bid)) as any).firstPass.steps.find((r: any) => r.step === 'research_seeds');
  assert.equal(row.status, 'waiting');
  assert.match(row.detail, /^Starts at \d\d:\d\d: your agent \(Claude Code\) hit its usage limit/);
});

test('the agent’s usage limit: once it has reset, the step runs again the same day', async () => {
  await ran('audit', 'done');
  await connectAll();
  await ran('gsc_read', 'done');
  const hit = new Date(Date.now() - 3 * 3600e3);
  const reset = new Date(Date.now() - 3600e3);
  await ranAt('research_seeds', LIMIT(clock(reset)), hit);
  const [j]: any[] = await due();
  assert.equal(j?.step, 'research_seeds', 'carries on after the reset, not tomorrow morning');
  assert.match(j.why, /usage limit has reset/);
});

test('the app sees the limit while it’s on (the top bar’s pill), and not after', async () => {
  const reset = new Date(Date.now() + 2 * 3600e3); reset.setSeconds(0, 0);
  await ranAt('research_seeds', LIMIT(clock(reset)), new Date());
  const on = await store.agentLimitNow();
  assert.equal(on?.agent, 'Claude Code');
  assert.equal(on?.jobs, 1);
  assert.equal(new Date(on!.until).getHours(), reset.getHours());
  assert.equal(await store.agentLimitNow(new Date(Date.now() + 3 * 3600e3)), null, 'after the reset: gone');
  const page = await store.activityPage(bid, { only: 'problems' });
  assert.equal(page.runs.length, 1);
  assert.ok(page.limit);
});
