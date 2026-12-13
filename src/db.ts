// The database. One Postgres holds everything: your business, Ready for you, connectors, and the runs
// that are both the heartbeat's queue and the Activity log.
//
// With DATABASE_URL set, that Postgres is used. Otherwise FlashForward runs its own, with data in
// data/postgres (the embedded-postgres package ships the server binaries for your OS). Either way,
// migrations in migrations/ are applied on connect, under an advisory lock, so two processes never
// migrate at the same time.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import pg from 'pg';
import EmbeddedPostgres from 'embedded-postgres';
import { runner } from 'node-pg-migrate';
import { config, ROOT } from './config.ts';
import { clearStaleLock, dbStartMessage, portFree, whoListens } from './startup.ts';

export let pool: pg.Pool;
let embedded: EmbeddedPostgres | null = null;

// Postgres returns bigint (int8) as a string by default; our ids and counts fit in a JS number.
pg.types.setTypeParser(20, (v) => Number(v));

async function reachable(url: string): Promise<boolean> {
  const c = new pg.Client({ connectionString: url, connectionTimeoutMillis: 1500 });
  try { await c.connect(); await c.end(); return true; } catch { return false; }
}

/** Start our own Postgres in data/postgres, unless one is already running there (e.g. the server, while you use the CLI). */
async function embeddedUrl(): Promise<string> {
  const dir = config.pgDir;
  mkdirSync(join(ROOT, 'data'), { recursive: true });
  const pwFile = join(ROOT, 'data', '.pg-password');
  if (!existsSync(pwFile)) writeFileSync(pwFile, randomBytes(18).toString('base64url'), { mode: 0o600 });
  const password = readFileSync(pwFile, 'utf8').trim();
  const url = `postgres://flashforward:${encodeURIComponent(password)}@127.0.0.1:${config.pgPort}/flashforward`;
  if (await reachable(url)) return url;

  // Start-up problems (app 1.13.0, src/startup.ts): the port taken by another app, a lock file a crash left, and
  // Postgres's own last lines kept, so a failed start says why (embedded-postgres rejects with no reason).
  if (!(await portFree(config.pgPort))) throw new Error(dbStartMessage('', { port: config.pgPort, dir, taken: whoListens(config.pgPort) }));
  try { const moved = clearStaleLock(dir); if (moved) console.log(`[db] ${moved}`); } catch (e: any) { console.error(`[db] lock file: ${e.message}`); }
  let log = '';
  const keep = (s: string) => { log = (log + s).slice(-4000); };
  const fresh = !existsSync(join(dir, 'PG_VERSION'));
  embedded = new EmbeddedPostgres({
    databaseDir: dir, port: config.pgPort, user: 'flashforward', password,
    authMethod: 'scram-sha-256', persistent: true,
    postgresFlags: ['-c', 'listen_addresses=127.0.0.1'],
    onLog: (m) => keep(String(m)),
    onError: (e) => { const s = String(e instanceof Error ? e.message : e).trim(); if (s) { keep(s + '\n'); console.error(`[postgres] ${s}`); } },
  });
  try {
    if (fresh) { console.log('[db] first run: creating the database in data/postgres'); await embedded.initialise(); }
    await embedded.start();
    if (fresh) await embedded.createDatabase('flashforward');
  } catch (e: any) {
    embedded = null;
    throw new Error(dbStartMessage(`${log}\n${e?.message ?? ''}`, { port: config.pgPort, dir }));
  }
  return url;
}

/**
 * Apply any new migrations. Waits if another process holds the migration lock.
 * Order is checked within the files, not against what already ran (checkOrder: false): modules are built on their own
 * branches, so a module's migration can arrive with an older timestamp than one another module already ran. Each
 * module touches only its own tables (*_<id>_* files), so running a late one is safe; the core's own stay in order.
 */
async function migrate(url: string) {
  const applied = await runner({
    databaseUrl: url, dir: join(ROOT, 'migrations'), direction: 'up',
    migrationsTable: 'pgmigrations', checkOrder: false, advisoryLockMode: 'wait',
    log: () => {},
  });
  for (const m of applied) console.log(`[db] migrated: ${m.name}`);
}

export async function connect(): Promise<pg.Pool> {
  const url = config.databaseUrl || (await embeddedUrl());
  await migrate(url);
  pool = new pg.Pool({ connectionString: url, max: 8 });
  pool.on('error', (e) => console.error(`[db] ${e.message}`));
  // The owner's browser, Chrome or Edge (app 1.16.0): read once here so plain code can ask for it without waiting.
  await import('./browser-app.ts').then((m) => m.loadBrowserApp()).catch(() => {});
  return pool;
}

/**
 * Close the pool, and stop our own Postgres if this process started it.
 * The server passes `stopPostgres: true`: it owns data/postgres, so it also stops a Postgres left running
 * by an earlier crash that it adopted on start. (With DATABASE_URL, your Postgres is never touched.)
 */
export async function close({ stopPostgres = false } = {}) {
  await pool?.end().catch(() => {});
  if (embedded) { await embedded.stop().catch(() => {}); embedded = null; return; }
  if (stopPostgres && !config.databaseUrl && existsSync(join(config.pgDir, 'postmaster.pid'))) {
    try {
      const { pg_ctl } = await import(`@embedded-postgres/${process.platform}-${process.arch}`);
      execFileSync(pg_ctl, ['stop', '-D', config.pgDir, '-m', 'fast', '-w'], { stdio: 'ignore', timeout: 20_000 });
    } catch (e: any) { console.error(`[db] couldn't stop Postgres: ${e.message}`); }
  }
}

export async function q<T extends pg.QueryResultRow = any>(text: string, params: unknown[] = []): Promise<T[]> {
  return (await pool.query<T>(text, params)).rows;
}

export async function tx<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const out = await fn(c);
    await c.query('COMMIT');
    return out;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

/** Migrations for the CLI: `ff migrate down` undoes the last one. */
export async function migrateDown(url?: string) {
  const u = url || config.databaseUrl || (await embeddedUrl());
  return runner({ databaseUrl: u, dir: join(ROOT, 'migrations'), direction: 'down', count: 1, migrationsTable: 'pgmigrations', checkOrder: false, advisoryLockMode: 'wait', log: () => {} });
}
