// Which Google Ads account Keyword Planner is connected to (1.18.2). Plain code decides, always the same way; the agent
// (Claude in Chrome) only opens the address it's given and reports what it sees. Before, the decision was split with the
// agent: the owner's "Use Acme" never reached it, so Google's account list came back and the same question was asked
// again, forever. The owner's choice (`chosen`) is kept on the check until the account is connected.
import type { Check } from './store.ts';
import { ADS_SETUP_PHASES, adsSetupNote, adsSetupPhase } from './ads-setup.ts';
import { accountChoices, accountFromUrl, PLANNER_URL, readyPlanner, sameName, type AccountChoice, type Chosen, type PlannerAccount, type PlannerState } from './planner.ts';

/** "1234567890", "123 456 7890" or "Acme 123-456-7890" → 123-456-7890. */
export function customerIdOf(raw: unknown) {
  const m = String(raw ?? '').match(/(?<!\d)(\d{3})[-\s]?(\d{3})[-\s]?(\d{4})(?!\d)/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : undefined;
}
const cleanName = (raw: unknown) => String(raw ?? '').replace(/(?<!\d)\d{3}[-\s]?\d{3}[-\s]?\d{4}(?!\d)/, '').replace(/^[\s·|()-]+|[\s·|()-]+$/g, '').slice(0, 100);
const advertisers = (rows: AccountChoice[]) => rows.filter((row) => !row.manager);

/** The one row that is this account: by customer ID, else by a name only one row has. */
export function rowFor(rows: AccountChoice[], wanted: Chosen | undefined) {
  if (!wanted) return;
  if (wanted.customerId) return advertisers(rows).find((row) => row.id === wanted.customerId);
  const named = advertisers(rows).filter((row) => sameName(row.name, wanted.name));
  return named.length === 1 ? named[0] : undefined;
}

/** What the owner chose: a pasted link, a button, or the choice an earlier check couldn't finish. Nothing else counts. */
export function ownerChoice(o: { previous?: Check; saved?: PlannerAccount; choose?: string; url?: string }): Chosen | undefined {
  const rows = accountChoices(o.previous?.choices);
  if (o.url) {
    const link = accountFromUrl(o.url, '');
    if (!link) throw new Error('That link doesn’t say which Google Ads account it is. Open Keyword Planner in your account, then copy the whole address (it has “ocid=” in it).');
    return link;
  }
  if (o.choose === 'current') {
    const offered = o.previous?.offered as PlannerAccount | undefined;
    return offered && { ...offered, customerId: offered.customerId ?? rowFor(rows, { name: offered.name })?.id };
  }
  if (o.choose) {
    const row = advertisers(rows).find((x) => x.id === o.choose);
    return row && (o.saved?.customerId === row.id ? o.saved : { name: row.name, customerId: row.id });
  }
  return o.previous?.chosen as Chosen | undefined;
}

/** Is the open account the wanted one? `rows`: the accounts seen, so a name two accounts share never decides. */
export function isWanted(account: PlannerAccount, wanted: Chosen, rows: AccountChoice[] = []) {
  if (wanted.ocid) return account.ocid === wanted.ocid;
  if (account.customerId && wanted.customerId && account.customerId !== wanted.customerId) return false;
  if (account.name && wanted.name && !sameName(account.name, wanted.name)) return false;
  if (account.customerId && account.customerId === wanted.customerId) return true;
  return sameName(account.name, wanted.name) && advertisers(rows).filter((row) => sameName(row.name, wanted.name)).length <= 1;
}

export const labelOf = (x: { name?: string; customerId?: string } | undefined) => x?.name || x?.customerId || 'the account you chose';

/** Google showed its account list: ask, or say why the account the owner already chose didn't open. */
export function listState(choices: AccountChoice[], wanted?: Chosen, tab?: string): PlannerState {
  const state = { ok: false, phase: 'choose_account' as const, tab, choices };
  if (!advertisers(choices).length) return { ...state, note: 'Google shows no advertiser account Flash can choose here. Open Keyword Planner in your business’s account yourself, then paste its link under “Use an open Planner link”.' };
  if (!wanted) return { ...state, note: 'Which Google Ads account should Flash remember for this business?' };
  if (!wanted.name && !wanted.customerId) return { ...state, note: 'Google showed its account list instead of opening that link. Choose the account here.' };
  if (!rowFor(choices, wanted)) return { ...state, note: `${labelOf(wanted)} isn’t in the list Google shows. Chrome may be using another Google account: switch to the one that has it and try again, or choose an account here.` };
  return { ...state, note: `Google kept showing its account list instead of opening ${labelOf(wanted)}. Your choice is saved: try again, or open Keyword Planner in that account and paste its link below.` };
}

/** Keyword Planner is open: connected when it's the wanted account, otherwise the owner confirms it. */
export function openState(account: PlannerAccount, o: { business: string; wanted?: Chosen; choices?: AccountChoice[]; tab?: string }): PlannerState {
  const { wanted, choices = [], tab } = o;
  const customerId = account.customerId ?? rowFor(choices, { name: account.name })?.id;
  if (wanted ? isWanted(account, wanted, choices) : sameName(account.name, o.business)) {
    return readyPlanner({ ...account, name: account.name || wanted?.name || '', customerId: wanted?.customerId ?? customerId }, tab);
  }
  return { ok: false, phase: 'confirm_account', tab, choices, offered: { ...account, customerId },
    note: wanted ? `Keyword Planner opened for ${labelOf(account)}, not ${labelOf(wanted)}. Use it, or try again.`
      : `Keyword Planner is open for ${account.name || 'an Ads account'}. Confirm this account for your business.` };
}

// ---------------------------------------------------------------- Claude in Chrome
export const REPORT_STATUS = ['ready', 'choose_account', 'signed_out', 'needs_browser', 'no_ads_account', 'billing', 'suspended'];
const text = { type: 'string' };
const object = (properties: Record<string, unknown>) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
export const REPORT_SCHEMA = object({
  status: { type: 'string', enum: REPORT_STATUS }, page: text, tab: text, url: text, name: text, customerId: text,
  choices: { type: 'array', items: object({ id: text, name: text, manager: { type: 'boolean' } }) },
});
export type Report = { status: string; page: string; tab?: string; account?: PlannerAccount; choices: AccountChoice[] };

/** The agent's answer, checked. Undefined: not usable (not JSON, an unknown status, "ready" without the account's address). */
export function readReport(raw: unknown): Report | undefined {
  let x: any = raw;
  if (typeof raw === 'string') try { x = JSON.parse(raw); } catch { return; }
  if (!x || typeof x !== 'object' || !REPORT_STATUS.includes(x.status)) return;
  let account: PlannerAccount | undefined;
  try { account = accountFromUrl(x.url, cleanName(x.name), customerIdOf(x.customerId) ?? customerIdOf(x.name)); } catch { /* not Keyword Planner's address */ }
  if (x.status === 'ready' && !account) return;
  const choices = accountChoices((Array.isArray(x.choices) ? x.choices : []).map((row: any) => ({ ...row, id: customerIdOf(row?.id), name: cleanName(row?.name) })));
  return { status: x.status, page: String(x.page ?? '').slice(0, 300), account, choices, tab: /^\d+$/.test(String(x.tab ?? '')) ? String(x.tab) : undefined };
}

export type Look = { url: string; pick?: { id?: string; name: string } };

/** Connect Keyword Planner through Claude in Chrome. `look` opens an address and reports; at most two looks: the
 *  account's own address first, then Google's list with the exact row to click. `look` throws when Chrome itself fails. */
export async function connectPlanner(o: { business: string; saved?: PlannerAccount; chosen?: Chosen; choices?: AccountChoice[]; signal: AbortSignal;
  look: (at: Look) => Promise<unknown> }): Promise<PlannerState> {
  const wanted = o.chosen ?? o.saved;
  let seen = o.choices ?? [];
  const pickOf = (): Look['pick'] => {
    const row = rowFor(seen, wanted);
    return row ? { id: row.id, name: row.name } : wanted ? (wanted.customerId || wanted.name ? { id: wanted.customerId, name: wanted.name } : undefined) : { name: o.business };
  };
  const look = async (url: string) => {
    o.signal.throwIfAborted();
    const r = readReport(await o.look({ url, pick: pickOf() }));
    if (r?.choices.length) seen = r.choices;
    return r;
  };
  const settle = (r: Report): PlannerState => {
    const tab = r.tab;
    if (r.status === 'ready') return openState(r.account!, { business: o.business, wanted, choices: seen, tab });
    if (r.status === 'choose_account') return listState(r.choices, wanted, tab);
    if (r.status === 'signed_out') return { ok: false, phase: 'signed_out', tab, note: 'Sign in to Google in the Chrome tab I left open, then select Continue.' };
    // No Ads account, its payment page or a suspended account (1.14.0): the agent's status, else the page's own words.
    const setup = ADS_SETUP_PHASES.find((p) => p === r.status) ?? adsSetupPhase(r.page);
    if (setup) return { ok: false, phase: setup, tab, note: adsSetupNote(setup) };
    return { ok: false, phase: 'needs_browser', tab, note: 'Flash couldn’t reach Keyword Planner. Open Tools → Planning → Keyword Planner in your business’s Ads account, then paste its link under “Use an open Planner link”.' };
  };
  let r = await look(wanted?.url ?? PLANNER_URL);
  let state = r && settle(r);
  const again = !state || state.phase === 'needs_browser' || !!wanted && !state.ok &&
    (state.phase === 'confirm_account' || state.phase === 'choose_account' && !!rowFor(seen, wanted));
  if (again) {
    r = await look(PLANNER_URL) ?? r;
    state = r ? settle(r) : undefined;
  }
  if (!state) throw new Error('Flash opened Google Ads but couldn’t tell what the page showed. Try again, or paste your Keyword Planner link under “Use an open Planner link”.');
  return state;
}

/** What the agent is asked: open one address, at most click one named row, report. It never decides whose account it is. */
export function lookPrompt({ url, pick }: Look, data: string) {
  return `Report what Google Ads shows in the connected Chrome. You only report; FlashForward decides what it means.
1. Call tabs_context_mcp, open a new tab and navigate to exactly ${url}
2. Wait until the page has finished loading (it can redirect; give it up to 20 seconds).
3. If it shows a list of Google Ads accounts: read every row into "choices".${pick ? ` Then, only if exactly one row that isn't a manager account ${pick.id ? `has the customer ID ${pick.id}` : `is named exactly ${JSON.stringify(pick.name)}`}, click that row and wait for the page to load.` : ''} Never click any other row.
4. If it is an account's overview with a clearly labeled Keyword Planner link, open that link.
Only navigate, read, and click what is named above. Never enter credentials, and never click anything that changes campaigns, billing or account settings.
"status" is what the page shows at the end:
- ready: Keyword Planner, with "Discover new keywords" or "Get search volume and forecasts" visible
- choose_account: still the list of accounts
- signed_out: Google's sign-in page
- no_ads_account: no account to open ("New Google Ads account", "Welcome to Google Ads", a first campaign, "Switch to Expert Mode")
- billing: it asks for payment or billing details
- suspended: it says the account is suspended
- needs_browser: anything else
"url": the tab's full current address, with everything after the "?". "name" and "customerId": the open account's name and its 000-000-0000 ID as shown on the page or on the row you clicked. "choices": the rows you read, even if you clicked one (an empty list if there was no list). "tab": the tab's ID. "page": the page's visible heading and message, up to 300 characters, when it isn't ready. Use "" for anything you can't see; never guess.
For ready, choose_account and needs_browser, close the tab you opened after reading all of this. For the others leave it open: the owner continues there. Never close any other tab.
${data}`;
}
