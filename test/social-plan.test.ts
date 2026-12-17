// Social posts' Plan: plain code, no database. Which days posts go on, and the limits on posts a week.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planOf, weekPattern, mergePlan } from '../modules/social/lib/plan.ts';

test('posts spread over every day by default', () => {
  const p = planOf({ social: { perWeek: 7 } });
  assert.deepEqual(p.days, [0, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(weekPattern(p).map((x) => x.weekday), [0, 1, 2, 3, 4, 5, 6]);
});

test('posts only go on the days the owner chose', () => {
  const p = planOf({ social: { perWeek: 3, days: [0, 2, 4] } });
  assert.deepEqual(weekPattern(p).map((x) => x.weekday), [0, 2, 4]);
  const five = planOf({ social: { perWeek: 2, days: [0, 1, 2, 3, 4] } });
  for (const x of weekPattern(five)) assert.ok(five.days.includes(x.weekday));
});

test('more posts than days: the second post of a day goes at the second time', () => {
  const p = planOf({ social: { perWeek: 5, days: [1, 3, 5], times: ['19:30', '12:30'] } });
  const w = weekPattern(p);
  assert.equal(w.length, 5);
  for (const x of w) assert.ok([1, 3, 5].includes(x.weekday));
  assert.equal(w.filter((x) => x.at === '12:30').length, 2);
});

test('posts a week is capped at two a day on the chosen days, and bad days are dropped', () => {
  assert.equal(planOf({ social: { perWeek: 14, days: [5, 6] } }).perWeek, 4);
  assert.deepEqual(planOf({ social: { days: [9, -1, 'x', 2, 2] } }).days, [2]);
  assert.deepEqual(planOf({ social: { days: [] } }).days, [0, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(mergePlan({}, { days: [6, 0] }).days, [0, 6]);
});

test('weekPattern leaves entertain posts clean without auto-attaching connect endings', () => {
  const p = planOf({ social: { perWeek: 5, by: 'me', counts: { entertain: 2, connect: 1, show: 1, prove: 1, teach: 0, sell: 0 }, endings: { sell: 0, show: 0 } } });
  const w = weekPattern(p);
  assert.deepEqual(w.filter((x) => x.purpose === 'entertain').map((x) => x.ending), ['', '']);
  assert.deepEqual(w.filter((x) => x.purpose === 'prove').map((x) => x.ending), ['connect']);
});
