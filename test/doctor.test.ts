// Onboarding phase 2, the safety net (app 1.9.0): when an error nobody recognises reaches the owner, they're never
// stuck. Every check of this Mac at once, a support report with no secrets in it, errors kept for the next release, and
// Flash's chat about an error (with an answer from the checks alone when the agent itself can't answer).
// On a throwaway database (never data/postgres).
// Run: npm test
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { homedir } from 'node:os';
import { startDb, stopDb, reset, addBusiness } from './helpers.ts';

let doctor: typeof import('../src/doctor.ts');
let flash: typeof import('../src/flash.ts');
let setup: typeof import('../src/agent-setup.ts');
let db: typeof import('../src/db.ts');
let bid = 0;

before(async () => {
  await startDb();
  doctor = await import('../src/doctor.ts');
  flash = await import('../src/flash.ts');
  setup = await import('../src/agent-setup.ts');
  db = await import('../src/db.ts');
});
after(stopDb);
beforeEach(async () => { await reset(); bid = await addBusiness('Pillar'); });

test('the support report never carries a key, token, password, email or the home folder', () => {
  const dirty = [
    'Gemini said 400 for key AIzaSyA1234567890abcdefghijklmnopqrstu',
    'Authorization: Bearer ya29.a0AfH6SMBxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
    'sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123 and sk-or-v1-abcdefabcdefabcdef1234 and ghp_abcdefghijklmnopqrstuvwxyz0123',
    'password=hunter22secret token: abcdef123456 api_key=zzzzzzzzzz',
    'postgres://ff:s3cretpass@127.0.0.1:5432/db',
    'Signed in as owner@example.com',
    `${homedir()}/Library/Application Support/Google/Chrome`,
    'cookie value 0123456789abcdef0123456789abcdef0123456789abcdef',
  ].join('\n');
  const clean = doctor.redact(dirty);
  for (const secret of ['AIzaSyA1234567890', 'ya29.a0AfH6', 'sk-ant-api03', 'sk-or-v1', 'ghp_abc', 'hunter22', 'abcdef123456', 'zzzzzzzzzz', 's3cretpass', 'owner@example.com', homedir(), '0123456789abcdef0123'])
    assert.ok(!clean.includes(secret), `left in: ${secret}`);
  assert.match(clean, /~\/Library\/Application Support\/Google\/Chrome/, 'the path stays readable, without the home folder');
  assert.equal(doctor.redact('Claude in Chrome isn’t signed in. Press Check Chrome again.'), 'Claude in Chrome isn’t signed in. Press Check Chrome again.', 'plain words are left alone');
});

test('an error is kept once (the same one again counts up), with whether the owner asked Flash about it', async () => {
  const a = await doctor.noteProblem({ bid, place: 'Chrome check', message: 'Something odd: E_WEIRD 42', code: 'unknown' });
  const b = await doctor.noteProblem({ bid, place: 'Chrome check', message: 'Something odd: E_WEIRD 42', asked: true });
  assert.equal(a, b);
  const [p] = await db.q('SELECT times, asked, code FROM problems WHERE id = $1', [a]);
  assert.deepEqual({ times: p.times, asked: p.asked, code: p.code }, { times: 2, asked: true, code: 'unknown' });
  assert.equal(await doctor.noteProblem({ bid, place: 'x', message: '   ' }), 0, 'nothing to keep');
  // A failed Chrome check is kept with what the explainer made of it.
  const msg = await setup.chromeFailed({ chrome: { errors: ['Browser extension is not connected.'] } }, 'claude');
  const [kept] = await db.q(`SELECT code, message FROM problems WHERE place = 'Chrome check' AND business_id IS NULL`);
  assert.equal(kept.message, msg);
  assert.ok(kept.code);
});

test('every check at once, recent failures included (secrets removed), and the report has it all', async () => {
  await db.q(`INSERT INTO runs (business_id, tool, step, status, why, error, ended_at) VALUES ($1, 'seo', 'gsc_chrome', 'failed', 'x', 'Google said no for owner@example.com with key AIzaSyA1234567890abcdefghijklmnopqrstu', now())`, [bid]);
  await doctor.noteProblem({ bid, place: 'SEO & AEO · Chrome', message: 'Something odd: E_WEIRD 42', code: 'unknown' });
  const checks = await doctor.runDoctor(bid);
  const ids = checks.map((c) => c.id);
  for (const id of ['app', 'node', 'db', 'agent', 'chrome', 'downloads', 'failures']) assert.ok(ids.includes(id), `missing check: ${id}`);
  assert.equal(checks.find((c) => c.id === 'db')?.status, 'ok');
  assert.ok(checks.every((c) => c.status === 'ok' || c.status === 'info' || c.fix), 'whatever isn’t OK says what to do');
  const fails = checks.find((c) => c.id === 'failures')!;
  assert.equal(fails.status, 'warn');
  assert.match(fails.note, /seo\.gsc_chrome: Google said no for \[email removed\] with key \[key removed\]/);
  const report = await doctor.supportReport(bid);
  assert.match(report, /## Checks[\s\S]*## Failed jobs[\s\S]*seo\.gsc_chrome[\s\S]*## Errors[\s\S]*E_WEIRD 42[\s\S]*## The server’s last warnings/);
  for (const secret of ['AIzaSyA', 'owner@example.com', homedir()]) assert.ok(!report.includes(secret), `left in the report: ${secret}`);
});

test('Flash’s chat about an error gets the error and the checks; with no agent, the checks still answer', () => {
  const p = { place: 'Chrome check', message: 'Something odd: E_WEIRD 42', checks: [
    { label: 'Google Chrome', status: 'ok', note: 'installed' },
    { label: 'Claude Code linked to Chrome', status: 'fail', note: 'not yet', fix: 'Open Terminal, run claude --chrome once.' },
  ] };
  const prompt = flash.chatPrompt({ name: 'Pillar', site: '', facts: '', waiting: '', page: 'Home', taskHelp: '', problem: p }, [{ from: 'you', text: 'What went wrong, and how do I fix it?' }]);
  assert.match(prompt, /asked about an error they got \(Chrome check\):\n“Something odd: E_WEIRD 42”/);
  assert.match(prompt, /Claude Code linked to Chrome: NOT OK: not yet \(fix: Open Terminal, run claude --chrome once\.\)/);
  assert.match(prompt, /Copy a report for support/);
  assert.match(prompt, /Never say you fixed or changed anything/);
  assert.doesNotMatch(flash.chatPrompt({ name: 'Pillar', site: '', facts: '', waiting: '', page: 'Home', taskHelp: '' }, [{ from: 'you', text: 'hi' }]), /asked about an error/);
  const fallback = flash.problemFallback(p, 'Claude AI usage limit reached');
  assert.match(fallback, /couldn’t think about it just now \(Claude AI usage limit reached\)/);
  assert.match(fallback, /1\. \*\*Claude Code linked to Chrome\*\*: not yet\. Open Terminal, run claude --chrome once\./);
  assert.doesNotMatch(fallback, /Google Chrome/, 'only what isn’t OK');
});
