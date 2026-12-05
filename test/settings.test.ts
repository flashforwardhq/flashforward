// The loop's settings (src/loop-settings.ts): defaults, checks and clocks. No database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { businessLoop, checkBusinessPatch, checkEnginePatch, engineOf, inQuiet, startOfDay } from '../src/loop-settings.ts';

test('a business with no loop settings gets the defaults', () => {
  assert.deepEqual(businessLoop({}), { level: 'normal', dailyLimit: 10, quiet: { on: true, from: '22:00', to: '07:00' }, tz: 'Asia/Kolkata', paused: false });
});

test('levels set the daily limit; Custom uses the business’s own number', () => {
  assert.equal(businessLoop({ level: 'light' }).dailyLimit, 4);
  assert.equal(businessLoop({ level: 'busy', dailyLimit: 2 }).dailyLimit, 25);
  assert.equal(businessLoop({ level: 'custom', dailyLimit: 7 }).dailyLimit, 7);
  assert.equal(businessLoop({ level: 'custom' }).dailyLimit, 10);
});

test('bad stored values fall back to defaults instead of breaking the loop', () => {
  const l = businessLoop({ level: 'huge', quiet: { from: '25:00', to: 'x' }, tz: 'Mars/Base', dailyLimit: -5 });
  assert.equal(l.level, 'normal');
  assert.deepEqual(l.quiet, { on: true, from: '22:00', to: '07:00' });
  assert.equal(l.tz, 'Asia/Kolkata');
});

test('changes are checked: bad ones are refused with a reason', () => {
  assert.deepEqual(checkBusinessPatch({ level: 'custom', dailyLimit: 6, tz: 'Europe/London', quiet: { on: true, from: '23:00', to: '06:00' } }),
    { level: 'custom', dailyLimit: 6, tz: 'Europe/London', quiet: { on: true, from: '23:00', to: '06:00' } });
  assert.throws(() => checkBusinessPatch({ level: 'huge' }), /Level must be/);
  assert.throws(() => checkBusinessPatch({ dailyLimit: 2.5 }), /whole number/);
  assert.throws(() => checkBusinessPatch({ dailyLimit: 500 }), /from 0 to 200/);
  assert.throws(() => checkBusinessPatch({ tz: 'Mars/Base' }), /Unknown time zone/);
  assert.throws(() => checkBusinessPatch({ quiet: { on: true, from: '22:00', to: '22:00' } }), /same time/);
  assert.throws(() => checkBusinessPatch({ quiet: { on: true, from: '9pm', to: '07:00' } }), /like 22:00/);
  assert.deepEqual(checkBusinessPatch({ quiet: { on: false } }), { quiet: { on: false, from: '22:00', to: '07:00' } });
  assert.deepEqual(checkBusinessPatch({ ask: 'always', tools: {} }), {}, 'other settings are not the loop’s');
});

test('engine settings: defaults, checks', () => {
  assert.deepEqual(engineOf({}), { quick: 1, long: 1, tickSeconds: 30, planMinutes: 15 });
  assert.deepEqual(checkEnginePatch({ long: 2, quick: 3 }), { long: 2, quick: 3 });
  assert.throws(() => checkEnginePatch({ long: 0 }), /Long jobs at once must be a whole number from 1 to 5/);
  assert.throws(() => checkEnginePatch({ tickSeconds: 1 }), /from 10 to 300/);
});

test('quiet hours across midnight and within a day, on the business’s clock', () => {
  const at = (iso: string) => new Date(iso);
  const night = { quiet: { on: true, from: '22:00', to: '07:00' }, tz: 'Asia/Kolkata' };
  assert.equal(inQuiet(night, at('2026-12-02T17:00:00Z')), true);   // 22:30 IST
  assert.equal(inQuiet(night, at('2026-12-02T01:00:00Z')), true);   // 06:30 IST
  assert.equal(inQuiet(night, at('2026-12-02T01:30:00Z')), false);  // 07:00 IST: ends
  assert.equal(inQuiet(night, at('2026-12-02T06:30:00Z')), false);  // 12:00 IST
  const lunch = { quiet: { on: true, from: '12:00', to: '13:00' }, tz: 'Europe/London' };
  assert.equal(inQuiet(lunch, at('2026-12-02T12:30:00Z')), true);
  assert.equal(inQuiet({ ...night, quiet: { ...night.quiet, on: false } }, at('2026-12-02T17:00:00Z')), false);
});

test('the day starts at midnight on the business’s clock', () => {
  const now = new Date('2026-12-02T06:30:00Z'); // 12:00 IST, 01:30 New York
  assert.equal(startOfDay('Asia/Kolkata', now).toISOString(), '2026-12-01T18:30:00.000Z');
  assert.equal(startOfDay('America/New_York', now).toISOString(), '2026-12-02T05:00:00.000Z');
  // DST transitions in New York: spring forward (2026-03-08) and fall back (2026-11-01).
  assert.equal(startOfDay('America/New_York', new Date('2026-03-08T16:00:00Z')).toISOString(), '2026-03-08T05:00:00.000Z');
  assert.equal(startOfDay('America/New_York', new Date('2026-11-01T17:00:00Z')).toISOString(), '2026-11-01T04:00:00.000Z');
});
