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
  assert.match(chromeMessage(say({}, { ...mac, chrome: false })), /Google Chrome isn’t on this Mac\. Download it[\s\S]*or choose the other browser/);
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

// ---------------------------------------------------------------- phase 3 (app 1.10.0): the Chrome chain and Edge
test('the chain stops at the first broken link, says what to do, and doesn’t judge the links after it', async () => {
  const { chromeChain } = await import('../src/chrome-doctor.ts');
  const all = { chrome: true, extension: ['Profile 1'], linked: true, running: true, cliChrome: true, connected: true, names: { 'Profile 1': 'Work' } };
  const first = (s: any) => { const c = chromeChain('claude', s); const i = c.findIndex((l) => !l.ok); return { c, i, l: c[i] }; };
  assert.deepEqual(chromeChain('claude', all).map((l) => l.id), ['chrome', 'cli', 'extension', 'other', 'linked', 'running', 'live']);
  assert.ok(chromeChain('claude', all).every((l) => l.ok), 'all set');
  assert.match(chromeChain('claude', all)[2].say, /“Work”/, 'the profile by the name the owner gave it');
  let f = first({ ...all, chrome: false });
  assert.equal(f.l.id, 'chrome'); assert.equal(f.l.action, 'download_chrome'); assert.match(f.l.fix, /or choose the other browser/);
  assert.ok(f.c.slice(1).every((l) => l.ok === null && !l.say), 'nothing after it is judged');
  assert.equal(first({ ...all, cliChrome: false }).l.action, 'update_claude');
  assert.equal(first({ ...all, extension: [] }).l.action, 'open_extension');
  assert.equal(first({ ...all, linked: false }).l.action, 'copy_link_command');
  f = first({ ...all, running: false });
  assert.equal(f.l.action, 'open_chrome'); assert.match(f.l.fix, /Open Chrome in “Work”/);
  assert.equal(first({ ...all, connected: false }).l.action, 'check');
  const two = chromeChain('claude', { ...all, extension: ['Profile 1', 'Profile 8'], names: { 'Profile 1': 'Work', 'Profile 8': 'Home' } });
  assert.match(two[2].say, /profiles “Work” and “Home”/); assert.match(two[2].fix, /keep one open/);
  assert.deepEqual(chromeChain('codex', { ...all, connected: false }).map((l) => l.id), ['chrome', 'live'], 'Codex uses FlashForward’s own Chrome window');
});

test('the dashboard can tell Edge; the buttons only ever open fixed pages', async () => {
  const { isEdge } = await import('../frontend/lib/browser.ts');
  assert.equal(isEdge('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.2903.86'), true);
  assert.equal(isEdge('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'), false);
  assert.equal(isEdge('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15'), false);
  await assert.rejects(setup.chromeAction('open_url'), /Unknown action|isn’t on this Mac/);
  const src = (await import('node:fs')).readFileSync(new URL('../src/agent-setup.ts', import.meta.url), 'utf8');
  assert.match(src, /action === 'open_extension' \? \(b\.id === 'edge' \? `https:\/\/chromewebstore\.google\.com\/detail\/\$\{CLAUDE_EXTENSION_ID\}` : 'https:\/\/claude\.com\/chrome'\)/);
  assert.match(src, /action === 'open_in_chrome' \? `http:\/\/localhost:\$\{config\.port\}\/`/, 'only FlashForward’s own address');
});

test('the setup state carries the chain once an agent is chosen', async () => {
  assert.equal((await setup.agentSetupState()).chain, null, 'no agent yet: nothing to check');
  await save('skipped');
  const s = await setup.agentSetupState();
  assert.equal(s.chain?.at(-1)?.id, 'live');
  assert.equal(typeof s.chrome, 'boolean');
});

test('FlashForward never uses a Chrome on its port that isn’t its own (a hidden one, another copy’s)', async () => {
  const { strangerChrome } = await import('../src/chrome.ts');
  const fs = await import('node:fs'); const os = await import('node:os'); const path = await import('node:path');
  const mine = '/Users/x/flash forward/data/debug-chrome';
  const ua = 'Mozilla/5.0 (Macintosh) AppleWebKit/537.36 Chrome/158.0.0.0 Safari/537.36';
  const cmd = (dir: string, more = ' --no-first-run') => `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome --remote-debugging-port=9333 --user-data-dir=${dir}${more}`;
  assert.equal(strangerChrome(9333, mine, ua, cmd(mine)), '', 'its own, even with a space in the folder');
  assert.equal(strangerChrome(9333, mine, ua, ''), '', 'can’t tell: trust it');
  assert.match(strangerChrome(9333, mine, ua.replace('Chrome/', 'HeadlessChrome/'), cmd('/tmp/x', ' about:blank'), '79807'), /hidden Chrome with no window.*kill 79807/);
  const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'ffcopy-')); fs.writeFileSync(path.join(copy, 'package.json'), '{}');
  const prof = path.join(copy, 'a script', '.prof'); fs.mkdirSync(prof, { recursive: true });
  assert.ok(strangerChrome(9333, mine, ua, cmd(prof, ' about:blank')).includes(`another program started (its profile is ${prof})`), 'the folder, without the page after it');
  assert.match(strangerChrome(9333, mine, ua, cmd(path.join(copy, 'data', 'debug-chrome'))), /another FlashForward copy.*FF_DEBUG_CHROME_PORT=9433/);
  assert.match(strangerChrome(9334, '/Users/x/ff/data/agent-chrome', ua, cmd(path.join(copy, 'data', 'agent-chrome'))), /FF_AGENT_CHROME_PORT=9434/);
  fs.rmSync(copy, { recursive: true, force: true });
});
