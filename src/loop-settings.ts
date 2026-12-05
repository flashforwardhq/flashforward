// FROZEN LOOP SETTINGS SCHEMA — DO NOT EDIT RULES WITHOUT EXPLICIT OWNER APPROVAL (see AGENTS.md → The loop & RELEASING.md).
//
// The loop's settings: every one, with its default and allowed values, in one place. The heartbeat, the API, the
// dashboard and the CLI all read them from here.
//
// Two kinds:
//   - per business (in businesses.settings): when and how much that business's work may run;
//   - app-wide (the `engine` key in the settings table): what the machine can take, shared by every business.
// The loop reads them on every tick, so a change works without a restart.
import { config } from './config.ts';

export const DEFAULT_TZ = 'Asia/Kolkata';
/** Claude runs a day, by level. `custom` uses the business's own number. */
export const LEVEL_LIMITS: Record<string, number> = { light: 4, normal: 10, busy: 25 };
export const LEVELS = ['light', 'normal', 'busy', 'custom'] as const;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export type BusinessLoop = {
  level: (typeof LEVELS)[number];
  /** Claude runs a day: the level's number, or the business's own with `custom`. */
  dailyLimit: number;
  quiet: { on: boolean; from: string; to: string };
  tz: string;
  paused: boolean;
};
export type Engine = { quick: number; long: number; tickSeconds: number; planMinutes: number };

/** What each setting is, for the Loop page and `ff loop`. */
export const SETTINGS = {
  business: {
    level: { label: 'How much work', values: LEVELS, default: 'normal' },
    dailyLimit: { label: 'Claude runs a day (Custom)', min: 0, max: 200, default: 10 },
    quiet: { label: 'Quiet hours', default: { on: true, from: '22:00', to: '07:00' }, about: 'Only posting and other “anytime” jobs run in these hours.' },
    tz: { label: 'Time zone', default: DEFAULT_TZ, about: 'Quiet hours and the daily limit follow this clock.' },
    paused: { label: 'Paused', default: false },
  },
  engine: {
    quick: { label: 'Quick jobs at once', min: 1, max: 5, default: 1, about: 'Posting, reading results, refreshing tokens: seconds each.' },
    long: { label: 'Long jobs at once', min: 1, max: 5, default: 1, about: 'Claude, research, Reels, SEO checks: minutes each. Each one starts its own Claude.' },
    tickSeconds: { label: 'Check for due jobs every (seconds)', min: 10, max: 300, default: config.tickSeconds },
    planMinutes: { label: 'Ask the tools what’s due every (minutes)', min: 5, max: 120, default: config.heartbeatMinutes },
  },
} as const;

const int = (x: unknown, lo: number, hi: number, d: number) => {
  const n = Math.round(Number(x));
  return x !== null && x !== '' && Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d;
};
export const validTz = (tz: unknown): tz is string => {
  if (typeof tz !== 'string' || !tz) return false;
  try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; }
};

/** A business's loop settings, with defaults filled in. Never throws: a bad stored value falls back to its default. */
export function businessLoop(settings: Record<string, any> = {}): BusinessLoop {
  const B = SETTINGS.business;
  const level = LEVELS.includes(settings.level) ? settings.level : B.level.default;
  const dailyLimit = level === 'custom' ? int(settings.dailyLimit, B.dailyLimit.min, B.dailyLimit.max, B.dailyLimit.default) : LEVEL_LIMITS[level];
  const q = settings.quiet ?? {};
  const quiet = {
    on: q.on !== false,
    from: TIME.test(q.from) ? q.from : B.quiet.default.from,
    to: TIME.test(q.to) ? q.to : B.quiet.default.to,
  };
  return { level, dailyLimit, quiet, tz: validTz(settings.tz) ? settings.tz : DEFAULT_TZ, paused: settings.paused === true };
}

/** Check a change to a business's loop settings. Returns only the keys it knows, cleaned; throws with a reason. */
export function checkBusinessPatch(p: Record<string, any>): Partial<BusinessLoop> {
  const out: Record<string, any> = {};
  if ('level' in p) { if (!LEVELS.includes(p.level)) throw new Error(`Level must be one of ${LEVELS.join(', ')}.`); out.level = p.level; }
  if ('dailyLimit' in p) {
    const { min, max } = SETTINGS.business.dailyLimit;
    const n = Number(p.dailyLimit);
    if (!Number.isInteger(n) || n < min || n > max) throw new Error(`Claude runs a day must be a whole number from ${min} to ${max}.`);
    out.dailyLimit = n;
  }
  if ('quiet' in p) {
    const q = p.quiet ?? {};
    if (typeof q !== 'object') throw new Error('Quiet hours must be { on, from, to }.');
    if (q.on !== false && (!TIME.test(q.from) || !TIME.test(q.to))) throw new Error('Quiet hours need a from and a to, like 22:00 and 07:00.');
    if (q.on !== false && q.from === q.to) throw new Error('Quiet hours can’t start and end at the same time; turn them off instead.');
    out.quiet = { on: q.on !== false, from: TIME.test(q.from) ? q.from : '22:00', to: TIME.test(q.to) ? q.to : '07:00' };
  }
  if ('tz' in p) { if (!validTz(p.tz)) throw new Error(`Unknown time zone “${p.tz}”. Use a name like Asia/Kolkata.`); out.tz = p.tz; }
  if ('paused' in p) out.paused = p.paused === true;
  return out;
}

/** The app-wide engine settings, with defaults filled in. */
export function engineOf(appSettings: Record<string, any> = {}): Engine {
  const e = appSettings.engine ?? {};
  const E = SETTINGS.engine;
  return {
    quick: int(e.quick, E.quick.min, E.quick.max, E.quick.default),
    long: int(e.long, E.long.min, E.long.max, E.long.default),
    tickSeconds: int(e.tickSeconds, E.tickSeconds.min, E.tickSeconds.max, E.tickSeconds.default),
    planMinutes: int(e.planMinutes, E.planMinutes.min, E.planMinutes.max, E.planMinutes.default),
  };
}

/** Check a change to the engine settings. Throws with a reason. */
export function checkEnginePatch(p: Record<string, any>): Partial<Engine> {
  const out: Record<string, number> = {};
  for (const [k, d] of Object.entries(SETTINGS.engine)) {
    if (!(k in p)) continue;
    const n = Number(p[k]);
    if (!Number.isInteger(n) || n < d.min || n > d.max) throw new Error(`${d.label} must be a whole number from ${d.min} to ${d.max}.`);
    out[k] = n;
  }
  return out;
}

// ---------------------------------------------------------------- clocks

/** "HH:MM" and the date parts of `now` on a business's clock. */
function clock(tz: string, now: Date) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(now).map((p) => [p.type, p.value]));
  return {
    y: Number(parts.year), mo: Number(parts.month), d: Number(parts.day),
    hm: `${parts.hour}:${parts.minute}`, h: Number(parts.hour), m: Number(parts.minute), s: Number(parts.second),
  };
}

/** Is it quiet hours for this business right now? */
export function inQuiet(l: Pick<BusinessLoop, 'quiet' | 'tz'>, now = new Date()): boolean {
  if (!l.quiet.on) return false;
  const { from, to } = l.quiet;
  const hm = clock(l.tz, now).hm;
  return from < to ? hm >= from && hm < to : hm >= from || hm < to;
}

/** UTC offset (ms) of `tz` at `at`, to the second. */
function offsetMs(tz: string, at: Date): number {
  const c = clock(tz, at);
  return Date.UTC(c.y, c.mo - 1, c.d, c.h, c.m, c.s) - Math.floor(at.getTime() / 1000) * 1000;
}

/** Midnight that began the business's current day, as a moment in time (the daily limit counts from here). */
export function startOfDay(tz: string, now = new Date()): Date {
  const c = clock(tz, now);
  const utcMidnight = Date.UTC(c.y, c.mo - 1, c.d, 0, 0, 0);
  const guess = new Date(utcMidnight - offsetMs(tz, now));
  return new Date(utcMidnight - offsetMs(tz, guess));
}
