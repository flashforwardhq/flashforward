// Settings that come from the environment. Everything else lives in the database (`settings` table).
// An optional .env file next to package.json is read first; see .env.example.
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

const envFile = join(ROOT, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);
const env = process.env;

export const config = {
  root: ROOT,
  /** The dashboard and API. Only ever bound to 127.0.0.1. */
  port: Number(env.FF_PORT || 4390),
  /** Use your own Postgres. Empty means FlashForward runs its own in data/postgres. */
  databaseUrl: env.DATABASE_URL || '',
  pgDir: join(ROOT, 'data', 'postgres'),
  pgPort: Number(env.FF_PG_PORT || 54329),
  /** Default for installations that predate agent setup. */
  brain: env.FF_BRAIN || 'claude',
  model: env.FF_MODEL || 'claude-opus-5-5',
  /** Claude Code's effort level for every run (low | medium | high | xhigh | max) until the owner picks one in
   *  Settings → Agent and Chrome. Medium by default (the owner's choice, 2026-12-16). */
  effort: env.FF_EFFORT || 'medium',
  /** How often the heartbeat plans new work. Due runs are picked up every tick. */
  heartbeatMinutes: Number(env.FF_HEARTBEAT_MINUTES || 15),
  tickSeconds: Number(env.FF_TICK_SECONDS || 30),
  /** For the team only (FF_DEBUG=1 in .env): shows things that must never reach an open-source install, like the
   *  example previews of coming styles, which link to other companies' videos. Off unless set. */
  debug: ['1', 'true', 'yes'].includes(String(env.FF_DEBUG ?? '').toLowerCase()),
};
