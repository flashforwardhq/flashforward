// Build the dashboard: `next build` of frontend/ into frontend/out, which the server serves on :4390.
// `npm run build` always builds; `npm start` passes --if-changed and skips it when nothing the dashboard is made of
// changed since the last build (frontend/, the modules' pages).
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../src/config.ts';

const OUT = join(ROOT, 'frontend', 'out', 'index.html');
const SKIP = new Set(['node_modules', '.next', 'out']);
// In modules/, only the dashboard's pages count: not their skills or post styles.
const MOD_SKIP = new Set([...SKIP, 'skills', 'styles']);

/** The newest change among the dashboard's sources. */
function newest(dir: string, only?: RegExp, skip = SKIP): number {
  let t = 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (skip.has(e.name)) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) t = Math.max(t, newest(p, only, skip));
    else if (!only || only.test(e.name)) t = Math.max(t, statSync(p).mtimeMs);
  }
  return t;
}

if (process.argv.includes('--if-changed') && existsSync(OUT)) {
  const built = statSync(OUT).mtimeMs;
  const src = Math.max(newest(join(ROOT, 'frontend')), newest(join(ROOT, 'modules'), /^(page.*\.(ts|css)|.*\.tsx)$/, MOD_SKIP), statSync(join(ROOT, 'package-lock.json')).mtimeMs);
  if (src < built) { console.log('[build] dashboard is up to date'); process.exit(0); }
}
const t0 = Date.now();
// NODE_ENV must be "production" for `next build`, whatever the shell has set.
const r = spawnSync('npx', ['next', 'build', 'frontend'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1' } });
if (r.status !== 0) { process.stdout.write(r.stdout); process.exit(r.status ?? 1); }
console.log(`[build] dashboard built in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
