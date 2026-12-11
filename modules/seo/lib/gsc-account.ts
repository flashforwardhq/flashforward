// Search Console as the right Google account (SEO 1.10.0, onboarding phase 5; owner's case 2026-12-11). One Chrome
// profile can be signed in to several Google accounts, and a Google link that names none opens the first one, so a
// property under the second account looked like "no access". Flash now tries each account signed in, keeps the email
// of the one that sees the site (seo_sites.gsc_account), and opens Search Console as it from then on: Google links name
// an account with authuser=<email> (or its number, 0 for the first, in the order they were signed in).

const EMAIL = /^[^\s@"'<>()]{1,64}@[^\s@"'<>()]{1,190}\.[a-z]{2,24}$/i;

/** An email Flash wrote back, or '' if it isn't one (what a page says is data: only an email shape is kept). */
export function cleanEmail(x: unknown): string {
  const s = String(x ?? '').trim().toLowerCase();
  return EMAIL.test(s) ? s : '';
}

/** The emails in a list Flash wrote back, each once, at most 10. */
export function cleanEmails(x: unknown): string[] {
  return [...new Set((Array.isArray(x) ? x : []).map(cleanEmail).filter(Boolean))].slice(0, 10);
}

/** The address opened as `account` (an email), or as it is when there's none. */
export function asAccount(url: string, account?: string): string {
  const a = cleanEmail(account);
  if (!a) return url;
  const u = new URL(url);
  u.searchParams.set('authuser', a);
  return u.toString();
}

/** What Flash is told about the accounts, for an agent run that must find the property (the export). */
export function findAccountSteps(account: string) {
  const a = cleanEmail(account);
  return `Which Google account: Chrome may be signed in to several Google accounts, and Search Console opens the first one unless the address names another with authuser.
${a ? `Start as ${a}: add &authuser=${encodeURIComponent(a)} to each address below. If that account isn't signed in any more, or it doesn't have the property, go on with the numbers.\n` : ''}An address without authuser is the first account, the same as &authuser=0. If the property isn't available or you don't have access, try the other accounts: the same addresses with &authuser=1, then &authuser=2, &authuser=3, &authuser=4 (each number is the next account signed in to this Chrome). Don't stop after the first account: always try at least &authuser=1.
Read which account each one is from the account button at the top right (its label has the email). Stop at the first account that has the property, or when a number shows the same email as the first account (Google opens the first account when there's no account with that number), Google's sign-in page or its account chooser: then there are no more accounts.
${a ? `Say whether ${a} was still signed in: false if its address showed Google's sign-in page, the account chooser, or another account's email.\n` : ''}Never sign in, never add an account, never sign out.`;
}

/** The owner-facing reason when no account Flash tried can see the property. Worded without "sign in" on purpose:
 *  it isn't a signed-out Google, so it mustn't raise the sign-in task (googleSignedOut). */
export function noAccessMessage(host: string, tried: string[]) {
  if (!tried.length) return `The Google account in Chrome can’t see ${host} in Search Console. Add the account that has ${host} in Search Console to Chrome (or ask its owner to add you: Search Console → Settings → Users and permissions → Add user), then press Retry.`;
  const list = tried.length === 1 ? tried[0] : `${tried.slice(0, -1).join(', ')} and ${tried.at(-1)}`;
  return `I checked ${list} in Chrome: ${tried.length === 1 ? 'it can’t' : 'none of them can'} see ${host} in Search Console. In Search Console, as the account that owns ${host}, open Settings → Users and permissions → Add user, and add ${tried.length === 1 ? 'that account' : 'one of these'} with Full permission. Or add the owner account to Chrome. Then press Retry.`;
}

// Signed out (onboarding phase 5, 2026-12-11): Google shows its sign-in page instead of Search Console. Three ways:
// never signed in to Google in that Chrome, signed out later (or Google asked again), or the remembered account was
// removed while others stayed. Flash never signs in: it says which account, and gives a Sign in to Google button.

/** Google's account chooser, then Search Console (as `account` when known): lists the accounts signed in and signed
 *  out, and "Use another account". The owner signs in there; Flash never does. */
export function signInUrl(account?: string) {
  return `https://accounts.google.com/AccountChooser?continue=${encodeURIComponent(asAccount('https://search.google.com/search-console', account))}`;
}

/** Why Search Console can't be read when Google is signed out: `gone` = the remembered account isn't signed in any more
 *  (others may be); otherwise no Google account is signed in at all. Both say "isn’t signed in" / "no longer signed
 *  in", which googleSignedOut and the dashboard read to offer Sign in to Google. */
export function signedOutMessage(host: string, account: string, gone: boolean) {
  const a = cleanEmail(account);
  if (gone && a) return `${a} is no longer signed in to Google in Chrome. That’s the account that has ${host} in Search Console. Press Sign in to Google, sign in as ${a} again, then press Retry.`;
  return `Google isn’t signed in, in Chrome, so Flash can’t open Search Console. Press Sign in to Google, sign in ${a ? `as ${a}` : `with the account that has ${host} in Search Console`}, then press Retry.`;
}

const SIGNED_OUT = /sign(ed)? in|log(ged)? ?in|logged out|signed out|choose an account|session expired/i;
/** Did a Google step fail because Google is signed out in Chrome? Not when it's Claude in Chrome or Claude Code that
 *  isn't signed in (the Chrome and agent tasks handle those), nor when an account is signed in but can't see the site. */
export function googleSignedOut(error: unknown) {
  const e = String(error ?? '');
  if (/Claude in Chrome|Claude Code|claude\.ai|\bCodex\b|Antigravity/i.test(e)) return false;
  if (/can’t see .+ in Search Console|can't see .+ in Search Console/.test(e)) return false;
  return SIGNED_OUT.test(e);
}
