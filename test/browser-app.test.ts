// Chrome or Edge (app 1.16.0, owner's call 2026-12-12): the owner picks one browser and everything runs in it. Checked on
// a throwaway database (never data/postgres); nothing opens a browser.
// Run: npm test
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startDb, stopDb, reset } from './helpers.ts';

let db: typeof import('../src/db.ts');
let ba: typeof import('../src/browser-app.ts');
let setup: typeof import('../src/agent-setup.ts');
let doc: typeof import('../src/chrome-doctor.ts');

before(async () => {
  await startDb();
  db = await import('../src/db.ts');
  ba = await import('../src/browser-app.ts');
  setup = await import('../src/agent-setup.ts');
  doc = await import('../src/chrome-doctor.ts');
});
after(async () => { ba.resetBrowserApp(null); await stopDb(); });
beforeEach(async () => { await reset(); ba.resetBrowserApp(null); delete process.env.FF_BROWSER; });

test('each browser has its own app, profiles folder, process and pages', () => {
  assert.equal(ba.BROWSERS.edge.name, 'Microsoft Edge');
  assert.match(ba.BROWSERS.edge.dir, /Library\/Application Support\/Microsoft Edge$/);
  assert.match(ba.BROWSERS.chrome.dir, /Library\/Application Support\/Google\/Chrome$/);
  assert.equal(ba.BROWSERS.edge.process, 'Microsoft Edge');
  assert.equal(ba.BROWSERS.edge.scheme, 'edge');
  ba.resetBrowserApp('edge');
  assert.equal(ba.browserApp().id, 'edge');
  assert.equal(ba.otherBrowser().id, 'chrome');
});

test('help written for Chrome reads right on Edge; the extension and the store keep their names', () => {
  const edge = ba.BROWSERS.edge;
  assert.equal(ba.forBrowser('Open Google Chrome in “Work”, check Claude in Chrome is signed in, then press Check Chrome again.', edge),
    'Open Microsoft Edge in “Work”, check Claude in Chrome is signed in, then press Check Edge again.');
  assert.equal(ba.forBrowser('Press Add to Chrome on the Chrome Web Store, then open chrome://extensions. Run claude --chrome once.', edge),
    'Press Add to Chrome on the Chrome Web Store, then open edge://extensions. Run claude --chrome once.');
  assert.equal(ba.forBrowser('Download it from google.com/chrome', edge), 'Download it from microsoft.com/edge');
  const s = 'Chrome stays Chrome when Chrome is the choice.';
  assert.equal(ba.forBrowser(s, ba.BROWSERS.chrome), s);
});

test('module screens and chats say Edge on Edge, through the same words as the server', async () => {
  const fb = await import('../frontend/lib/browser.ts');
  const html = '<p>Open <a href="https://www.google.com/chrome/">Google Chrome</a>, check Claude in Chrome is on, then press <button data-act="openChrome">Check Chrome</button>.</p>';
  fb.setOwnerBrowser(null);
  assert.equal(fb.inBrowser(html), html, 'nothing changes before the state arrives, or on Chrome');
  fb.setOwnerBrowser(ba.browserWords(ba.BROWSERS.edge));
  assert.equal(fb.inBrowser(html), '<p>Open <a href="https://www.microsoft.com/edge">Microsoft Edge</a>, check Claude in Chrome is on, then press <button data-act="openChrome">Check Edge</button>.</p>');
  fb.setOwnerBrowser(null);
});

test('each browser keeps its own FlashForward profiles, so switching never loses a sign-in', async () => {
  const { chromeProfile } = await import('../src/chrome.ts');
  const agent = chromeProfile(9990, 'agent-chrome'), debug = chromeProfile(9991, 'debug-chrome');
  ba.resetBrowserApp('chrome');
  assert.match(agent.dir(), /[/]data[/]agent-chrome$/, 'Chrome keeps the folder it always had');
  assert.match(debug.dir(), /[/]data[/]debug-chrome$/);
  ba.resetBrowserApp('edge');
  assert.match(agent.dir(), /[/]data[/]agent-edge$/);
  assert.match(debug.dir(), /[/]data[/]debug-edge$/);
});

test('Codex and Antigravity’s browser tools are told the owner’s browser (their CLI passes on only the env it is given)', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../src/other-agents.ts', import.meta.url), 'utf8');
  assert.match(src, /const chromeEnv: Record<string, string> = \{[^}]*FF_BROWSER: browserApp\(\)\.id/);
  process.env.FF_BROWSER = 'edge';
  assert.equal(ba.browserApp().id, 'edge', 'and that server takes it');
  delete process.env.FF_BROWSER;
});

test('the choice is saved, read back on start, and a check done in the other browser is asked again', async () => {
  await db.q(`INSERT INTO settings (key, value) VALUES ('agent_setup', $1)`, [JSON.stringify({ id: 'claude', version: '2.1', browser: 'connected', revision: 'r1' })]);
  const before = ba.browserApp().id;
  const other = before === 'edge' ? 'chrome' : 'edge';
  const st = await setup.chooseBrowser(other);
  assert.equal(st.browser.id, other);
  assert.equal(st.browser.chosen, other);
  const [row] = await db.q(`SELECT value FROM settings WHERE key = 'agent_setup'`);
  assert.equal(row.value.browser, 'pending', 'Claude in Chrome is checked again in the new browser');
  ba.resetBrowserApp(null);
  assert.equal((await ba.loadBrowserApp()).id, other, 'read back from the database');
  await assert.rejects(setup.chooseBrowser('safari'), /Choose Google Chrome or Microsoft Edge/);
});

test('on Edge the chain says Edge, asks for “other stores” first, and wants Claude in Chrome off in Chrome', () => {
  ba.resetBrowserApp('edge');
  const all = { chrome: true, extension: ['Default'], linked: true, running: true, cliChrome: true, connected: true, names: { Default: 'Personal' }, browser: { id: 'edge', short: 'Edge', name: 'Microsoft Edge' } };
  const c = doc.chromeChain('claude', all);
  assert.ok(c.every((l) => l.ok));
  assert.equal(c.find((l) => l.id === 'running')!.label, 'Edge is open');
  assert.equal(c.find((l) => l.id === 'other')!.label, 'Claude in Chrome is only in Edge');
  const none = doc.chromeChain('claude', { ...all, extension: [] }).find((l) => l.id === 'extension')!;
  assert.match(none.fix, /Allow extensions from other stores/);
  assert.match(none.fix, /its page in Edge, press Add to Chrome/);
  const both = doc.chromeChain('claude', { ...all, other: ['Work'], otherName: 'Chrome' }).find((l) => !l.ok)!;
  assert.equal(both.id, 'other');
  assert.equal(both.action, 'open_other_extensions');
  assert.match(both.say, /also switched on in Chrome \(“Work”\)/);  // What Claude Code really says then (seen on this Mac, Chrome and Edge both on), and what the owner is told.
  const w = doc.explainChrome({ text: 'Multiple Chrome browsers are connected to this account and none has been selected for this session.' }, 'claude', { chrome: true, extension: true, linked: true });
  assert.equal(w.code, 'two_browsers');
  assert.match(doc.chromeMessage(w), /switched on in two browsers[\s\S]*Switch it off in Chrome[\s\S]*keep it in Edge/);
});
