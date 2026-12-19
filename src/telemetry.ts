// Usage the FlashForward team sees (app 1.18.0, the owner's call 2026-12-19): on by default, said on the first screen,
// off with one switch (Settings → Help improve FlashForward), `npm run ff -- telemetry off` or FLASHFORWARD_TELEMETRY=0.
// Every field that leaves this computer is listed in TELEMETRY.md; keep the two in step.
//
//   capture(event, props, bid?)  one event, tied to this install (a random id) and, with `bid`, to the business
//   startTelemetry()             app_started now, then daily_active once a day with each business's details
//
// Never sent: what posts, pages or chats say, facts, competitors, comments, emails, keys, error messages.
// Plain fetch to PostHog's capture API (no dependency). Never throws, never waits more than 5 s, never blocks the app.
import { randomUUID } from 'node:crypto';
import { arch, platform, release } from 'node:os';
import { q } from './db.ts';
import { APP_VERSION, MODULES } from './version.ts';
import { chosenBrowser } from './browser-app.ts';
import { config } from './config.ts';

// FlashForward's own PostHog organization and project (US), shared with nothing else. A project key can only send
// events, so it's safe in public code. Empty = nothing is sent.
const KEY = 'phc_mQivw35hJtoL6F7MEvqeE9sWy6DVk9yVw4asbmNk3ffj';
const HOST = 'https://us.i.posthog.com';
const SURFACE = 'flashforward';

type State = { on: boolean; id: string; day?: string };

/** Off for this process, whatever the setting says: the env switch, the tests, CI. */
export function envOff() {
  const v = String(process.env.FLASHFORWARD_TELEMETRY ?? '').toLowerCase();
  return !KEY || ['0', 'off', 'false', 'no'].includes(v) || !!process.env.NODE_TEST_CONTEXT || !!process.env.CI;
}

let cached: State | null = null;
async function state(): Promise<State> {
  if (cached) return cached;
  const [r] = await q(`SELECT value FROM settings WHERE key = 'telemetry'`);
  let s = r?.value as State | undefined;
  if (!s?.id) {
    s = { on: s?.on ?? true, id: randomUUID() };
    await q(`INSERT INTO settings (key, value) VALUES ('telemetry', $1) ON CONFLICT (key) DO NOTHING`, [JSON.stringify(s)]);
    const [again] = await q(`SELECT value FROM settings WHERE key = 'telemetry'`);
    s = (again?.value as State) ?? s;
  }
  return (cached = s);
}
async function save(patch: Partial<State>) {
  const s = { ...(await state()), ...patch };
  await q(`INSERT INTO settings (key, value) VALUES ('telemetry', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [JSON.stringify(s)]);
  cached = s;
  return s;
}

/** What Settings and `ff telemetry` show. */
export async function telemetryState() {
  const s = await state();
  return { on: s.on && !envOff(), setting: s.on, envOff: envOff(), id: s.id };
}

/** The owner's switch. Turning it off sends one last `telemetry_off`, so we know how many say no (nothing else). */
export async function setTelemetry(on: boolean) {
  const was = (await state()).on;
  await save({ on });
  if (was !== on) void capture(on ? 'telemetry_on' : 'telemetry_off', {}, null, true);
  return telemetryState();
}

const pending = new Set<Promise<unknown>>();
/** Wait for events still being sent (the CLI calls this before it exits). */
export async function flush() { await Promise.allSettled([...pending]); }

const businessKey = (id: string, bid: number) => `${id}:${bid}`;

async function send(body: Record<string, unknown>) {
  const p = fetch(`${HOST}/i/v0/e/`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ api_key: KEY, ...body }), signal: AbortSignal.timeout(5000),
  }).catch(() => { /* offline, blocked: never matters to the owner */ });
  pending.add(p);
  p.finally(() => pending.delete(p));
  await p;
}

/** One event. `bid` ties it to that business. Never throws. */
export async function capture(event: string, props: Record<string, unknown> = {}, bid?: number | null, last = false) {
  try {
    if (envOff()) return;
    const s = await state();
    if (!s.on && !last) return; // `last`: the one telemetry_off, sent just after the switch is saved
    await send({
      event, distinct_id: s.id, timestamp: new Date().toISOString(),
      properties: {
        ...props, app_surface: SURFACE, app_version: APP_VERSION,
        $geoip_disable: true, $process_person_profile: true, // where they are comes from the time zone they chose, not the IP
        ...(bid ? { $groups: { business: businessKey(s.id, bid) } } : {}),
      },
    });
  } catch { /* never break the app for this */ }
}

/** A business's details on its PostHog group: who it is, what it's set up for, how much it has made. */
export async function describeBusiness(bid: number) {
  try {
    if (envOff()) return;
    const s = await state();
    if (!s.on) return;
    const [b] = await q(`SELECT name, site, line, settings, created_at FROM businesses WHERE id = $1`, [bid]);
    if (!b) return;
    const [n] = await q(`SELECT count(*)::int AS made,
        count(*) FILTER (WHERE status IN ('approved', 'scheduled', 'posted', 'failed'))::int AS approved,
        count(*) FILTER (WHERE status = 'posted')::int AS posted,
        count(*) FILTER (WHERE status = 'discarded')::int AS discarded FROM items WHERE business_id = $1`, [bid]);
    const set = b.settings ?? {};
    const tools = MODULES.filter((m) => !m.core && set.tools?.[m.id] !== false).map((m) => m.id);
    await send({
      event: '$groupidentify', distinct_id: s.id,
      properties: {
        app_surface: SURFACE, $geoip_disable: true, $group_type: 'business', $group_key: businessKey(s.id, bid),
        $group_set: {
          name: b.name, website: b.site, about: b.line, timezone: set.tz ?? 'Asia/Kolkata', level: set.level ?? 'normal',
          tools, items_made: n.made, items_approved: n.approved, items_posted: n.posted, items_discarded: n.discarded,
          paused: !!set.paused, added: new Date(b.created_at).toISOString().slice(0, 10),
        },
      },
    });
  } catch { /* never break the app for this */ }
}

async function machine() {
  const [a] = await q(`SELECT value FROM settings WHERE key = 'agent_setup'`);
  const agent = a?.value ?? {};
  return {
    os: platform(), os_release: release(), arch: arch(), node: process.version,
    agent: agent.id ?? '', agent_version: agent.version ?? '', chrome: agent.browser ?? '', browser: chosenBrowser() ?? '',
    modules: Object.fromEntries(MODULES.map((m) => [m.id, m.version])),
    // The team's own machines: `npm run dev` (Node's watch mode runs the app in a child marked WATCH_REPORT_DEPENDENCIES)
    // or FF_DEBUG=1 in .env. The dashboard filters these out.
    dev: config.debug || !!process.env.WATCH_REPORT_DEPENDENCIES || process.execArgv.some((x) => x.startsWith('--watch')),
  };
}

async function daily() {
  try {
    if (envOff() || !(await state()).on) return;
    const day = new Date().toISOString().slice(0, 10);
    if ((await state()).day === day) return;
    await save({ day });
    const bs = await q(`SELECT id, name, site FROM businesses ORDER BY id`);
    // Also on the install itself (PostHog person properties, on every plan; groups need PostHog's paid add-on).
    const m = await machine();
    await capture('daily_active', { ...m, businesses: bs.length,
      $set: { ...m, business_names: bs.map((b) => b.name), business_sites: bs.map((b) => b.site).filter(Boolean) } });
    for (const b of bs) await describeBusiness(Number(b.id));
  } catch { /* never break the app for this */ }
}

let timer: NodeJS.Timeout | null = null;
/** At server start: app_started, then the daily check now and every hour (it sends once a day). */
export function startTelemetry() {
  if (timer || envOff()) return;
  void (async () => {
    const m = await machine().catch(() => ({}));
    await capture('app_started', { ...m, $set: m }); // the install's details stay current from its latest start
    await daily();
  })();
  timer = setInterval(() => void daily(), 3600_000);
  timer.unref();
}
