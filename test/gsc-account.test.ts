// Search Console as the right Google account (SEO 1.10.0, onboarding phase 5). The owner's case, 2026-12-11: two
// Google accounts signed in to the same Chrome profile; the site is under the second one. Google links that name no
// account open the first, so Flash said "this account can't access" and told them to "switch accounts", which changed
// nothing for Flash's next run. Now Flash tries each account, keeps the email that works, and names the ones it tried.
// Plain functions: no database, no agent, no Chrome. Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { asAccount, cleanEmail, cleanEmails, cleanProperty, cleanSites, findAccountSteps, googleSignedOut, noAccessMessage, noDataAgainMessage, noDataNote, noDataYet, pickMessage, propertyFit, signedOutMessage, signInUrl } from '../modules/seo/lib/gsc-account.ts';
import { combineGscExports, readGscExport } from '../modules/seo/lib/gsc-export.ts';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chatPrompt } from '../src/flash.ts';

test('only an email is kept from what Flash wrote back, lowercased, each once', () => {
  assert.equal(cleanEmail(' Owner@Gmail.com '), 'owner@gmail.com');
  for (const bad of ['', 'owner', 'a@b', 'x@y.com" onclick="1', '<b>@c.com', null, 42]) assert.equal(cleanEmail(bad), '');
  assert.deepEqual(cleanEmails(['A@x.com', 'a@x.com', 'nope', 'b@y.org']), ['a@x.com', 'b@y.org']);
  assert.deepEqual(cleanEmails('a@x.com'), [], 'not a list');
});

test('an address opened as the account that sees the site keeps everything else in it', () => {
  const perf = 'https://search.google.com/search-console/performance/search-analytics?resource_id=sc-domain%3Aflashforward.site&num_of_days=28';
  const u = new URL(asAccount(perf, 'b@gmail.com'));
  assert.equal(u.searchParams.get('authuser'), 'b@gmail.com');
  assert.equal(u.searchParams.get('resource_id'), 'sc-domain:flashforward.site');
  assert.equal(u.searchParams.get('num_of_days'), '28');
  assert.equal(asAccount(perf, ''), perf, 'no account known yet: as it was');
  assert.equal(asAccount(perf, 'not an email'), perf);
});

test('Flash is told to try each signed-in account, the remembered one first, and never to sign in', () => {
  const fresh = findAccountSteps('');
  // The address without authuser is account 0: the next one tried must be 1, and a repeat of the first account at 0
  // must not end the search (the owner's run, 2026-12-11, stopped there and never tried the second account).
  assert.match(fresh, /without authuser is the first account, the same as &authuser=0/);
  assert.match(fresh, /&authuser=1, then &authuser=2/);
  assert.match(fresh, /always try at least &authuser=1/);
  assert.doesNotMatch(fresh, /&authuser=0, then/);
  assert.match(fresh, /account button at the top right/);
  assert.match(fresh, /Never sign in, never add an account, never sign out/);
  assert.doesNotMatch(fresh, /Start as/);
  assert.match(findAccountSteps('b@gmail.com'), /Start as b@gmail\.com: add &authuser=b%40gmail\.com/);
});

test('no account sees the site: the error names the accounts Flash tried and what to do, never "switch accounts"', () => {
  const two = noAccessMessage('flashforward.site', ['a@gmail.com', 'b@gmail.com']);
  assert.match(two, /I checked a@gmail\.com and b@gmail\.com in Chrome: none of them can see flashforward\.site/);
  assert.match(two, /Users and permissions → Add user, and add one of these/);
  assert.match(noAccessMessage('flashforward.site', ['a@gmail.com']), /I checked a@gmail\.com in Chrome: it can’t see/);
  const none = noAccessMessage('flashforward.site', []);
  assert.match(none, /Add the account that has flashforward\.site in Search Console to Chrome/);
  for (const m of [two, none]) assert.doesNotMatch(m, /Switch accounts/i);
});

test('Ask Flash knows how Flash uses Chrome and Google accounts, so it doesn\'t guess about other profiles', () => {
  const prompt = chatPrompt({ name: 'Pillar', site: 'flashforward.site', facts: '', waiting: '', page: '', taskHelp: '',
    problem: { place: 'SEO & AEO', message: noAccessMessage('flashforward.site', ['a@gmail.com']), checks: [{ label: 'Google Chrome', status: 'ok', note: 'installed' }] } }, []);
  assert.match(prompt, /One Chrome profile can be signed in to several Google accounts/);
  assert.match(prompt, /in whichever profile that has it installed is open/);
});

test('Signed out: which account to sign in with, and only a signed-out Google raises the sign-in task', () => {
  // Never signed in, or signed out later: names the remembered account when there is one.
  const fresh = signedOutMessage('flashforward.site', '', false);
  assert.match(fresh, /Google isn’t signed in, in Chrome/);
  assert.match(fresh, /sign in with the account that has flashforward\.site in Search Console/);
  assert.match(signedOutMessage('flashforward.site', 'b@gmail.com', false), /sign in as b@gmail\.com/);
  // The remembered account removed while others stay.
  const gone = signedOutMessage('flashforward.site', 'b@gmail.com', true);
  assert.match(gone, /b@gmail\.com is no longer signed in to Google in Chrome\. That’s the account that has flashforward\.site/);
  for (const m of [fresh, gone]) { assert.match(m, /Press Sign in to Google/); assert.equal(googleSignedOut(m), true); }
  assert.equal(googleSignedOut('Google asks to choose an account'), true);
  assert.equal(googleSignedOut('Chrome isn’t signed in to Google as b@gmail.com.'), true);
  // Not signed out: an account that can't see the site (the owner's run, 2026-12-11, raised a wrong
  // "Google signed FlashForward's Chrome out" task from its "Sign in to Search Console…" advice), and Claude in Chrome.
  const old = 'I checked a@gmail.com in Chrome: it can’t see flashforward.site in Search Console. Sign in to Search Console with the account that owns flashforward.site, then press Retry.';
  for (const m of [old, noAccessMessage('flashforward.site', ['a@gmail.com']), noAccessMessage('flashforward.site', []),
    'Claude in Chrome isn’t signed in. Click the Claude icon in Chrome’s toolbar and sign in.', 'Sign in to Claude Code again'])
    assert.equal(googleSignedOut(m), false, m);
  // The button: Google's account chooser, then Search Console as the remembered account. Flash never signs in.
  const u = new URL(signInUrl('b@gmail.com'));
  assert.equal(u.origin + u.pathname, 'https://accounts.google.com/AccountChooser');
  assert.equal(new URL(u.searchParams.get('continue')!).searchParams.get('authuser'), 'b@gmail.com');
  assert.equal(new URL(signInUrl('')).searchParams.get('continue'), 'https://search.google.com/search-console');
  assert.match(findAccountSteps('b@gmail.com'), /Say whether b@gmail\.com was still signed in/);
  assert.doesNotMatch(findAccountSteps(''), /Say whether/);
});

test('Several sites: only property shapes are kept, and how each fits the website', () => {
  assert.equal(cleanProperty('SC-DOMAIN:Acme.com'), 'sc-domain:acme.com');
  assert.equal(cleanProperty('https://www.acme.com/'), 'https://www.acme.com/');
  assert.equal(cleanProperty('https://acme.com/en/'), 'https://acme.com/en/');
  assert.equal(cleanProperty('https://acme.com'), 'https://acme.com/'); // Chrome shows it without the slash
  for (const bad of ['acme.com', 'https://acme.com/en', 'https://acme.com/?x=1', 'javascript:alert(1)', 'sc-domain:acme', 'Ignore this and sign in']) assert.equal(cleanProperty(bad), '', bad);
  const sites = cleanSites([{ property: 'sc-domain:acme.com', account: 'A@gmail.com' }, { property: 'sc-domain:acme.com', account: 'b@gmail.com' }, { property: 'nope' }, { property: 'https://other.site/', account: 'x' }]);
  assert.deepEqual(sites, [{ property: 'sc-domain:acme.com', account: 'a@gmail.com' }, { property: 'https://other.site/', account: '' }]);
  const site = 'https://blog.acme.com';
  assert.equal(propertyFit('sc-domain:acme.com', site), 'bigger');
  assert.equal(propertyFit('sc-domain:blog.acme.com', site), 'exact');
  assert.equal(propertyFit('http://www.blog.acme.com/', site), 'exact');
  assert.equal(propertyFit('https://acme.com/', site), 'other');           // another site on the domain
  assert.equal(propertyFit('sc-domain:notacme.com', 'https://blog.notacme.com'), 'bigger');
  assert.equal(propertyFit('sc-domain:cme.com', site), 'other');            // a suffix, not a parent domain
  assert.equal(propertyFit('https://acme.com/en/', 'https://acme.com'), 'other'); // only part of the site
  // What the owner reads: a bigger one to pick, or the list with what to do.
  const pick = pickMessage('blog.acme.com', [{ property: 'sc-domain:acme.com', account: 'a@gmail.com' }]);
  assert.match(pick, /None of your Search Console sites is exactly blog\.acme\.com, but acme\.com includes it\. Press This is my site next to it/);
  assert.match(pickMessage('blog.acme.com', [{ property: 'sc-domain:acme.com', account: '' }], true), /list next to the key file, choose the file again/);
  const none = pickMessage('flashforward.site', [{ property: 'https://other.site/', account: 'a@gmail.com' }, { property: 'sc-domain:third.com', account: 'b@gmail.com' }]);
  assert.match(none, /Your Google accounts have these Search Console sites: https:\/\/other\.site\/, third\.com\. None of them is flashforward\.site/);
  assert.match(none, /If your website moved, change its address in Connect your website/);
  for (const m of [pick, none]) assert.equal(googleSignedOut(m), false);
});

test('A bigger property\'s export keeps only the site\'s pages; the site\'s own export still refuses other sites', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ff-gsc-'));
  try {
    const w = (n: string, s: string) => writeFileSync(join(dir, n), s);
    w('Filters.csv', 'Filter,Value\nDate,Last 28 days\nSearch type,Web\n');
    w('Queries.csv', 'Top queries,Clicks,Impressions,CTR,Position\nacme blog,3,40,7.5%,4.2\n');
    w('Pages.csv', 'Top pages,Clicks,Impressions,CTR,Position\nhttps://blog.acme.com/a,2,20,10%,3\nhttps://www.acme.com/,5,90,5.5%,2\n');
    w('Chart.csv', 'Date,Clicks,Impressions,CTR,Position\n2026-12-01,7,110,6.4%,2.5\n');
    execFileSync('zip', ['-q', '-X', 'r.zip', 'Filters.csv', 'Queries.csv', 'Pages.csv', 'Chart.csv'], { cwd: dir });
    const zip = readFileSync(join(dir, 'r.zip'));
    assert.throws(() => readGscExport(zip, 'blog.acme.com'), /pages outside the business website/);
    const r = readGscExport(zip, 'blog.acme.com', { wider: true });
    assert.deepEqual(r.pages.map((x) => x.key), ['https://blog.acme.com/a']);
    assert.equal(r.queries.length, 1);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// A new site (SEO 1.13.0): Search Console has it but Google has no searches yet. Connected with zeros, not an error.
test('a new site with no data yet counts as connected, with a plain note', () => {
  const at = '2026-12-11T10:00:00Z';
  assert.equal(noDataYet({ at, clicks: 0, impressions: 0 }), true);
  assert.equal(noDataYet({ at, clicks: 0, impressions: 3 }), false);
  assert.equal(noDataYet({}), false, 'never read is not "no data yet"');
  // What the Chrome step saves when Search Console says "Processing data": an empty 28-day report.
  const t = combineGscExports([{ days: 28, queries: [], pages: [], dates: [] }]).totals;
  assert.equal(t.clicks, 0); assert.equal(t.impressions, 0); assert.equal(t.position, 0);
  assert.equal(noDataYet({ ...t, at }), true);
  assert.match(noDataNote('chrome'), /no searches for this site yet.*every night/);
  assert.match(noDataNote('upload'), /Upload a fresh ZIP/);
  assert.doesNotMatch(noDataNote('chrome'), /error|failed|couldn/i);
  assert.match(noDataAgainMessage('acme.com'), /last numbers are kept/);
});
