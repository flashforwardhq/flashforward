// Is a target search moving? (modules/seo/lib/trend.ts, SEO 1.5.0) Top 5 is left as it is; below it, a search whose
// place and impressions both stood still for a month is stuck and must get a task. Pure: no database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { judge, windows, type Trend } from '../modules/seo/lib/trend.ts';

const w = (impressions: number, position: number | null) => ({ impressions, clicks: 0, position });
const t = (now: any, before: any, google: Trend['google'] = null): Trend => ({ now, before, from: 'weekly', google });

test('top 5 is left as it is, even with flat impressions', () => {
  assert.equal(judge(t(w(400, 3.2), w(400, 3.1))).verdict, 'protect');
  assert.equal(judge(t(w(400, 5), w(420, 5))).verdict, 'protect');
});
test('top 5 that lost 30% of its impressions is looked at again', () => {
  const v = judge(t(w(250, 4), w(400, 4)));
  assert.equal(v.verdict, 'dropped');
  assert.match(v.why, /fell 38%/);
});
test('below the top 5: better place or more impressions means it is climbing', () => {
  assert.equal(judge(t(w(300, 8), w(300, 9.5))).verdict, 'improving');
  assert.equal(judge(t(w(330, 12), w(300, 12))).verdict, 'improving');
});
test('below the top 5: neither moved means stuck', () => {
  const v = judge(t(w(305, 11.6), w(300, 12)));
  assert.equal(v.verdict, 'stuck');
  assert.match(v.why, /neither moved/);
  assert.equal(judge(t(w(200, 9), w(300, 8))).verdict, 'stuck');
});
test('below the top 5 with no earlier month is stuck (always looked at)', () => {
  assert.equal(judge(t(w(300, 14), null)).verdict, 'stuck');
});
test('a page waiting out a change is not judged', () => {
  assert.equal(judge(t(w(300, 14), w(300, 14)), true).verdict, 'waiting');
});
test('few impressions: Flash’s Google read decides', () => {
  assert.equal(judge(t(w(20, 7), w(15, 9), { first: 18, last: 12, weeks: 4 })).verdict, 'improving');
  assert.equal(judge(t(w(20, 7), w(15, 9), { first: 12, last: 12, weeks: 4 })).verdict, 'stuck');
  assert.equal(judge(t(w(20, 7), null, { first: 6, last: 4, weeks: 3 })).verdict, 'protect');
  assert.equal(judge(t(null, null, { first: null, last: null, weeks: 3 })).verdict, 'stuck');
  assert.equal(judge(t(null, null, null)).verdict, 'stuck');
});

test('windows: four 7-day weeks against the four before', () => {
  const rows = Array.from({ length: 8 }, (_, i) => ({ week: new Date(Date.UTC(2026, 10, 30 - i * 7)).toISOString().slice(0, 10), days: 7, impressions: i < 4 ? 100 : 50, clicks: 1, position: i < 4 ? 8 : 10 }));
  const r = windows(rows, null, null);
  assert.equal(r.from, 'weekly');
  assert.deepEqual([r.now?.impressions, r.now?.position, r.before?.impressions, r.before?.position], [400, 8, 200, 10]);
});
test('windows: the first time, the 28 before come from the 3-month export', () => {
  const r = windows([], w(280, 10), w(900, 12));
  assert.equal(r.from, 'quarter');
  assert.equal(r.before?.impressions, Math.round(620 * 28 / 62)); // 280
  assert.equal(r.before?.position, Math.round(((12 * 900 - 10 * 280) / 620) * 10) / 10); // 12.9
});
test('windows: only 28 days known means no earlier month', () => {
  const r = windows([], w(280, 10), null);
  assert.equal(r.before, null);
  assert.equal(r.now?.impressions, 280);
});
test('a new page is not judged stuck before day 60, but a top-5 one is still protected', () => {
  const v = judge(t(w(305, 14), w(300, 14)), false, 20);
  assert.equal(v.verdict, 'waiting');
  assert.match(v.why, /new page, live 20 days: judged from day 60/);
  assert.equal(judge(t(w(305, 14), w(300, 14)), false, 61).verdict, 'stuck');
  assert.equal(judge(t(w(400, 3), w(400, 3)), false, 10).verdict, 'protect');
});
