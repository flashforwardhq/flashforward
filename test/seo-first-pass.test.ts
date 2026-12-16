// SEO's first pass (modules/seo/lib/first-pass.ts): a step is queued only once every step it comes after is done, and
// none is skipped. Pure: no app code that reads the database is imported, so this never touches one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firstPass, FIRST_PASS } from '../modules/seo/lib/first-pass.ts';

/** A fake firstRun: steps in `doneSet` are done, steps in `waiting` are queued or running, the rest get a job. */
function world(doneSet: string[], waiting: string[] = []) {
  const asked: string[] = [];
  const first = async (step: string, _l: string, why: string, input?: Record<string, unknown>) => {
    asked.push(step);
    if (doneSet.includes(step)) return 'done' as const;
    if (waiting.includes(step)) return null;
    return { step, why, input, key: `seo.${step}:1:first`, business: 1, maxAttempts: 2 };
  };
  const done = async (step: string) => doneSet.includes(step);
  return { first, done, asked };
}
const steps = (due: { step: string }[]) => due.map((d) => d.step).sort();

test('nothing before the research is done', async () => {
  const w = world([]);
  assert.deepEqual(await firstPass(w.first, w.done), []);
  assert.deepEqual(w.asked, []);
});

test('after research: questions, indexing and ranking watch, each tried once', async () => {
  const w = world(['research']);
  const due = await firstPass(w.first, w.done);
  assert.deepEqual(steps(due), ['index_watch', 'questions', 'rank_watch']);
  assert.ok(due.every((d) => d.maxAttempts === 1));
  assert.deepEqual(due.find((d) => d.step === 'questions')!.input, { onlyIfMissing: true });
});

test('the AI check waits for the questions, the competitor study for the ranking watch', async () => {
  const w = world(['research'], ['questions', 'rank_watch']);
  assert.deepEqual(steps(await firstPass(w.first, w.done)), ['index_watch']);
  assert.ok(!w.asked.includes('ai_check') && !w.asked.includes('serp_study'));
});

test('the review waits for the AI check even when the competitor study is done', async () => {
  const w = world(['research', 'questions', 'rank_watch', 'serp_study', 'index_watch']);
  assert.deepEqual(steps(await firstPass(w.first, w.done)), ['ai_check']);
  assert.ok(!w.asked.includes('review'));
});

test('a failed AI check (no job today) holds the review back', async () => {
  const w = world(['research', 'questions', 'rank_watch', 'serp_study', 'index_watch'], ['ai_check']);
  assert.deepEqual(await firstPass(w.first, w.done), []);
  assert.ok(!w.asked.includes('review'));
});

test('the review once the AI check and the competitor study are done', async () => {
  const w = world(['research', 'questions', 'ai_check', 'rank_watch', 'serp_study', 'index_watch']);
  assert.deepEqual(steps(await firstPass(w.first, w.done)), ['review']);
});

test('all done: nothing to queue', async () => {
  const w = world(['research', ...FIRST_PASS.map((s) => s.step)]);
  assert.deepEqual(await firstPass(w.first, w.done), []);
});

test('the list is in order: every step comes after research or a step above it', () => {
  const seen = new Set(['research']);
  for (const s of FIRST_PASS) { for (const a of s.after) assert.ok(seen.has(a), `${s.step} after ${a}`); seen.add(s.step); }
});

// A new site (1.5.0): every research step, none skipped, and the first report only after all of them.
import { passSays, REPORT_PASS, passRows } from '../modules/seo/lib/first-pass.ts';
const ALL = REPORT_PASS.map((s) => s.step);
const upTo = (step: string) => ALL.slice(0, ALL.indexOf(step) + 1);

test('new site: the audit first, nothing else', async () => {
  const w = world([]);
  assert.deepEqual(steps(await firstPass(w.first, w.done, REPORT_PASS)), ['audit']);
});

test('new site: research parts strictly in order', async () => {
  assert.deepEqual(steps(await firstPass(world(['audit']).first, world(['audit']).done, REPORT_PASS)), ['gsc_read']);
  for (const [done, next] of [['gsc_read', 'research_seeds'], ['research_seeds', 'kw_planner'], ['kw_planner', 'serp_read'], ['serp_read', 'research']]) {
    const w = world(upTo(done));
    assert.deepEqual(steps(await firstPass(w.first, w.done, REPORT_PASS)), [next], `after ${done}`);
  }
});

test('new site: a thin profile holds the seeds (and so everything after)', async () => {
  const w = world(['audit', 'gsc_read']);
  assert.deepEqual(await firstPass(w.first, w.done, REPORT_PASS, (s) => s === 'research_seeds'), []);
});

test('new site: a failed Keyword Planner holds Google, research and the report', async () => {
  const w = world(upTo('research_seeds'), ['kw_planner']);
  assert.deepEqual(await firstPass(w.first, w.done, REPORT_PASS), []);
  assert.ok(!w.asked.includes('serp_read') && !w.asked.includes('first_report'));
});

test('new site: the report waits for the AI check, the competitor study and indexing', async () => {
  const base = [...upTo('research'), 'questions', 'rank_watch'];
  for (const missing of ['ai_check', 'serp_study', 'index_watch']) {
    const w = world([...base, 'ai_check', 'serp_study', 'index_watch'].filter((s) => s !== missing), [missing]);
    assert.deepEqual(await firstPass(w.first, w.done, REPORT_PASS), [], `without ${missing}`);
    assert.ok(!w.asked.includes('first_report'));
  }
  const w = world(ALL.filter((s) => s !== 'first_report'));
  assert.deepEqual(steps(await firstPass(w.first, w.done, REPORT_PASS)), ['first_report']);
});

test('new site: the list is in order and ends with the first report', () => {
  const seen = new Set<string>();
  for (const s of REPORT_PASS) { for (const a of s.after) assert.ok(seen.has(a), `${s.step} after ${a}`); seen.add(s.step); }
  assert.equal(ALL.at(-1), 'first_report');
  for (const st of ['audit', 'gsc_read', 'kw_planner', 'serp_read', 'research', 'ai_check', 'rank_watch', 'serp_study', 'index_watch']) assert.ok(ALL.includes(st), st);
});

test('the Game plan rows say where each step is', () => {
  const rows = passRows(REPORT_PASS, {
    audit: { status: 'done', summary: 'Audited 10 pages' }, gsc_read: { status: 'done' }, research_seeds: { status: 'running' },
    kw_planner: { status: 'failed', error: 'not signed in' },
  }, new Set(['kw_planner']));
  const by = Object.fromEntries(rows.map((r) => [r.step, r]));
  assert.equal(by.audit.status, 'done');
  assert.equal(by.research_seeds.status, 'running');
  assert.equal(by.kw_planner.status, 'you');
  assert.equal(by.serp_read.status, 'waiting');
  assert.match(by.serp_read.detail, /Keyword Planner/);
  assert.match(by.first_report.detail, /AI answers check/);
});

test('the steps left, in the owner’s words: when, how far, and why (1.19.0)', () => {
  const now = new Date(2026, 11, 15, 18, 40), next = new Date(2026, 11, 15, 18, 47).toISOString();
  const rows = passRows(REPORT_PASS, {
    audit: { status: 'done' }, ai_check: { status: 'queued', next, progress: '25 of 45 answers in' }, rank_watch: { status: 'running' },
  }, new Set());
  const say = (step: string, at = now) => passSays(rows.find((r) => r.step === step)!, at);
  assert.equal(say('rank_watch').when, 'Running now');
  assert.equal(say('ai_check').when, 'Continues 18:47');
  assert.match(say('ai_check').detail, /^25 of 45 answers in\./);
  assert.equal(say('ai_check', new Date(2026, 11, 15, 18, 48)).when, 'Up next', 'its time has come');
  assert.equal(say('serp_study').when, 'Waiting');
  assert.match(say('serp_study').detail, /After Ranking watch/);
});
