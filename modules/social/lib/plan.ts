// The Plan: what the posts are for. Plain code, no model.
//
// Every post has a purpose (what it's for), an idea that serves it, and a style that carries the idea. A post
// may have an ending: a second purpose, small, in the last slide and the caption's last line (a call to action).
//
// The owner either lets Flash decide from a goal (a mix of purposes, nudged by results) or sets how many
// posts of each purpose a week. That count becomes a week pattern (which purpose on which day, with which
// ending), and the pattern becomes slots on the calendar, 4 weeks ahead.

export const PURPOSES = ['entertain', 'connect', 'show', 'prove', 'teach', 'sell'] as const;
export type Purpose = (typeof PURPOSES)[number];
export const ENDINGS = ['sell', 'connect', 'show'] as const;
export type Ending = (typeof ENDINGS)[number] | '';

export const PURPOSE: Record<Purpose, { name: string; does: string; earns: string; ending: string }> = {
  entertain: { name: 'Entertain', does: 'Make them laugh or nod', earns: 'Shares, new people', ending: '' },
  connect: { name: 'Connect', does: 'Opinions, questions, the story behind it', earns: 'Comments, follows', ending: 'Ask a question people want to answer in the comments, or to send it to a friend.' },
  show: { name: 'Show', does: 'The product in use', earns: 'Profile visits, link clicks', ending: 'Point them to see it themselves: the link in bio.' },
  prove: { name: 'Prove', does: 'Reviews, numbers, results', earns: 'Trust', ending: '' },
  teach: { name: 'Teach', does: 'Tips, how-tos, myths', earns: 'Saves', ending: '' },
  sell: { name: 'Sell', does: 'Offers and prices', earns: 'Sales, signups', ending: 'Invite them to try it, with the price or offer if there is one, and the link in bio. One line, never pushy.' },
};

export const GOALS = {
  followers: { name: 'More followers', d: 'More Entertain and Connect', mix: { entertain: 35, connect: 25, show: 15, prove: 10, teach: 10, sell: 5 } },
  signups: { name: 'Signups', d: 'More Show and Prove, link in bio', mix: { entertain: 25, connect: 15, show: 20, prove: 15, teach: 15, sell: 10 } },
  sales: { name: 'Sales', d: 'More Prove and Sell', mix: { entertain: 15, connect: 10, show: 20, prove: 25, teach: 10, sell: 20 } },
} as const;
export type Goal = keyof typeof GOALS;

export type Brand = { bg: string; ink: string; accent: string; font: 'sans' | 'serif'; handle: string };
export type PlanSettings = {
  goal: Goal;
  perWeek: number;
  /** flash: counts come from the goal's mix (and results' nudges); me: from `counts`. */
  by: 'flash' | 'me';
  counts: Record<Purpose, number> | null;
  /** Endings a week. Teach, Prove and Show posts without a Sell or Show ending get a Connect question (Entertain, Connect and Sell end with nothing extra). */
  endings: { sell: number; show: number };
  /** Which purposes may carry a Sell ending. */
  sellOn: Purpose[];
  /** Posting times, local, HH:MM: the first post of a day, and the second when there are more posts than days. */
  times: [string, string];
  /** Days Flash posts on, 0 = Monday … 6 = Sunday (all seven unless the owner turned some off). */
  days: number[];
  /** Nudges to the goal's mix from results, in points, e.g. { teach: 5, sell: -5 }. Only used when by = flash. */
  nudges: Partial<Record<Purpose, number>>;
  nudgeWhy: string;
  /** Styles switched off (all are on unless listed). */
  stylesOff: string[];
  /** Optional weekly Reel target (null = Flash decides, 0..perWeek = aim for N Reels a week). */
  reelsTarget: number | null;
  brand: Brand;
};

const PER_WEEK: Record<string, number> = { light: 3, normal: 5, busy: 10 };
export const DEFAULT_BRAND: Brand = { bg: '#0E1630', ink: '#FFF6EA', accent: '#FF8A3D', font: 'sans', handle: '' };

const HEX = /^#[0-9a-f]{6}$/i;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const int = (x: unknown, lo: number, hi: number, d: number) => { const n = Math.round(Number(x)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };

/** The business's plan, with defaults filled in and every value checked. */
export function planOf(settings: Record<string, any> = {}): PlanSettings {
  const s = settings.social ?? {};
  const level = settings.level ?? 'normal';
  const goal: Goal = s.goal in GOALS ? s.goal : 'signups';
  const days = Array.isArray(s.days) ? [...new Set(s.days.map(Number).filter((d: number) => Number.isInteger(d) && d >= 0 && d <= 6))].sort() as number[] : [];
  if (!days.length) days.push(0, 1, 2, 3, 4, 5, 6);
  // At most two posts a day on the days chosen.
  const perWeek = Math.min(int(s.perWeek, 1, 14, PER_WEEK[level] ?? 5), days.length * 2);
  const counts = s.counts && typeof s.counts === 'object'
    ? Object.fromEntries(PURPOSES.map((p) => [p, int(s.counts[p], 0, 14, 0)])) as Record<Purpose, number> : null;
  const b = s.brand ?? {};
  return {
    goal, perWeek, by: s.by === 'me' && counts ? 'me' : 'flash', counts,
    endings: { sell: int(s.endings?.sell, 0, 14, Math.min(2, perWeek)), show: int(s.endings?.show, 0, 14, 0) },
    sellOn: Array.isArray(s.sellOn) ? PURPOSES.filter((p) => s.sellOn.includes(p) && p !== 'sell') : ['teach', 'prove', 'entertain', 'show'],
    times: [TIME.test(s.times?.[0]) ? s.times[0] : '19:30', TIME.test(s.times?.[1]) ? s.times[1] : '12:30'],
    days,
    nudges: Object.fromEntries(PURPOSES.filter((p) => Number.isFinite(Number(s.nudges?.[p]))).map((p) => [p, int(s.nudges[p], -15, 15, 0)])),
    nudgeWhy: String(s.nudgeWhy ?? '').slice(0, 400),
    stylesOff: Array.isArray(s.stylesOff) ? s.stylesOff.map(String).slice(0, 100) : [],
    reelsTarget: s.reelsTarget != null && s.reelsTarget !== '' && Number.isFinite(Number(s.reelsTarget)) ? int(s.reelsTarget, 0, perWeek, 0) : null,
    brand: {
      bg: HEX.test(b.bg) ? b.bg : DEFAULT_BRAND.bg, ink: HEX.test(b.ink) ? b.ink : DEFAULT_BRAND.ink,
      accent: HEX.test(b.accent) ? b.accent : DEFAULT_BRAND.accent, font: b.font === 'serif' ? 'serif' : 'sans',
      handle: String(b.handle ?? '').replace(/[^\w.@]/g, '').slice(0, 31),
    },
  };
}

/** What a change from the dashboard may set: the same checks, merged onto what's there. */
export function mergePlan(settings: Record<string, any>, patch: Record<string, any>): Record<string, any> {
  const cur = settings.social ?? {};
  const next = { ...cur };
  for (const k of ['goal', 'perWeek', 'by', 'counts', 'endings', 'sellOn', 'times', 'days', 'stylesOff', 'reelsTarget', 'nudges', 'nudgeWhy'] as const) if (k in patch) next[k] = patch[k];
  if (patch.brand) next.brand = { ...(cur.brand ?? {}), ...patch.brand };
  // Store only checked values.
  const p = planOf({ ...settings, social: next });
  return { goal: p.goal, perWeek: p.perWeek, by: p.by, counts: p.counts, endings: p.endings, sellOn: p.sellOn, times: p.times, days: p.days,
    nudges: p.nudges, nudgeWhy: p.nudgeWhy, stylesOff: p.stylesOff, reelsTarget: p.reelsTarget, brand: p.brand };
}

/** The goal's mix with results' nudges, in points that add up to 100. */
export function mixOf(p: PlanSettings): Record<Purpose, number> {
  const base = GOALS[p.goal].mix as Record<Purpose, number>;
  const raw = PURPOSES.map((k) => [k, Math.max(0, base[k] + (p.nudges[k] ?? 0))] as const);
  const sum = raw.reduce((a, [, v]) => a + v, 0) || 1;
  return Object.fromEntries(raw.map(([k, v]) => [k, Math.round((v * 100) / sum)])) as Record<Purpose, number>;
}

/** Posts of each purpose a week. Flash's counts round the mix by largest remainder; the owner's are used as set. */
export function weekCounts(p: PlanSettings): Record<Purpose, number> {
  if (p.by === 'me' && p.counts) {
    const c = { ...p.counts };
    // More than posts a week: take from the biggest first. Fewer: Flash fills the rest from the mix.
    let total = PURPOSES.reduce((a, k) => a + c[k], 0);
    while (total > p.perWeek) { const k = PURPOSES.reduce((a, b) => (c[b] > c[a] ? b : a)); c[k]--; total--; }
    if (total < p.perWeek) {
      const fill = flashCounts(p, p.perWeek - total);
      for (const k of PURPOSES) c[k] += fill[k];
    }
    return c;
  }
  return flashCounts(p, p.perWeek);
}
function flashCounts(p: PlanSettings, n: number): Record<Purpose, number> {
  const mix = mixOf(p);
  const raw = PURPOSES.map((k) => [k, (mix[k] * n) / 100] as const);
  const out = Object.fromEntries(raw.map(([k, v]) => [k, Math.floor(v)])) as Record<Purpose, number>;
  let left = n - PURPOSES.reduce((a, k) => a + out[k], 0);
  for (const [k] of [...raw].sort((a, b) => (b[1] % 1) - (a[1] % 1) || mix[b[0]] - mix[a[0]])) { if (left <= 0) break; out[k]++; left--; }
  return out;
}

export type PatternPost = { weekday: number; at: string; purpose: Purpose; ending: Ending };

/**
 * One week: which purpose on which weekday (0 = Monday), at what time, with which ending.
 * `turn` rotates the order week to week, so Monday isn't always the same purpose.
 */
export function weekPattern(p: PlanSettings, turn = 0): PatternPost[] {
  const c = weekCounts(p);
  const n = PURPOSES.reduce((a, k) => a + c[k], 0);
  if (!n) return [];
  // Purposes in an order where the same one never comes twice in a row (when it can be helped).
  const left = { ...c }; const seq: Purpose[] = [];
  for (let i = 0; i < n; i++) {
    const prev = seq[seq.length - 1];
    const options = PURPOSES.filter((k) => left[k] > 0).sort((a, b) => left[b] - left[a] || PURPOSES.indexOf(a) - PURPOSES.indexOf(b));
    const pick = options.find((k) => k !== prev) ?? options[0];
    seq.push(pick); left[pick]--;
  }
  const r = ((turn % n) + n) % n;
  const order = [...seq.slice(r), ...seq.slice(0, r)];
  // Days: spread evenly over the days the owner posts on; past one a day, the first days get a second post at the second time.
  const on = p.days?.length ? p.days : [0, 1, 2, 3, 4, 5, 6];
  const days = Math.min(n, on.length);
  const weekday = (i: number) => on[Math.floor((i * on.length) / days)];
  const posts: PatternPost[] = order.map((purpose, i) => ({
    weekday: weekday(i % days), at: i < days ? p.times[0] : p.times[1], purpose, ending: '' as Ending,
  }));
  // Endings: Sell where it's allowed (Teach, Prove, … in that order), then Show, then a Connect question
  // on the rest except Entertain (a joke ends on its punchline). A Connect post's own question is its ending;
  // a Sell post needs no second sell.
  let sell = p.endings.sell; let show = p.endings.show;
  const order2 = [...posts].sort((a, b) => p.sellOn.indexOf(a.purpose) - p.sellOn.indexOf(b.purpose));
  for (const x of order2) if (sell > 0 && p.sellOn.includes(x.purpose)) { x.ending = 'sell'; sell--; }
  for (const x of posts) if (show > 0 && !x.ending && x.purpose !== 'show' && x.purpose !== 'sell') { x.ending = 'show'; show--; }
  for (const x of posts) if (!x.ending && x.purpose !== 'entertain' && x.purpose !== 'connect' && x.purpose !== 'sell') x.ending = 'connect';
  return posts.sort((a, b) => a.weekday - b.weekday || a.at.localeCompare(b.at));
}

// ---------------------------------------------------------------- dates (local time; the owner's computer's clock)
/** YYYY-MM-DD in local time. */
export const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** A local date from YYYY-MM-DD (and HH:MM). */
export const dateOf = (day: string, at = '00:00') => { const [y, m, d] = day.slice(0, 10).split('-').map(Number); const [h, mi] = at.split(':').map(Number); return new Date(y, m - 1, d, h || 0, mi || 0); };
export const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
/** Monday of the week `d` is in. */
export const mondayOf = (d: Date) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
/** Weeks since 2024-01-01 (a Monday): turns the pattern week to week. */
export const weekNo = (monday: Date) => Math.round((monday.getTime() - new Date(2024, 0, 1).getTime()) / (7 * 864e5));
