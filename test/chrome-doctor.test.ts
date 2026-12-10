// Onboarding phase 1 (app 1.8.0): a Chrome check that fails says why and what to do, never "check the setup", and
// Chrome put off at the start ("Set up later") is only "not yet": a check that passes marks it connected. A customer on
// a Mac without Chrome got empty errors at every step, then stayed stuck behind "skipped" after fixing everything.
// A fake `claude` stands in for Claude Code (never the real one, never the owner's Chrome), on a throwaway database.
// Run: npm test
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, chmodSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startDb, stopDb, reset, freePort } from './helpers.ts';

let explainChrome: typeof import('../src/chrome-doctor.ts').explainChrome;
let chromeMessage: typeof import('../src/chrome-doctor.ts').chromeMessage;
let setup: typeof import('../src/agent-setup.ts');
let db: typeof import('../src/db.ts');
let agents: typeof import('../src/agents.ts');
let page: Server;
const bin = mkdtempSync(join(tmpdir(), 'ff-fake-claude-'));

// What Claude Code prints with --output-format stream-json: the start line (with the Claude in Chrome connection),
// then the run. FAKE_CHROME=ok opens the test page and reads its code; broken has the Chrome tool fail like a missing
// extension, and Claude still finishes "successfully", as Claude Code does.
const FAKE = `#!/usr/bin/env node
const args = process.argv.slice(2);
if (args[0] === '--version') { console.log('2.1.341 (Claude Code)'); process.exit(0); }
const prompt = args[args.indexOf('-p') + 1] || '';
const out = (o) => console.log(JSON.stringify(o));
const mode = process.env.FAKE_CHROME || 'ok';
out({ type: 'system', subtype: 'init', mcp_servers: [{ name: 'claude-in-chrome', status: mode === 'gone' ? 'failed' : 'connected' }] });
(async () => {
  let text = 'Done.';
  if (mode === 'ok') {
    const url = prompt.match(/http:\\/\\/127\\.0\\.0\\.1:\\d+\\/chrome-check\\/[\\w-]+/)[0];
    text = await (await fetch(url)).text();
  } else {
    out({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 't1', name: 'mcp__claude-in-chrome__tabs_context_mcp', input: {} }] } });
    out({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't1', is_error: true, content: [{ type: 'text', text: 'Browser extension is not connected. Please ensure the Claude browser extension is installed and running.' }] }] } });
    text = 'I could not connect to the browser.';
  }
  out({ type: 'assistant', message: { content: [{ type: 'text', text }] } });
  out({ type: 'result', subtype: 'success', usage: {}, num_turns: 2, total_cost_usd: 0 });
})();
`;

before(async () => {
  writeFileSync(join(bin, 'claude'), FAKE); chmodSync(join(bin, 'claude'), 0o755);
  process.env.PATH = `${bin}:${process.env.PATH}`;
  process.env.FF_PORT = String(await freePort());
  await startDb();
  ({ explainChrome, chromeMessage } = await import('../src/chrome-doctor.ts'));
  setup = await import('../src/agent-setup.ts');
  db = await import('../src/db.ts');
  agents = await import('../src/agents.ts');
  // The local test page the check opens (the real one is in src/server.ts): it shows the code once asked.
  page = createServer((req, res) => res.end(setup.browserChallenge(String(req.url).split('/').pop() ?? '') ?? 'nothing')).listen(Number(process.env.FF_PORT), '127.0.0.1');
});
after(async () => { page?.close(); rmSync(bin, { recursive: true, force: true }); await stopDb(); });
beforeEach(async () => { await reset(); process.env.FAKE_CHROME = 'ok'; });

const save = (browser: string) => db.q(`INSERT INTO settings (key, value) VALUES ('agent_setup', $1)`, [JSON.stringify({ id: 'claude', version: '2.1', browser, revision: 'r1' })]);
const mac = { chrome: true, extension: true, linked: true };

test('each reason in plain words, with what to do, and the words it came from', () => {
  const say = (r: any, local = mac) => explainChrome(r, 'claude', local);
  assert.equal(say({}, { ...mac, chrome: false }).code, 'no_chrome');
  assert.match(chromeMessage(say({}, { ...mac, chrome: false })), /Google Chrome isn’t on this Mac\. FlashForward works in Chrome \(not Edge or Safari\)\. Download it/);
  assert.equal(say({}, { ...mac, extension: false }).code, 'no_extension');
  assert.equal(say({}, { ...mac, linked: false }).code, 'not_linked');
  assert.equal(say({ chrome: { errors: ['Browser extension is not connected.'] } }).code, 'not_connected');
  assert.equal(say({ chrome: { status: 'failed', errors: [] } }).code, 'not_connected');
  assert.equal(say({ text: 'Claude in Chrome says: please sign in to continue.' }).code, 'extension_signed_out');
  assert.equal(say({ error: 'Claude AI usage limit reached · resets 5pm' }, { ...mac, chrome: false }).code, 'usage_limit', 'a usage limit isn’t a Chrome problem, even without Chrome');
  assert.equal(say({ error: 'Invalid API key · Please run /login' }).code, 'agent_signed_out');
  const odd = say({ chrome: { errors: ['Something odd: E_WEIRD 42'] } });
  assert.equal(odd.code, 'unknown');
  assert.match(chromeMessage(odd), /doesn’t recognise[\s\S]*Details: “Something odd: E_WEIRD 42”/, 'never empty: its own words');
  assert.match(chromeMessage(say({})), /Nothing came back from Chrome/, 'even with nothing at all');
  assert.equal(explainChrome({ error: 'x' }, 'codex', mac).code, 'unknown');
});

test('a failed check says why (Claude in Chrome’s own words), not “check the setup”', async () => {
  await save('pending');
  process.env.FAKE_CHROME = 'broken';
  const r = await setup.configureBrowser('check', 'r1', new AbortController().signal).catch((e: Error) => e);
  assert.ok(r instanceof Error);
  assert.doesNotMatch(r.message, /Check the Chrome setup steps/);
  assert.match(r.message, /Details: “Browser extension is not connected\./);
  assert.equal((await agents.savedAgent())?.browser, 'pending', 'a failed check changes nothing');
});

test('“Set up later” is only “not yet”: a check from anywhere that passes marks Chrome connected', async () => {
  await save('pending');
  assert.equal((await setup.configureBrowser('skip', 'r1', new AbortController().signal)).browser, 'skipped');
  // Before 1.8.0 every Chrome job was refused while skipped, SEO's own Check Chrome too, with no way past it there.
  const { think } = await import('../src/brain.ts');
  assert.match((await think({ prompt: 'x', chrome: ['navigate'] })).error, /Press Check Chrome/);
  process.env.FAKE_CHROME = 'broken';
  await assert.rejects(setup.checkChromeNow(new AbortController().signal), /Browser extension is not connected/);
  assert.equal((await agents.savedAgent())?.browser, 'skipped');
  process.env.FAKE_CHROME = 'ok';
  assert.equal((await setup.checkChromeNow(new AbortController().signal)).browser, 'connected');
  assert.equal((await agents.savedAgent())?.browser, 'connected', 'every Chrome job works from now on');
});
