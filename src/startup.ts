// Start-up problems, in plain words with what to do (app 1.13.0, onboarding phase 7). Before this, a taken port left a
// second FlashForward running with no dashboard (the 'error' event fell to the last-resort handler), a database that
// didn't start said nothing (embedded-postgres rejects with no reason and its log was dropped), and an agent CLI that
// failed without writing to stderr gave "claude exited with code 1". The messages are plain functions (tested in
// test/startup.test.ts); the rest looks at this Mac (lsof, ps, a port, the lock file). Old Node and a missing
// `npm install` are caught before any of this loads, by scripts/preflight.mjs.
import { createServer } from 'node:net';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';

const one = (s: string, n = 240) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

// ---------------------------------------------------------------- the dashboard's port

/** Whether nothing listens on the port (on 127.0.0.1, where FlashForward listens). */
export function portFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const s = createServer().once('error', () => resolve(false)).once('listening', () => s.close(() => resolve(true)));
    s.listen(port, '127.0.0.1');
  });
}

/** The app listening on a port, from lsof ("node (pid 4242)"), or '' when it can't tell. */
export function whoListens(port: number): string {
  try {
    const out = execFileSync('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-Fpc'], { encoding: 'utf8', timeout: 3000 });
    const pid = out.match(/^p(\d+)/m)?.[1], cmd = out.match(/^c(.+)$/m)?.[1];
    return cmd ? `${cmd}${pid ? ` (pid ${pid})` : ''}` : '';
  } catch { return ''; }
}

/** The version of a FlashForward already answering on that port, or null when it's something else. */
export async function flashforwardAt(port: number): Promise<string | null> {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(1500) });
    const d: any = await r.json();
    return typeof d?.version === 'string' ? d.version : null;
  } catch { return null; }
}

/** The first free port after `from`, skipping the dev server's (FF_PORT + 1). */
export async function nextFreePort(from: number, skip: number[] = []): Promise<number | null> {
  for (let p = from + 1; p < from + 20; p++) if (!skip.includes(p) && await portFree(p)) return p;
  return null;
}

/** Why the dashboard couldn't start on its port, and what to do. */
export function portMessage(port: number, found: { flashforward?: string | null; app?: string; free?: number | null }) {
  if (found.flashforward) return `FlashForward ${found.flashforward} is already running on this Mac. Open http://localhost:${port} (nothing else to do). ` +
    'To restart it, stop the one that runs first: press Ctrl+C in its Terminal window, then npm start again.';
  const who = found.app ? `another app, ${found.app},` : 'another app';
  const other = found.free ? `FF_PORT=${found.free}` : 'FF_PORT=<another number>';
  return `Port ${port} is used by ${who} so FlashForward’s dashboard can’t start there. Either quit that app, or give FlashForward ` +
    `another port: add the line ${other} to the file .env in the FlashForward folder, then npm start again.`;
}

/** The whole check, before anything starts: null when the port is free. */
export async function portProblem(port: number): Promise<string | null> {
  if (await portFree(port)) return null;
  const flashforward = await flashforwardAt(port);
  return portMessage(port, flashforward ? { flashforward } : { app: whoListens(port), free: await nextFreePort(port, [port + 1]) });
}

// ---------------------------------------------------------------- the database

/**
 * A lock file left by a crash whose process number the Mac has since given to another program: Postgres sees that
 * number alive and refuses to start ("lock file postmaster.pid already exists"). Common after a restart. Only then,
 * when the process isn't a Postgres at all, the lock is moved aside (renamed, not deleted); nothing else is touched.
 */
export function clearStaleLock(dir: string): string | null {
  const file = join(dir, 'postmaster.pid');
  if (!existsSync(file)) return null;
  const pid = Number(readFileSync(file, 'utf8').split('\n')[0]);
  if (!Number.isInteger(pid) || pid <= 0) return null;
  try { process.kill(pid, 0); } catch (e: any) { if (e?.code === 'ESRCH') return null; } // gone: Postgres clears it itself
  let cmd = '';
  try { cmd = execFileSync('ps', ['-p', String(pid), '-o', 'comm='], { encoding: 'utf8', timeout: 3000 }).trim(); } catch { return null; }
  if (!cmd || /postgres|postmaster/i.test(cmd)) return null;
  const aside = `${file}.stale-${Date.now()}`;
  renameSync(file, aside);
  return `moved aside a lock file left by a crash (its process number now belongs to ${one(cmd, 60)})`;
}

/** Why FlashForward's own database didn't start, from Postgres's own last lines, and what to do. Never empty. */
export function dbStartMessage(log: string, o: { port: number; dir: string; taken?: string }) {
  const where = 'data/postgres';
  const said = one(log.split('\n').map((l) => l.trim()).filter(Boolean).slice(-3).join(' · '));
  const details = said ? ` (Postgres said: “${said}”)` : '';
  if (o.taken !== undefined || /could not bind|address already in use|another postmaster (is )?already running on port/i.test(log))
    return `FlashForward’s database can’t start: port ${o.port} is used by ${o.taken ? `another app, ${o.taken}` : 'another app'}. ` +
      `Quit that app, or add the line FF_PG_PORT=${o.port + 1} to the file .env in the FlashForward folder, then npm start again.${details}`;
  if (/lock file .*postmaster\.pid.* already exists|is another postmaster/i.test(log))
    return `FlashForward’s database is already running, from another FlashForward on this Mac or one that didn’t stop. ` +
      `Stop the other one (Ctrl+C in its Terminal), or restart the Mac, then npm start again.${details}`;
  if (/database files are incompatible|initialized by PostgreSQL version|was initialized with/i.test(log))
    return `FlashForward’s database in ${where} was made by a different Postgres version, so it won’t open. Nothing was changed. ` +
      `Run npm install (it brings the matching version), then npm start again. If it still fails, copy this message to support; don’t delete ${where}: it holds all your data.${details}`;
  if (/no space left on device|could not (write|extend)/i.test(log))
    return `FlashForward’s database can’t start: the Mac’s disk is full. Free some space, then npm start again.${details}`;
  if (/permission denied|operation not permitted/i.test(log))
    return `FlashForward’s database can’t start: macOS refused it access to ${where}. Check the FlashForward folder is yours ` +
      `(not in a synced or protected folder), then npm start again.${details}`;
  if (/shared memory|could not create semaphores/i.test(log))
    return `FlashForward’s database can’t start: the Mac is out of shared memory, usually after many restarts of it. Restart the Mac, then npm start again.${details}`;
  if (/cannot find module|enoent.*(postgres|pg_ctl|initdb)|@embedded-postgres/i.test(log))
    return `FlashForward’s database program is missing. Run npm install in the FlashForward folder, then npm start again.${details}`;
  return `FlashForward’s database didn’t start, for a reason it doesn’t recognise. Restart the Mac and npm start again; ` +
    `if it still fails, run npm run ff -- doctor --report and send that to support. Don’t delete ${where}: it holds all your data.` +
    (details || ' (Postgres said nothing.)');
}

// ---------------------------------------------------------------- the agent CLI

/**
 * Why Claude Code ended with an error, when it did. Its reason is often not on stderr but in its own output: the
 * result line ("Invalid API key · Please run /login", "Credit balance is too low") or its last words. The raw words
 * stay in the message (usage limits are recognised from them: agentLimit in src/agents.ts). Never empty.
 */
export function agentExitMessage(o: { code: number | null; stderr?: string; result?: string; text?: string }) {
  const lastErr = String(o.stderr ?? '').trim().split('\n').filter(Boolean).pop() ?? '';
  const raw = one(lastErr || o.result || String(o.text ?? '').trim().split('\n').filter(Boolean).pop() || '', 300);
  const said = raw ? ` (It said: “${raw}”)` : '';
  if (/not logged in|please run \/login|invalid api key|authentication_error|authentication_failed|oauth token (has )?expired|\b401\b/i.test(raw))
    return `Claude Code isn’t signed in on this Mac. Open Terminal, run claude, type /login and sign in, then try again.${said}`;
  if (/credit balance is too low|billing_error|insufficient credit/i.test(raw))
    return `Your Claude account has no credit left for Claude Code. Add credit or change the plan at claude.ai, then try again.${said}`;
  if (/usage limit|hit your ([\w-]+ )?limit|limit reached/i.test(raw))
    return `Claude Code has reached its usage limit for now. Flash tries again after it resets.${said}`;
  if (/overloaded|\b529\b|rate.?limit|too many requests|\b429\b/i.test(raw))
    return `Claude is busy right now. Flash tries again in a few minutes.${said}`;
  if (/enotfound|econnrefused|econnreset|etimedout|network|getaddrinfo|fetch failed|unable to connect/i.test(raw))
    return `Claude Code couldn’t reach Claude: check the internet connection, then try again.${said}`;
  if (/max.?turns/i.test(raw))
    return `Flash took more steps than a run allows and stopped. Try again; if it keeps happening, ask Flash about this error.${said}`;
  if (raw) return `Claude Code stopped with an error.${said}`;
  return `Claude Code stopped without saying why (exit code ${o.code ?? 'none'}). Open Terminal and run: claude -p "hi". ` +
    'If that shows an error, it’s the cause (often /login). If it answers, press Try again.';
}
