// Test helpers: a throwaway Postgres for each test file, and fake tools for the loop.
//
// Every test file gets its own Postgres in a temp folder on a free port (never data/postgres), with every migration
// applied, and deletes it at the end. DATABASE_URL is set before FlashForward's code is imported, so nothing in the
// app can reach the real database.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import EmbeddedPostgres from 'embedded-postgres';
import type { Step, Tool } from '../src/tools/types.ts';

export function freePort(): Promise<number> {
  return new Promise((ok, fail) => {
    const s = createServer();
    s.unref();
    s.on('error', fail);
    s.listen(0, '127.0.0.1', () => { const { port } = s.address() as any; s.close(() => ok(port)); });
  });
}

let pg: EmbeddedPostgres | null = null;
let dir = '';

/** Start a fresh Postgres and connect FlashForward to it. Returns the app's modules, imported after the switch. */
export async function startDb() {
  dir = mkdtempSync(join(tmpdir(), 'ff-test-'));
  const port = await freePort();
  pg = new EmbeddedPostgres({ databaseDir: join(dir, 'pg'), port, user: 'ff', password: 'ff', persistent: false, onLog: () => {}, onError: () => {} });
  await pg.initialise();
  await pg.start();
  await pg.createDatabase('fftest');
  process.env.DATABASE_URL = `postgres://ff:ff@127.0.0.1:${port}/fftest`;
  // Guard: if app code was imported before this (a top-level import in a test file), config.ts already read an empty
  // DATABASE_URL and the tests would run on the real database in data/postgres. Refuse instead.
  const { config } = await import('../src/config.ts');
  if (config.databaseUrl !== process.env.DATABASE_URL) {
    await pg.stop().catch(() => {});
    throw new Error('Test setup refused: app code was imported before startDb(), so it would use the real database. Import app modules inside before(), after startDb().');
  }
  const db = await import('../src/db.ts');
  const realLog = console.log;
  console.log = () => {}; // migrations and the loop are chatty
  try { await db.connect(); } finally { console.log = realLog; }
  const heartbeat = await import('../src/heartbeat.ts');
  return { db, heartbeat };
}

export async function stopDb() {
  const db = await import('../src/db.ts');
  await db.close();
  await pg?.stop().catch(() => {});
  pg = null;
  if (dir) rmSync(dir, { recursive: true, force: true });
}

/** Empty every table the loop touches, between tests. */
export async function reset() {
  const { config } = await import('../src/config.ts');
  if (!config.databaseUrl || config.databaseUrl !== process.env.DATABASE_URL || !config.databaseUrl.includes('/fftest')) throw new Error('reset() refused: not connected to a throwaway test database.');
  const { q } = await import('../src/db.ts');
  await q('TRUNCATE runs, businesses, settings RESTART IDENTITY CASCADE');
}

/** This computer's time zone: test businesses use it unless a test sets one, so "noon" means noon for them too. */
export const LOCAL_TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;

export async function addBusiness(name: string, settings: Record<string, unknown> = {}): Promise<number> {
  const { q } = await import('../src/db.ts');
  const [b] = await q('INSERT INTO businesses (name, settings) VALUES ($1, $2) RETURNING id', [name, JSON.stringify({ tz: LOCAL_TZ, ...settings })]);
  return Number(b.id);
}

/**
 * Put a run in the queue directly. `runAt` in minutes from now (negative = in the past). `booked`: it was queued an
 * hour ago for a set time (like a scheduled post), so created well before its run_at.
 */
export async function addRun(o: { tool?: string; step: string; business?: number | null; runAt?: number; maxAttempts?: number; input?: Record<string, unknown>; booked?: boolean }) {
  const { q } = await import('../src/db.ts');
  const [r] = await q(`INSERT INTO runs (tool, step, business_id, run_at, max_attempts, input, dedupe_key, created_at)
                       VALUES ($1, $2, $3, now() + make_interval(secs => $4), $5, $6, $7, now() - make_interval(mins => $8)) RETURNING id`,
  [o.tool ?? 'fake', o.step, o.business ?? null, (o.runAt ?? -1) * 60, o.maxAttempts ?? 2, JSON.stringify(o.input ?? {}), `test:${Math.random()}`, o.booked ? 60 : 0]);
  return Number(r.id);
}

/** A job that ran (done) for a business, `minsAgo` minutes ago: history for turns and the daily limit. */
export async function addDone(step: string, business: number, minsAgo = 1) {
  const { q } = await import('../src/db.ts');
  const id = await addRun({ step, business });
  await q(`UPDATE runs SET status = 'done', attempts = 1, started_at = now() - make_interval(mins => $2), ended_at = now() WHERE id = $1`, [id, minsAgo]);
  return id;
}

export async function setEngine(e: Record<string, number>) {
  const { q } = await import('../src/db.ts');
  await q(`INSERT INTO settings (key, value) VALUES ('engine', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [JSON.stringify(e)]);
}

export async function getRun(id: number) {
  const { q } = await import('../src/db.ts');
  const [r] = await q('SELECT * FROM runs WHERE id = $1', [id]);
  return r;
}

/** What each fake step did, in order: "<step>:<business>". */
export const ran: string[] = [];

const step = (s: Partial<Step> & { label?: string }, body?: Step['run']): Step => ({
  label: s.label ?? 'Fake step',
  ...s,
  run: async (ctx) => {
    ran.push(`${s.label}:${ctx.business ?? '-'}`);
    if (body) return body(ctx);
    return { summary: `${s.label} done` };
  },
});

/** A tool with one step of each kind the loop treats differently. `plan` can be set per test. */
export const fake: Tool & { planned: any[] } = {
  id: 'fake', name: 'Fake', version: '1.0.0',
  planned: [],
  steps: {
    quick: step({ label: 'quick', lane: 'quick' }),
    later: step({ label: 'later', lane: 'quick', anytime: true }),
    think: step({ label: 'think', thinks: true }),
    fail: step({ label: 'fail', lane: 'quick' }, async () => { throw new Error('it broke'); }),
    slow: step({ label: 'slow', lane: 'long', timeoutMs: 60_000 }, (ctx) => new Promise((ok, no) => {
      const t = setTimeout(() => ok({ summary: 'slow done' }), 30_000);
      ctx.signal.addEventListener('abort', () => { clearTimeout(t); no(new Error('aborted')); });
    })),
    hang: step({ label: 'hang', timeoutMs: 100 }, (ctx) => new Promise((_, no) => {
      ctx.signal.addEventListener('abort', () => no(new Error('aborted')));
    })),
  },
  async plan({ businesses }: { businesses: any[] }) {
    return fake.planned.flatMap((p) => businesses.map((b: any) => ({ ...p, business: b.id, key: `${p.key}:${b.id}` })));
  },
} as any;

export const until = async (cond: () => Promise<boolean> | boolean, ms = 5000) => {
  const t0 = Date.now();
  while (!(await cond())) {
    if (Date.now() - t0 > ms) throw new Error('timed out waiting');
    await new Promise((r) => setTimeout(r, 25));
  }
};
