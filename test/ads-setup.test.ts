// Keyword Planner without a Google Ads account (SEO 1.14.0, onboarding phase 6). Keyword Planner lives inside Google
// Ads: an owner with no Ads account lands on Google's sign-up, and Flash used to tell them to open "Tools → Planning →
// Keyword Planner", which they don't have. Now Flash recognises the sign-up, the payment page and a suspended account,
// and the card shows a checklist. Flash never types card details. Plain functions: no database, no Chrome. Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ADS_PAGE_PATTERNS, ADS_STEP_AT, ADS_STEPS, adsSetupNote, adsSetupPhase } from '../modules/seo/lib/ads-setup.ts';

test('Google Ads pages: no account yet, payment, suspended, and pages that are none of these', () => {
  assert.equal(adsSetupPhase('Welcome to Google Ads. What’s your main advertising goal?'), 'no_ads_account');
  assert.equal(adsSetupPhase('Select a Google Ads account\n+ New Google Ads account'), 'no_ads_account');
  assert.equal(adsSetupPhase('Are you a professional marketer? Switch to Expert Mode'), 'no_ads_account');
  assert.equal(adsSetupPhase('Create an account without a campaign'), 'no_ads_account');
  assert.equal(adsSetupPhase('Set up your billing. Enter your payment information'), 'billing');
  assert.equal(adsSetupPhase('Your account is suspended. Add a payment method'), 'suspended', 'suspended wins over billing');
  // Not setup pages: Google's sign-in ("Create account"), Keyword Planner itself, an ordinary Ads page.
  assert.equal(adsSetupPhase('Sign in · Use your Google Account · Create account'), undefined);
  assert.equal(adsSetupPhase('Keyword Planner · Discover new keywords · Get search volume and forecasts'), undefined);
  assert.equal(adsSetupPhase('Campaigns · Overview · Recommendations'), undefined);
});

test('the patterns survive the trip into the page (JSON, then new RegExp there)', () => {
  const inPage: [string, string][] = JSON.parse(JSON.stringify(ADS_PAGE_PATTERNS));
  const find = (text: string) => inPage.find(([, re]) => new RegExp(re, 'i').test(text))?.[0];
  for (const text of ['Welcome to Google Ads', 'Set up billing', 'This account has been suspended', 'Discover new keywords'])
    assert.equal(find(text), adsSetupPhase(text));
});

test('the checklist: the card step is the owner’s, Flash never signs in or types card details', () => {
  assert.equal(ADS_STEPS.length, 5);
  assert.match(ADS_STEPS[ADS_STEP_AT.billing], /payment details, enter them yourself.*Flash never types card details/);
  assert.match(ADS_STEPS[ADS_STEP_AT.signed_out], /Flash never signs in/);
  assert.match(ADS_STEPS[ADS_STEP_AT.no_ads_account], /New Google Ads account/);
  assert.match(adsSetupNote('billing'), /That step is yours/);
  assert.match(adsSetupNote('no_ads_account'), /Make one with the steps below.*Continue/);
  assert.match(adsSetupNote('suspended'), /suspended.*appeal/);
  for (const phase of ['no_ads_account', 'billing', 'suspended'] as const)
    assert.doesNotMatch(adsSetupNote(phase), /Tools → Planning/, 'never the menu they don’t have');
});

test('the page reader in Chrome finds each case, and still opens Planner from an account’s overview', async () => {
  const { runInNewContext } = await import('node:vm');
  const { pageScript } = await import('../modules/seo/lib/planner.ts');
  const page = (path: string, text: string, rows: string[] = []) => runInNewContext(pageScript, {
    location: { origin: 'https://ads.google.com', pathname: path, href: 'https://ads.google.com' + path + '?ocid=123' },
    document: { title: '', body: { innerText: text },
      querySelectorAll: () => rows.map((r) => ({ innerText: r, getClientRects: () => [1], getAttribute: () => '' })) },
  });
  assert.equal(page('/aw/signup/aboutyourbusiness', 'Welcome to Google Ads').phase, 'no_ads_account');
  assert.equal(page('/nav/selectaccount', 'Select a Google Ads account\n+ New Google Ads account').phase, 'no_ads_account');
  assert.equal(page('/nav/selectaccount', 'Select a Google Ads account\n+ New Google Ads account', ['Acme\n123-456-7890']).phase, 'choose_account', 'with accounts: pick one');
  assert.equal(page('/aw/billing/setup', 'Set up your billing').phase, 'billing');
  assert.equal(page('/aw/keywordplanner/home', 'This account has been suspended').phase, 'suspended');
  const overview = page('/aw/overview', 'Add a payment method to start your ads');
  assert.equal(overview.phase, 'loading', 'an account’s overview goes on to Keyword Planner');
  assert.ok(overview.overview);
});
