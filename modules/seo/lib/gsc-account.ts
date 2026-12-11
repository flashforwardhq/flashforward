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
Never sign in, never add an account, never sign out.`;
}

/** The owner-facing reason when no account Flash tried can see the property. */
export function noAccessMessage(host: string, tried: string[]) {
  if (!tried.length) return `The Google account in Chrome can’t see ${host} in Search Console. In Chrome, sign in to Google with the account that has ${host} in Search Console (or ask its owner to add you: Search Console → Settings → Users and permissions → Add user), then press Retry.`;
  const list = tried.length === 1 ? tried[0] : `${tried.slice(0, -1).join(', ')} and ${tried.at(-1)}`;
  return `I checked ${list} in Chrome: ${tried.length === 1 ? 'it can’t' : 'none of them can'} see ${host} in Search Console. Sign in to Search Console with the account that owns ${host}, open Settings → Users and permissions → Add user, and add ${tried.length === 1 ? 'that account' : 'one of these'} with Full permission. Or sign in to Google in Chrome with the owner account. Then press Retry.`;
}
