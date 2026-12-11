// Keyword Planner without a Google Ads account (SEO 1.14.0, onboarding phase 6). Keyword Planner lives inside Google
// Ads, so an owner with no Ads account lands on Google's sign-up instead, and Flash used to say "Open Tools → Planning
// → Keyword Planner", which doesn't exist for them. Now Flash recognises the sign-up, the payment page and a suspended
// account, and the card shows a checklist the owner follows. The owner's rule (2026-12-10): Google may ask for a
// card even though nothing is charged; that step is the owner's. Flash never types card details and never signs in.
// Plain text and patterns only: used by the server (lib/planner.ts, module.ts) and the card (page-setup.ts).

/** What Google Ads showed instead of Keyword Planner. */
export type AdsSetupPhase = 'no_ads_account' | 'billing' | 'suspended';
export const ADS_SETUP_PHASES: AdsSetupPhase[] = ['no_ads_account', 'billing', 'suspended'];

/** Read from the page's own text, in this order (a suspended account may also show billing). Kept as source strings
 *  so the same patterns run inside the page (lib/planner.ts) and in tests. */
export const ADS_PAGE_PATTERNS: [AdsSetupPhase, string][] = [
  ['suspended', String.raw`(your|this) (google ads )?account (has been|is|was) suspended|account suspended`],
  ['billing', String.raw`set up (your )?billing|add (a )?payment (method|info)|enter (your )?payment (details|info)|payment profile|billing setup`],
  ['no_ads_account', String.raw`new google ads account|create (a |your )?(new )?google ads account|welcome to google ads|what's your main advertising goal|what’s your main advertising goal|switch to expert mode|create an account without a campaign`],
];

/** The phase a page's text shows, if any. */
export function adsSetupPhase(text: string): AdsSetupPhase | undefined {
  return ADS_PAGE_PATTERNS.find(([, re]) => new RegExp(re, 'i').test(text))?.[0];
}

/** The checklist the owner follows to make a Google Ads account, with the step each phase is at. */
export const ADS_STEPS = [
  'In the Google Ads tab, use the Google account you run the business with. If Google asks you to sign in, do it yourself: Flash never signs in.',
  'Choose New Google Ads account. If Google asks about your goal or a first campaign, look for “Switch to Expert Mode”, then “Create an account without a campaign”.',
  'Check the country, time zone and currency (Google doesn’t let you change them later), then press Submit.',
  'If Google asks for payment details, enter them yourself. Nothing is charged while no ad is running. Flash never types card details.',
  'Back here, press Continue: Flash finds the new account and opens Keyword Planner.',
];
export const ADS_STEP_AT: Record<string, number> = { signed_out: 0, no_ads_account: 1, billing: 3 };

/** What the card and the run say for each phase. */
export function adsSetupNote(phase: AdsSetupPhase) {
  if (phase === 'suspended') return 'Google has suspended this Google Ads account, so Keyword Planner won’t open in it. In Google Ads, open the notice at the top to see why and appeal, or make a new account with the steps below. Keyword research waits for Keyword Planner.';
  if (phase === 'billing') return 'Google Ads is asking for payment details. That step is yours: enter them in the Google Ads tab (nothing is charged while no ad is running), then press Continue. Flash never types card details.';
  return 'There’s no Google Ads account in this Chrome yet, and Keyword Planner lives inside Google Ads. Make one with the steps below (about 5 minutes, free), then press Continue.';
}

/** Keyword Planner's ranges (1.14.0): an Ads account that runs no ads sees "1K – 10K", not exact numbers. Normal. */
export const RANGES_NOTE = 'Ranges like 1K – 10K are normal: Google shows exact numbers only to Ads accounts that run ads. Flash ranks searches by the middle of the range, which is enough to choose. Nothing to fix.';

/** Why a downloaded Keyword Planner file gave no keywords: Google Ads in another language renames the columns. */
export function plannerFileProblem(rows: string[][]): string {
  const filled = rows.filter((r) => r.some((c) => c.trim())).length;
  if (filled <= 1) return 'Flash downloaded the Keyword Planner file but it was empty: Google had no searches for those words. Try broader words.';
  const english = rows.some((r) => r.some((c) => /^Keyword$/i.test(c.trim())));
  return english ? 'Flash downloaded the Keyword Planner file but found no keywords in it.'
    : 'Flash downloaded the Keyword Planner file, but its columns aren’t in English, so Flash can’t read them: Google Ads is set to another language. In Google Ads, open the gear icon → Preferences, set Display language to English, then try again.';
}
