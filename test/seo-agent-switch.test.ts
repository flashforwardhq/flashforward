// Switching the agent CLI (SEO 1.20.1, owner's call 2026-12-17): setup done with Antigravity stays done when the owner
// switches to Claude Code and back; the app's own Chrome check counts; a task that does come back says why.
// Checked on a throwaway database (never data/postgres). Run: npm test
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startDb, stopDb, reset, addBusiness } from './helpers.ts';

let store: typeof import('../src/store.ts');
let db: typeof import('../src/db.ts');
let S: typeof import('../modules/seo/lib/store.ts');
let setup: typeof import('../modules/seo/lib/setup.ts');
let bid = 0;

before(async () => {
  await startDb();
  store = await import('../src/store.ts');
  db = await import('../src/db.ts');
  S = await import('../modules/seo/lib/store.ts');
  setup = await import('../modules/seo/lib/setup.ts');
});
after(stopDb);

const useAgent = (id: string, browser: 'connected' | 'pending') => db.q(
  `INSERT INTO settings (key, value) VALUES ('agent_setup', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
  [JSON.stringify({ id, browser, version: '1', revision: `r-${id}-${browser}` })]);
const task = async (group: string) => (await db.q('SELECT status, payload FROM tasks WHERE business_id = $1 AND id = $2', [bid, `t-seo-${bid}-${group}`]))[0];
const pillar = { name: 'Pillar', customerId: '222-905-2439' };

beforeEach(async () => {
  await reset();
  await db.q(`DELETE FROM settings WHERE key IN ('agent_setup', 'seo_computer')`);
  bid = await addBusiness('Pillar', { quiet: { on: false, from: '22:00', to: '07:00' } });
  await store.addFacts(bid, [{ section: 'about', text: 'Pillar makes accounting software for small shops in India. '.repeat(8) } as any]);
  await S.patchSite(bid, { url: 'https://pillar.example', gsc_via: 'chrome', gsc_property: 'sc-domain:pillar.example' } as any);
  // Set up with Antigravity: its Chrome, debug Chrome, and Keyword Planner in FlashForward's own profile.
  await useAgent('agy', 'connected');
  await S.setChromeCheck(bid, { ok: true, note: 'Works in Chrome with Antigravity', agent: 'agy' });
  await S.setCheck(bid, 'debug_chrome', { ok: true, note: 'Google opens' });
  await S.setCheck(bid, 'planner', { ok: true, note: 'Connected to Pillar', profile: 'dedicated', remembered: { dedicated: pillar } });
  await setup.syncSetup(bid);
});

test('switching to another agent: the tasks come back saying why, and the app’s Chrome check counts', async () => {
  assert.equal((await task('computer')).status, 'done');
  assert.equal((await task('google')).status, 'done');

  await useAgent('claude', 'pending'); // chosen in Settings, Chrome not checked for it yet
  await setup.syncSetup(bid);
  const computer = await task('computer');
  assert.equal(computer.status, 'open');
  assert.match(computer.payload.back_why, /You switched the agent to Claude Code\. .*Chrome needs checking there once/);
  const google = await task('google');
  assert.equal(google.status, 'open');
  assert.match(google.payload.back_why, /Keyword Planner needs checking there once/);

  await useAgent('claude', 'connected'); // the app's Chrome check passed for Claude Code: no second check in SEO
  await setup.syncSetup(bid);
  assert.equal((await task('computer')).status, 'done');
  assert.equal((await task('google')).status, 'open', 'Keyword Planner is another browser: it still needs connecting');
});

test('switching back to an agent that was set up finds everything done again', async () => {
  await useAgent('claude', 'connected');
  await setup.syncSetup(bid);
  // Keyword Planner checked in Claude Code's Chrome, still waiting for the account: the profile's raw check moves on,
  // and the good one from FlashForward's own profile is kept (what savePlanner writes).
  const before = (await S.getSite(bid)).checks.planner;
  await S.setCheck(bid, 'planner', { ok: false, phase: 'choose_account', profile: 'claude', remembered: before.remembered, profiles: S.plannerByProfile(before) });
  await S.setChromeCheck(bid, { ok: true, note: 'Works in Chrome with Claude Code', agent: 'claude' });

  await useAgent('agy', 'connected');
  const site = await S.getSite(bid);
  assert.equal(site.checks.claude_chrome.agent, 'agy');
  assert.equal(site.checks.planner.ok, true);
  assert.equal(site.checks.planner.profile, 'dedicated');
  await setup.syncSetup(bid);
  assert.equal((await task('computer')).status, 'done');
  assert.equal((await task('google')).status, 'done');

  await useAgent('claude', 'connected');
  assert.equal((await S.getSite(bid)).checks.claude_chrome.note, 'Works in Chrome with Claude Code', 'each agent keeps its own');
});

test('a failed check for this agent still counts, even when the app’s check passed', async () => {
  await useAgent('claude', 'connected');
  await S.setChromeCheck(bid, { ok: false, note: 'Claude in Chrome couldn’t open google.com', agent: 'claude' });
  await setup.syncSetup(bid);
  const computer = await task('computer');
  assert.equal(computer.status, 'open');
  assert.equal(computer.payload.back_why, '', 'not the switch: something really failed');
});
