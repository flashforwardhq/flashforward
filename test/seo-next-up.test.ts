// The Overview's Next 5 (SEO 1.19.0): every source in one list, in order, at times that will really happen. Plain
// functions, no database. Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { businessLoop } from '../src/loop-settings.ts';
import { passRows, REPORT_PASS } from '../modules/seo/lib/first-pass.ts';
import { nextDay, nextUp, type Job, type Routine, type UpInput } from '../modules/seo/lib/next-up.ts';
import { flashNow, upWhen } from '../modules/seo/lib/up-when.ts';

const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
const loop = businessLoop({ tz, level: 'normal', quiet: { on: true, from: '22:00', to: '07:00' } });
const at = (h: number, m = 0, day = 15) => new Date(2026, 11, day, h, m);
const now = at(18, 50);
const job = (step: string, o: Partial<Job> = {}): Job => ({ step, title: step, status: 'queued', run_at: at(18, 53), now: true, ...o });
const gsc: Routine = { step: 'gsc_chrome', title: 'Search Console numbers', every: 'Every night', at: at(21), thinks: true };
const up = (o: Partial<UpInput> = {}) => nextUp({ now, loop, used: 0, jobs: [], pass: null, passSteps: REPORT_PASS, tasks: [], routines: [], ...o });
const done = (...steps: string[]) => Object.fromEntries(steps.map((s) => [s, { status: 'done' }]));

test('the first pass and tonight’s routine, in the order they happen', () => {
  const pass = passRows(REPORT_PASS, { ...done('audit', 'gsc_read', 'research_seeds', 'kw_planner', 'serp_read', 'research', 'questions', 'index_watch'),
    ai_check: { status: 'running', progress: '29 of 45 answers in' }, rank_watch: { status: 'queued', progress: '1 of 10 searches read' } }, new Set());
  const list = up({ pass, jobs: [job('rank_watch'), job('ai_check', { status: 'running' })], routines: [gsc] });
  assert.deepEqual(list.map((x) => [x.title, upWhen(x, now)]), [['AI answers check', 'Running now'], ['Ranking watch', 'Continues today at 18:53'],
    ['Competitor study', 'After Ranking watch'], ['Your action plan', 'After Competitor study'], ['Search Console numbers', 'Today 21:00']]);
  assert.match(list[0].detail, /ChatGPT and Google AI name you/);
  assert.equal(list[0].progress, '29 of 45 answers in');
  assert.match(list[3].detail, /what to fix first, and why/);
  assert.ok(REPORT_PASS.every((s) => s.about), 'every step says what it is for');
});

test('every source together, five at most, and nothing twice', () => {
  const tasks = [{ id: 1, title: 'Fix titles', status: 'todo', run_at: at(19, 30) }, { id: 2, title: 'Write a page', status: 'doing' }, { id: 3, title: 'Yours', status: 'you' }, { id: 4, title: 'Later', status: 'todo', run_at: at(10, 0, 20) }];
  const list = up({ tasks, jobs: [job('work_task', { status: 'running', title: 'Write a page', task: 2 })], routines: [gsc],
    publish: { waiting: [{ page: '/pricing' }], checking: [{ page: '/about', next: at(18, 55).toISOString() }] } });
  assert.deepEqual(list.map((x) => x.title), ['Write a page', 'Publish /pricing', 'Check /about on the live site', 'Fix titles', 'Search Console numbers']);
  assert.equal(up({ jobs: [job('gsc_chrome')], routines: [gsc] }).length, 1, 'queued: not listed as a routine too');
});

test('a step that needs the owner stays, marked', () => {
  const pass = passRows(REPORT_PASS, done('audit'), new Set(), { gate: 'Connect Google' });
  assert.equal(upWhen(up({ pass })[0], now), 'Needs you');
});

test('quiet hours and the daily limit move a time to when it will really start', () => {
  const task = (d: Date) => [{ id: 1, title: 'x', status: 'todo', run_at: d }];
  assert.equal(upWhen(up({ tasks: task(at(23)) })[0], now), 'Tomorrow 07:00');
  const [late] = up({ routines: [gsc], used: loop.dailyLimit });
  assert.equal(upWhen(late, now), 'Tomorrow 07:00');
  assert.match(late.detail, /agent runs are used/);
  assert.equal(upWhen(up({ used: loop.dailyLimit, jobs: [job('research', { thinks: true })] })[0], now), 'Today 18:53', 'work the owner started isn’t held');
});

test('paused, or SEO off: nothing is promised', () => {
  assert.deepEqual(up({ off: true, routines: [gsc] }), []);
  assert.deepEqual(up({ loop: { ...loop, paused: true }, routines: [gsc] }), []);
});

test('a routine’s next run: today if it’s still to come, at once if it’s due, else the next one', () => {
  const every = () => true, monday = (d: Date) => d.getDay() === 1;
  assert.deepEqual(nextDay(now, 21, every), at(21));
  assert.deepEqual(nextDay(now, 18, every), now);
  assert.deepEqual(nextDay(now, 18, every, true), at(18, 0, 16));
  assert.deepEqual(nextDay(now, 10, monday), at(10, 0, 21));
  assert.equal(upWhen({ title: '', detail: '', state: 'timed', at: at(10, 0, 21).toISOString() }, now), 'Mon 10:00');
});

test('the status pill counts SEO jobs only, and names the module Flash is busy with', () => {
  const say = (runs: string[], o = {}) => { const n = flashNow(runs.map((r) => ({ tool: r.split(':')[0], status: r.split(':')[1] })), o); return `${n.head} · ${n.text}`; };
  assert.equal(say(['seo:queued', 'seo:queued', 'social:queued', 'seo:done']), 'On · 2 SEO jobs queued');
  assert.equal(say(['social:queued']), 'Idle · no SEO jobs queued');
  assert.equal(say(['social:running', 'seo:queued']), 'Working on Social posts · 1 SEO job queued');
  assert.equal(say(['social:running', 'seo:running'], { job: 'Ranking watch' }), 'Working · Ranking watch');
  assert.equal(say(['seo:queued'], { cap: { used: 10, limit: 10 } }), 'Daily limit used · 10 of 10 runs · 1 SEO job queued');
  const limit = { until: at(19, 30).toISOString() };
  assert.equal(say(['seo:queued'], { limit, cap: { used: 10, limit: 10 } }), 'Usage limit · resets at 19:30 · 1 SEO job queued', 'it outranks the daily limit');
  assert.equal(say(['seo:running'], { limit, job: 'Ranking watch' }), 'Working · Ranking watch', 'a job that needs no agent still runs');
  assert.equal(say(['social:queued'], { limit }), 'Idle · no SEO jobs queued');
  assert.equal(say(['social:queued'], { cap: { used: 10, limit: 10 } }), 'Idle · no SEO jobs queued', 'no SEO work waits for it');
  assert.equal(say(['seo:running'], { paused: true }), 'Paused · Nothing runs until you resume');
});

test('a first-pass step stopped at the agent’s usage limit shows when it carries on; one about to start is up next', async () => {
  const { passRows, passSays } = await import('../modules/seo/lib/first-pass.ts');
  const limit = passRows(REPORT_PASS, { audit: { status: 'failed', error: 'You’ve hit your 5-hour limit' } }, new Set(), { pauses: { audit: 'Starts at 19:30: your agent hit its usage limit' }, pauseUntil: { audit: at(19, 30).toISOString() } });
  const list = up({ pass: limit });
  assert.deepEqual([list[0].title, upWhen(list[0], now)], ['Site audit', 'Today 19:30']);
  assert.equal(passSays(limit[0], now).when, 'Waiting');
  const fresh = passRows(REPORT_PASS, {}, new Set())[0];
  assert.deepEqual(passSays(fresh, now), { when: 'Up next', detail: 'Flash starts it at its next check, within 15 minutes' });
});

test('owner-only slots stay available while the daily agent budget is exhausted', () => {
  const list = up({used: loop.dailyLimit, tasks: [
    {id: 1, who:'you', title:'Confirm details',status:'todo',run_at:at(19)},
    {id: 2, who:'flash',title:'Edit page',status:'todo',run_at:at(19,15)},
  ]});
  assert.deepEqual(list.map(row => upWhen(row,now)), ['Today 19:00','Tomorrow 07:00']);
});
