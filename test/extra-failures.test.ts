// The extra failure points of the onboarding rebuild (app 1.14.0, after the 7 phases): each one is detected, said in
// plain words, with what to do. Plain functions and temp folders: no database, no Chrome, no agent. Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CLAUDE_EXTENSION_ID, chromeChain, downloadPrefs, explainChrome, extensionOn, openProfiles, saveAsMessage, signInBlocked } from '../src/chrome-doctor.ts';
import { chromeProfile, PLAIN_OPEN } from '../src/chrome.ts';
import { symlinkSync, unlinkSync } from 'node:fs';
import { relative } from 'node:path';
import { runInNewContext } from 'node:vm';
import { noDownloadHelp } from '../modules/seo/lib/downloads.ts';
import { readPage, whyUnreadable } from '../src/pages.ts';
import { createServer } from 'node:http';
import { plannerFileProblem, RANGES_NOTE } from '../modules/seo/lib/ads-setup.ts';

// ---------------------------------------------------------------- 1. Claude in Chrome in the wrong profile, or off
test('Claude in Chrome switched off, and Chrome’s open profiles, read from Chrome’s own files', () => {
  const root = mkdtempSync(join(tmpdir(), 'ff-chrome-'));
  try {
    const prefs = (dir: string, settings: any) => { mkdirSync(join(root, dir), { recursive: true }); writeFileSync(join(root, dir, 'Secure Preferences'), JSON.stringify({ extensions: { settings: { [CLAUDE_EXTENSION_ID]: settings } } })); };
    prefs('Profile 1', { disable_reasons: [] });
    prefs('Profile 2', { disable_reasons: [1] });
    prefs('Profile 3', { state: 0 });
    assert.equal(extensionOn('Profile 1', root), true);
    assert.equal(extensionOn('Profile 2', root), false, 'switched off by the owner');
    assert.equal(extensionOn('Profile 3', root), false, 'older Chrome: state 0');
    assert.equal(extensionOn('Profile 9', root), true, 'can’t tell: counts as on');
    writeFileSync(join(root, 'Local State'), JSON.stringify({ profile: { last_active_profiles: ['Default', 'Profile 1'] } }));
    assert.deepEqual(openProfiles(root), ['Default', 'Profile 1']);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('the chain: Chrome open in another profile, or the extension switched off, says which and opens the right one', () => {
  const all = { chrome: true, extension: ['Profile 1'], linked: true, running: true, cliChrome: true, connected: true,
    names: { 'Profile 1': 'Work', Default: 'Personal', 'Profile 2': 'Shop' }, off: [] as string[], open: ['Profile 1'] };
  const broken = (s: any) => chromeChain('claude', s).find((l) => !l.ok)!;
  assert.ok(chromeChain('claude', all).every((l) => l.ok), 'open in the right profile');
  let l = broken({ ...all, open: ['Default'] });
  assert.equal(l.id, 'running'); assert.equal(l.action, 'open_chrome');
  assert.match(l.say, /open in “Personal”, but Claude in Chrome is in “Work”/);
  assert.ok(chromeChain('claude', { ...all, open: [] }).every((x) => x.ok), 'can’t tell which is open: not blocked');
  assert.ok(chromeChain('claude', { ...all, open: ['Default', 'Profile 1'] }).every((x) => x.ok), 'one of the open ones has it');
  l = broken({ ...all, extension: [], off: ['Profile 2'] });
  assert.equal(l.id, 'extension'); assert.equal(l.action, 'open_chrome');
  assert.match(l.say, /installed in “Shop”, but switched off/);
  assert.equal(broken({ ...all, extension: [], off: [] }).action, 'open_extension', 'not installed at all: its page');
});

test('a failed Chrome run names the profile, and a switched-off extension says so', () => {
  const local = { chrome: true, extension: false, linked: true, off: ['Shop'], where: [] };
  assert.equal(explainChrome({ error: 'x' }, 'claude', local).code, 'extension_off');
  assert.match(explainChrome({ error: 'x' }, 'claude', local).say, /switched off.*“Shop”/);
  const w = explainChrome({ chrome: { status: 'failed', errors: ['Browser extension is not connected'] } }, 'claude', { chrome: true, extension: true, linked: true, where: ['Work'] });
  assert.equal(w.code, 'not_connected'); assert.match(w.fix, /Open Google Chrome in “Work”, the profile with Claude in Chrome/);
});

// ---------------------------------------------------------------- 2. Chrome asks where to save, or saves elsewhere
test('Chrome’s download settings: the "Save as" window and its own folder, read from the profile', () => {
  const root = mkdtempSync(join(tmpdir(), 'ff-dl-'));
  try {
    const prefs = (dir: string, download: any) => { mkdirSync(join(root, dir), { recursive: true }); writeFileSync(join(root, dir, 'Preferences'), JSON.stringify({ download })); };
    prefs('Profile 1', { prompt_for_download: true, default_directory: '/Users/x/Desktop/Chrome' });
    prefs('Profile 2', {});
    assert.deepEqual(downloadPrefs('Profile 1', root), { ask: true, folder: '/Users/x/Desktop/Chrome' });
    assert.deepEqual(downloadPrefs('Profile 2', root), { ask: false, folder: '' });
    assert.deepEqual(downloadPrefs('Nope', root), { ask: false, folder: '' });
  } finally { rmSync(root, { recursive: true, force: true }); }
  const m = saveAsMessage(['Profile 1'], { 'Profile 1': 'Work' });
  assert.match(m, /asks where to save each download in “Work”.*Settings → Downloads.*Ask where to save each file before downloading/);
  // FlashForward's own Chrome saves where Flash reads: just try again there.
  assert.equal(noDownloadHelp('/x/agent-downloads'), 'Try again in FlashForward Chrome.');
  process.env.FF_DOWNLOADS = '/tmp/ff-elsewhere';
  try { assert.match(noDownloadHelp(), /Save as|looks for it in \/tmp\/ff-elsewhere/); } finally { delete process.env.FF_DOWNLOADS; }
});

// ---------------------------------------------------------------- 3. Google refusing to sign in to FlashForward's Chrome
test('Google’s "This browser or app may not be secure" is recognised, on the page Keyword Planner reads too', async () => {
  assert.equal(signInBlocked('Couldn’t sign you in\nThis browser or app may not be secure. Learn more\nTry using a different browser.'), true);
  assert.equal(signInBlocked('Sign in\nUse your Google Account\nEmail or phone\nCreate account'), false);
  const { pageScript } = await import('../modules/seo/lib/planner.ts');
  const read = (text: string) => runInNewContext(pageScript, { location: { origin: 'https://accounts.google.com', pathname: '/v3/signin', href: '' }, document: { title: '', body: { innerText: text }, querySelectorAll: () => [] } });
  assert.equal(read('Couldn’t sign you in. This browser or app may not be secure').phase, 'sign_in_blocked');
  assert.equal(read('Sign in · Use your Google Account').phase, 'signed_out');
});

test('FlashForward’s Chrome open as a normal window is recognised from its lock, and only Google’s sign-in opens that way', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ff-plain-'));
  try {
    const p = chromeProfile(47911, relative(join(import.meta.dirname, '..', 'data'), dir));
    assert.equal(p.openPlain(), false, 'no lock: not open');
    symlinkSync(`mac-${process.pid}`, join(dir, 'SingletonLock'));
    assert.equal(p.openPlain(), true, 'a live process holds it');
    unlinkSync(join(dir, 'SingletonLock'));
    symlinkSync('mac-999999', join(dir, 'SingletonLock'));
    assert.equal(p.openPlain(), false, 'a lock left by a crash');
    await assert.rejects(p.plainSignIn('https://example.com/login'), /Only Google’s sign-in/);
    assert.match(PLAIN_OPEN, /Quit Google Chrome/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ---------------------------------------------------------------- 4. Keyword Planner's ranges and its file
test('Keyword Planner: ranges are said to be normal; a file in another language says how to fix it', () => {
  assert.match(RANGES_NOTE, /exact numbers only to Ads accounts that run ads.*Nothing to fix/);
  assert.match(plannerFileProblem([['Keyword Stats 2026-12-11'], ['Mot clé', 'Nombre moyen de recherches mensuelles'], ['boulangerie', '1 k – 10 k']]), /aren’t in English.*Display language to English/);
  assert.match(plannerFileProblem([['Keyword Stats'], []]), /empty.*broader words/);
  assert.match(plannerFileProblem([['x'], ['Keyword', 'Currency'], ['a', 'INR']]), /found no keywords/);
});

// ---------------------------------------------------------------- 5. A website Flash can't read (the profile interview)
test('a website that can’t be read says why: no such address, down, blocked, not found, drawn by scripts', async () => {
  const err = (code: string) => Object.assign(new Error('fetch failed'), { cause: { code } });
  assert.match(whyUnreadable('acme.cm', err('ENOTFOUND')), /no website at acme\.cm.*Check the address/);
  assert.match(whyUnreadable('acme.com', err('ECONNREFUSED')), /didn’t answer: it may be down/);
  assert.match(whyUnreadable('acme.com', err('CERT_HAS_EXPIRED')), /certificate is broken/);
  assert.match(whyUnreadable('acme.com', new Error('404')), /page not found/);
  assert.match(whyUnreadable('acme.com', null, 40), /drawn by scripts/);
  // A real refusal, the way a protection like Cloudflare answers.
  const s = createServer((_, res) => { res.writeHead(403, { 'content-type': 'text/html' }); res.end('<html><body>Just a moment...</body></html>'); }).listen(0, '127.0.0.1');
  await new Promise((r) => s.once('listening', r));
  try {
    const e = await readPage(`http://127.0.0.1:${(s.address() as any).port}/`).then(() => null, (x) => x);
    assert.match(whyUnreadable('acme.com', e), /blocks programs from reading it \(it answered 403\)/);
  } finally { s.close(); }
});
