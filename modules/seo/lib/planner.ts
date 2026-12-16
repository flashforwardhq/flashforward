import { agentChrome, cdp, sleep, type ChromeTab } from '../../../src/chrome.ts';
import type { Check } from './store.ts';
import { ADS_PAGE_PATTERNS, adsSetupNote, type AdsSetupPhase } from './ads-setup.ts';
import { signInBlockedMessage, SIGN_IN_BLOCKED_RE } from '../../../src/chrome-doctor.ts';
import { isWanted, listState, openState, rowFor } from './planner-account.ts';
import { savedAgent, defaultAgent } from '../../../src/agents.ts';

export const PLANNER_URL = 'https://ads.google.com/aw/keywordplanner/home';
export const ADS_ORIGIN = 'https://ads.google.com';
const SIGN_IN = 'https://accounts.google.com';
const PLANNER_PATH = '/aw/keywordplanner/';
const PICKER_PATH = '/nav/selectaccount';
const PICKER_URL = ADS_ORIGIN + PICKER_PATH;

export type AccountChoice = { id: string; name: string; manager?: boolean };
export type PlannerAccount = { name: string; url: string; ocid: string; customerId?: string };
/** The account the owner chose, kept on the check until it's connected (1.18.2, planner-account.ts). */
export type Chosen = { name: string; customerId?: string; ocid?: string; url?: string };
export type PlannerState = {
  ok: boolean;
  phase: 'ready' | 'choose_account' | 'confirm_account' | 'signed_out' | 'sign_in_blocked' | 'needs_browser' | AdsSetupPhase;
  note: string;
  tab?: string;
  choices?: AccountChoice[];
  offered?: PlannerAccount;
  account?: PlannerAccount;
  chosen?: Chosen;
};
type Page = { phase: PlannerState['phase'] | 'loading'; choices: AccountChoice[]; account?: PlannerAccount; overview?: string };
type Client = Awaited<ReturnType<typeof cdp>>;

export function plannerUrl(raw: unknown) {
  if (raw == null || raw === '') return PLANNER_URL;
  let url: URL;
  try { url = new URL(String(raw).trim()); } catch { throw new Error('Use the full link from your Keyword Planner tab.'); }
  if (url.origin !== ADS_ORIGIN || url.username || url.password || !url.pathname.startsWith(PLANNER_PATH)) {
    throw new Error('Use a link to Keyword Planner on ads.google.com.');
  }
  const normalized = new URL(PLANNER_URL);
  for (const [key, value] of url.searchParams) {
    if (['ocid', 'ascid', '__u', '__c', 'authuser'].includes(key) && /^\d{1,32}$/.test(value)) normalized.searchParams.set(key, value);
  }
  return normalized.href;
}

export function accountFromUrl(raw: unknown, name: string, customerId?: string): PlannerAccount | undefined {
  if (!raw) return;
  const url = plannerUrl(raw);
  const ocid = new URL(url).searchParams.get('ocid');
  if (ocid) return { name: name.trim().slice(0, 100), url, ocid, ...(customerId && { customerId }) };
}

export const sameName = (a: string, b: string) => !!a && !!b && a.trim().localeCompare(b.trim(), undefined, { sensitivity: 'base' }) === 0;
const unique = <T>(items: T[], key: (value: T) => string) => [...new Map(items.map((item) => [key(item), item])).values()];
const customer = /^\d{3}-\d{3}-\d{4}$/;

export function accountChoices(raw: unknown): AccountChoice[] {
  if (!Array.isArray(raw)) return [];
  return unique(raw.flatMap((row) => {
    if (!customer.test(row?.id) || typeof row?.name !== 'string' || !row.name.trim()) return [];
    return [{ id: row.id, name: row.name.trim().slice(0, 100), manager: row.manager === true }];
  }).slice(0, 50), (row) => row.id);
}

function allowedTab(tab: ChromeTab) {
  try {
    const url = new URL(tab.url);
    return url.origin === SIGN_IN || url.origin === ADS_ORIGIN &&
      (url.pathname.startsWith('/aw/') || url.pathname === PICKER_PATH || url.pathname === '/');
  } catch { return false; }
}

// No Ads account yet, its payment page or a suspended account (1.14.0, lib/ads-setup.ts): read from the page's text.
export const pageScript = String.raw`(() => {
  const setup = (text) => (` + JSON.stringify(ADS_PAGE_PATTERNS) + String.raw`).find(([, re]) => new RegExp(re, 'i').test(text))?.[0];
  // Google refusing to sign in to a controlled Chrome (1.14.0): the owner signs in with Flash's connection off.
  if (location.origin === 'https://accounts.google.com') return { phase: new RegExp(` + JSON.stringify(SIGN_IN_BLOCKED_RE) + String.raw`, 'i').test(document.body?.innerText || '') ? 'sign_in_blocked' : 'signed_out' };
  if (location.origin !== 'https://ads.google.com') return { phase: 'loading' };
  if (location.pathname === '/nav/selectaccount') {
    const choices = [...document.querySelectorAll('[role="menuitem"]')].filter(row => row.getClientRects().length).flatMap(row => {
      const text = (row.innerText || '').trim();
      const id = text.match(/\b\d{3}-\d{3}-\d{4}\b/)?.[0];
      const label = row.getAttribute('aria-label') || text;
      const name = text.split(/\r?\n/).map(line => line.trim()).find(line => line && line !== id && !/^(manager|MCC)$/i.test(line));
      return id && name ? [{ id, name, manager: /(^|\s)(Manager|MCC)(?=\s|$)/i.test(label.replace(name, '')) }] : [];
    });
    const none = !choices.length && setup(document.body?.innerText || '');
    if (none) return { phase: none, choices };
    return { phase: choices.length || /Select a Google Ads account/i.test(document.body?.innerText || '') ? 'choose_account' : 'loading', choices };
  }
  const ready = location.pathname.startsWith('/aw/keywordplanner/') &&
    /Discover new keywords|Get search volume and forecasts/i.test(document.body?.innerText || '');
  // An account's overview opens Keyword Planner first; only a page with no way there is read for setup.
  const overview = location.pathname === '/aw/overview' ? location.href : undefined;
  const stuck = !ready && !overview && setup(document.body?.innerText || '');
  if (stuck) return { phase: stuck };
  if (!ready) return { phase: 'loading', overview };
  const heading = document.title.match(/^Keyword Planner\s*[-–—]\s*(.*?)\s*[-–—]\s*Google Ads$/i);
  return { phase: 'ready', name: heading?.[1] || '', url: location.href };
})()`;

async function read(client: Client): Promise<Page> {
  const result = await client.evaluate(pageScript) ?? {};
  const account = result.phase === 'ready' ? accountFromUrl(result.url, result.name ?? '') : undefined;
  const overview = result.overview ? new URL(result.overview) : undefined;
  if (overview) overview.pathname = PLANNER_PATH + 'home';
  const route = overview && accountFromUrl(overview.href, '')?.url;
  return { phase: account || result.phase !== 'ready' ? result.phase ?? 'loading' : 'loading', account,
    overview: route, choices: accountChoices(result.choices) };
}

async function settle(client: Client, signal: AbortSignal, leavingPicker = false): Promise<Page> {
  let page = await read(client);
  for (let n = 0; n < 12 && (page.phase === 'loading' || (page.phase === 'choose_account' && (leavingPicker || !page.choices.length))); n++) {
    await sleep(700);
    signal.throwIfAborted();
    page = await read(client);
  }
  return page;
}

async function openFromOverview(client: Client, page: Page, signal: AbortSignal) {
  if (!page.overview) return page;
  await client.send('Page.navigate', { url: page.overview });
  return settle(client, signal);
}

async function pick(client: Client, choice: AccountChoice) {
  const point = await client.evaluate(String.raw`(() => {
    if (location.origin !== 'https://ads.google.com' || location.pathname !== '/nav/selectaccount') return;
    const id = ` + JSON.stringify(choice.id) + String.raw`;
    const rows = [...document.querySelectorAll('[role="menuitem"]')].filter(row =>
      row.getClientRects().length && (row.innerText || '').match(/\b\d{3}-\d{3}-\d{4}\b/)?.[0] === id);
    if (rows.length !== 1) return;
    const row = rows[0];
    row.scrollIntoView({ block: 'center' });
    const rect = row.getBoundingClientRect();
    const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
    if (row.contains(document.elementFromPoint(x, y))) return { x, y };
  })()`);
  if (!point) return false;
  await client.send('Input.dispatchMouseEvent', { ...point, type: 'mousePressed', button: 'left', clickCount: 1 });
  await client.send('Input.dispatchMouseEvent', { ...point, type: 'mouseReleased', button: 'left', clickCount: 1 });
  return true;
}

export function readyPlanner(account: PlannerAccount, tab?: string): PlannerState {
  const who = [account.name, account.customerId].filter(Boolean).join(' · ');
  return { ok: true, phase: 'ready', account, tab, note: who ? 'Connected to ' + who : 'Keyword Planner account verified.' };
}

function resolvePage(page: Page, business: string, tab: string, wanted?: Chosen, rows: AccountChoice[] = []): PlannerState {
  if (page.account) return openState(page.account, { business, wanted, choices: rows, tab });
  if (page.phase === 'choose_account') return listState(page.choices, wanted, tab);
  if (page.phase === 'signed_out') return { ok: false, phase: 'signed_out', tab, note: 'Sign in to Google in the Chrome tab I left open. I’ll check again when the page changes.' };
  if (page.phase === 'sign_in_blocked') return { ok: false, phase: 'sign_in_blocked', tab, note: signInBlockedMessage() };
  if (page.phase === 'no_ads_account' || page.phase === 'billing' || page.phase === 'suspended') return { ok: false, phase: page.phase, tab, note: adsSetupNote(page.phase) };
  return { ok: false, phase: 'needs_browser', tab, note: 'I left Google Ads open. Open Tools → Planning → Keyword Planner in the business’s Ads account, then continue.' };
}

export async function checkDedicatedPlanner(input: {
  business: string;
  previous?: Check;
  saved?: PlannerAccount;
  /** What the owner chose (planner-account.ts → ownerChoice), and whether they chose it just now. */
  chosen?: Chosen;
  justChose?: boolean;
  observe?: boolean;
  signal: AbortSignal;
}): Promise<(PlannerState & { context?: string }) | undefined> {
  const { business, previous, saved, chosen, justChose, observe, signal } = input;
  const wanted = chosen ?? saved;
  let rows = accountChoices(previous?.choices);
  if (!observe) await agentChrome.launch();
  else if (!await agentChrome.alive()) return;
  const tabs = (await agentChrome.listTabs()).filter(allowedTab);
  const pending = tabs.find((tab) => tab.id === previous?.tab);
  if (observe && !pending) return;

  if (!pending) {
    const hasRoute = (tab: ChromeTab) => {
      const url = new URL(tab.url);
      if (url.origin !== ADS_ORIGIN || !url.pathname.startsWith(PLANNER_PATH)) return false;
      return wanted ? !!wanted.ocid && url.searchParams.get('ocid') === wanted.ocid : sameName(tab.title.match(/^Keyword Planner\s*[-–—]\s*(.*?)\s*[-–—]\s*Google Ads$/i)?.[1] ?? '', business);
    };
    const candidateTabs = unique(tabs.filter(hasRoute), (tab) => new URL(tab.url).searchParams.get('ocid') ?? tab.id);
    if (candidateTabs.length === 1) {
      const tab = candidateTabs[0];
      const client = await cdp(tab.webSocketDebuggerUrl!);
      try {
        const page = await read(client);
        if (page.account) return resolvePage(page, business, tab.id, wanted, rows);
      } finally { client.close(); }
    }
  }

  const existing = pending ?? (!wanted?.url ? tabs.find((tab) => new URL(tab.url).pathname === PICKER_PATH) : undefined);
  const tab = existing ? { id: existing.id, client: await cdp(existing.webSocketDebuggerUrl!) } :
    await agentChrome.openTab(wanted?.url ?? PLANNER_URL);
  try {
    let page = observe ? await read(tab.client) : await settle(tab.client, signal);
    if (page.overview && (!observe || previous?.phase === 'signed_out' || previous?.phase === 'choose_account')) {
      page = await openFromOverview(tab.client, page, signal);
    }
    if (observe && (page.phase === 'loading' || page.phase === previous?.phase &&
        (page.phase !== 'choose_account' || JSON.stringify(page.choices) === JSON.stringify(previous?.choices)))) return;
    if (observe && previous?.phase === 'confirm_account' && page.account &&
        (previous.offered as PlannerAccount | undefined)?.ocid === page.account.ocid) return;
    // The owner just chose an account and this tab shows something else: go to that account (or Google's list).
    if (justChose && chosen && !observe && (page.account ? !isWanted(page.account, chosen, rows) : page.phase === 'loading')) {
      await tab.client.send('Page.navigate', { url: chosen.url ?? PICKER_URL });
      await sleep(700);
      page = await openFromOverview(tab.client, await settle(tab.client, signal), signal);
    }
    if (page.choices.length) rows = page.choices;
    if (page.phase === 'choose_account' && !observe) {
      const choice = rowFor(page.choices, wanted ?? { name: business });
      if (choice && await pick(tab.client, choice)) {
        await sleep(700);
        page = await settle(tab.client, signal, true);
        page = await openFromOverview(tab.client, page, signal);
        if (page.account && (!page.account.name || sameName(page.account.name, choice.name))) {
          return readyPlanner({ ...page.account, name: page.account.name || choice.name, customerId: choice.id }, tab.id);
        }
      }
    }
    // The owner picked an account themselves in the tab Flash left on Google's list: that is their choice.
    const inChrome = pending && !chosen && previous?.phase === 'choose_account' ? page.account : undefined;
    const next = resolvePage(page, business, tab.id, inChrome ?? wanted, rows);
    if (next.ok || observe) return next;
    // Never brought forward, not even on a check the owner started (the owner's rule of 2026-12-07: nothing a job does
    // changes their screen). The tab stays open; the Google setup task in Ready for you and Setup's Show open it.
    const context = next.phase === 'needs_browser' ? await tab.client.evaluate(`location.origin === 'https://ads.google.com'
      ? document.body?.innerText.slice(0, 1600) : ''`) : '';
    return { ...next, context };
  } finally { tab.client.close(); }
}

export async function showPlannerTab(id: unknown) {
  if (typeof id !== 'string') throw new Error('Start the Keyword Planner check first.');
  const tab = (await agentChrome.listTabs()).find((tab) => tab.id === id && allowedTab(tab));
  if (!tab) throw new Error('That Chrome tab was closed. Select Continue to reopen Keyword Planner.');
  const client = await cdp(tab.webSocketDebuggerUrl!);
  try { await client.send('Page.bringToFront'); } finally { client.close(); }
}

/** Which Chrome profile Keyword Planner was verified in: Claude in Chrome (the owner's own) or FlashForward's Chrome. */
export type PlannerProfile = 'dedicated' | 'claude';
export const plannerProfile = async (): Promise<PlannerProfile> => ((await savedAgent())?.id ?? defaultAgent()) === 'claude' ? 'claude' : 'dedicated';

/** The Google Ads account remembered for that profile, if Keyword Planner was connected there. */
export function rememberedPlanner(check: Check | undefined, profile: PlannerProfile) {
  const stored = (check?.remembered as Partial<Record<PlannerProfile, PlannerAccount>> | undefined)?.[profile];
  if (stored) return stored;
  // Adopt the account-specific link saved by an earlier version after a new verification.
  if (!check?.ok || check.profile || typeof check.url !== 'string') return;
  return accountFromUrl(check.url, typeof check.account === 'string' ? check.account : '');
}
