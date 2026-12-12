// Start-up problems (app 1.13.0, onboarding phase 7): old Node, no `npm install`, a taken port, a database that
// doesn't start, and an agent CLI that fails without a word ("claude exited with code 1"). Each now says why and what
// to do. No real database: the one test that starts the server gives it a taken port and a database address that
// can't connect, so it stops before touching any data. Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { agentExitMessage, clearStaleLock, dbStartMessage, portFree, portMessage, portProblem } from '../src/startup.ts';
import { agentLimit } from '../src/agents.ts';
// @ts-ignore: plain JavaScript on purpose (it runs on any Node)
import { NODE_MIN, olderThan, problems } from '../scripts/preflight.mjs';

const ROOT = join(import.meta.dirname, '..');

test('preflight: old Node and a missing npm install, in plain words', () => {
  assert.equal(JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).engines.node, `>=${NODE_MIN.replace(/\.0$/, '')}`);
  assert.equal(olderThan('v20.11.1'), true);
  assert.equal(olderThan('v22.17.9'), true);
  assert.equal(olderThan('v22.18.0'), false);
  assert.equal(olderThan('v24.1.0'), false);
  assert.match(problems('v20.11.1')[0], /needs Node\.js 22\.18\.0 or newer.*v20\.11\.1.*nodejs\.org/);
  const empty = mkdtempSync(join(tmpdir(), 'ff-pre-'));
  try { assert.match(problems('v24.0.0', empty)[0], /run npm install/); } finally { rmSync(empty, { recursive: true, force: true }); }
  assert.deepEqual(problems(process.version, ROOT), []);
});

test('a taken port: says whether it is FlashForward already running or another app, and how to change it', async () => {
  assert.match(portMessage(4390, { flashforward: '1.13.0' }), /already running.*Open http:\/\/localhost:4390/);
  const other = portMessage(4390, { app: 'Python (pid 77)', free: 4392 });
  assert.match(other, /used by another app, Python \(pid 77\),.*FF_PORT=4392.*\.env/);
  const s = createServer((_, res) => res.end('not FlashForward')).listen(0, '127.0.0.1');
  await new Promise((r) => s.once('listening', r));
  const port = (s.address() as any).port;
  try {
    assert.equal(await portFree(port), false);
    assert.match(String(await portProblem(port)), new RegExp(`Port ${port} is used by another app`));
  } finally { s.close(); }
});

test('the server stops with the reason on a taken port, instead of running on with no dashboard', async () => {
  const s = createServer().listen(0, '127.0.0.1');
  await new Promise((r) => s.once('listening', r));
  const port = (s.address() as any).port;
  try {
    const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', join(ROOT, 'src', 'server.ts')], {
      env: { ...process.env, FF_PORT: String(port), DATABASE_URL: 'postgres://nobody@127.0.0.1:1/none' }, stdio: ['ignore', 'pipe', 'pipe'] });
    let said = '';
    child.stderr.on('data', (d) => { said += d; });
    const code = await new Promise((r) => { const t = setTimeout(() => { child.kill(); r('still running'); }, 20_000); child.on('exit', (c) => { clearTimeout(t); r(c); }); });
    assert.equal(code, 1);
    assert.match(said, new RegExp(`Port ${port} is used by another app`));
  } finally { s.close(); }
});

test('the database: Postgres’s own words become what to do, and data/postgres is never offered for deletion', () => {
  const o = { port: 54330, dir: '/x/data/postgres' };
  assert.match(dbStartMessage('', { ...o, taken: 'postgres (pid 12)' }), /port 54330 is used by another app, postgres \(pid 12\).*FF_PG_PORT=54331/);
  assert.match(dbStartMessage('FATAL:  could not bind IPv4 address "127.0.0.1": Address already in use', o), /port 54330 is used/);
  assert.match(dbStartMessage('FATAL:  lock file "postmaster.pid" already exists\nHINT:  Is another postmaster (PID 9) running', o), /already running/);
  assert.match(dbStartMessage('FATAL:  database files are incompatible with server', o), /different Postgres version.*Nothing was changed/);
  assert.match(dbStartMessage('could not write to file: No space left on device', o), /disk is full/);
  const unknown = dbStartMessage('', o);
  assert.match(unknown, /doesn’t recognise.*Postgres said nothing/);
  for (const m of [unknown, dbStartMessage('database files are incompatible', o)]) assert.match(m, /Don’t delete data\/postgres|don’t delete data\/postgres/);
});

test('a lock file left by a crash is moved aside only when its process is not a Postgres', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ff-pg-'));
  try {
    mkdirSync(dir, { recursive: true });
    // A process number nobody has: Postgres clears that itself, so nothing is touched.
    writeFileSync(join(dir, 'postmaster.pid'), '999999\n/x\n');
    assert.equal(clearStaleLock(dir), null);
    assert.ok(existsSync(join(dir, 'postmaster.pid')));
    // A number the Mac gave to another program (this test's own node): moved aside, renamed, not deleted.
    writeFileSync(join(dir, 'postmaster.pid'), `${process.pid}\n/x\n`);
    assert.match(String(clearStaleLock(dir)), /moved aside a lock file left by a crash/);
    assert.equal(existsSync(join(dir, 'postmaster.pid')), false);
    assert.equal(readdirSync(dir).filter((f) => f.startsWith('postmaster.pid.stale-')).length, 1);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('Claude Code failing without a word: its own reason, or what to try, never "exited with code 1"', () => {
  const blank = agentExitMessage({ code: 1, stderr: '', result: '', text: '' });
  assert.match(blank, /stopped without saying why \(exit code 1\).*claude -p "hi"/);
  assert.doesNotMatch(blank, /exited with code/);
  assert.match(agentExitMessage({ code: 1, result: 'Invalid API key · Please run /login' }), /isn’t signed in.*\/login.*It said: “Invalid API key/);
  assert.match(agentExitMessage({ code: 1, result: 'Credit balance is too low' }), /no credit left/);
  assert.match(agentExitMessage({ code: 1, stderr: 'Error: getaddrinfo ENOTFOUND api.anthropic.com' }), /internet connection/);
  assert.match(agentExitMessage({ code: 1, result: 'API Error: 529 Overloaded' }), /busy right now/);
  assert.match(agentExitMessage({ code: 1, result: 'Something new' }), /stopped with an error.*Something new/);
  // A usage limit is still recognised from the message, so the job waits for the reset instead of failing.
  const limit = agentExitMessage({ code: 1, result: 'Claude AI usage limit reached|1796990400' });
  assert.ok(agentLimit(limit), limit);
  assert.equal(agentLimit(limit)!.until.getTime(), 1796990400 * 1000);
});
