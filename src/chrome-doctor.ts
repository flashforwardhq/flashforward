// Why Flash couldn't use Chrome, in plain words with what to do (app 1.8.0, owner's call 2026-12-10). A customer got
// "Flash couldn't type and click… Check the Chrome setup steps" with no reason at every step: Claude Code finishes a run
// "successfully" even when Claude in Chrome isn't there, and the reason (the Chrome tool's own error, Claude's reply,
// Claude Code's report of the Chrome connection) was thrown away. Now brain.ts keeps it, and this turns it into one
// sentence and a fix. An error we don't recognise still shows its own words: an error is never empty. Mac only.
import { execFile } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { chromePath } from './chrome.ts';
import { browserApp, otherBrowser, forBrowser } from './browser-app.ts';
import type { AgentId } from './agents.ts';

/** The owner's browser's profiles folder: Chrome's or Edge's (app 1.16.0). */
const browserDir = () => browserApp().dir;
/** "Chrome" or "Edge", in sentences. */
const B = () => browserApp().short;
export const CLAUDE_EXTENSION_ID = 'fcoeoabgfenejglbffodgkkbkcdhcgfn';
const EXTENSION_ID = CLAUDE_EXTENSION_ID;
/** The file `claude --chrome` writes so Chrome's extension can reach Claude Code (seen on macOS, Claude Code 2.1). */
const linkFile = (dir = browserDir()) => join(dir, 'NativeMessagingHosts', 'com.anthropic.claude_code_browser_extension.json');

/** The Chrome profiles that have Claude in Chrome installed (their folder names: Default, Profile 1…). */
function installedIn(root = browserDir()): string[] {
  if (!existsSync(root)) return [];
  const found: string[] = [];
  try { for (const p of readdirSync(root)) if (existsSync(join(root, p, 'Extensions', EXTENSION_ID))) found.push(p); } catch { /* unreadable */ }
  return found;
}
/** Claude in Chrome switched on in the OTHER browser too (app 1.16.0): Claude Code may then open Flash's tabs there. */
export function extensionInOther(): string[] { const root = otherBrowser().dir; return installedIn(root).filter((p) => extensionOn(p, root)); }
/** Is Claude in Chrome switched on in this profile? Chrome keeps why an extension is off in the profile's preferences
 *  (`disable_reasons`, app 1.14.0). When it can't tell, it counts as on. */
export function extensionOn(dir: string, root = browserDir()): boolean {
  for (const file of ['Secure Preferences', 'Preferences']) {
    try {
      const x = JSON.parse(readFileSync(join(root, dir, file), 'utf8'))?.extensions?.settings?.[EXTENSION_ID];
      if (!x) continue;
      const why = x.disable_reasons;
      return !(Array.isArray(why) ? why.length : Number(why) > 0) && x.state !== 0;
    } catch { /* unreadable: try the other file */ }
  }
  return true;
}
/** The profiles where Claude in Chrome is installed and switched on (their folder names: Default, Profile 1…). */
export function claudeExtension(): string[] { return installedIn().filter((p) => extensionOn(p)); }
/** Installed but switched off (app 1.14.0): Flash can't use it there until the owner switches it on. */
export function claudeExtensionOff(): string[] { return installedIn().filter((p) => !extensionOn(p)); }
/** Chrome's download settings in a profile (1.14.0): whether it asks where to save each file (a "Save as" window that
 *  nobody answers stops every export) and the folder it saves to (Flash reads that one, not always ~/Downloads). */
export function downloadPrefs(dir: string, root = browserDir()): { ask: boolean; folder: string } {
  try {
    const d = JSON.parse(readFileSync(join(root, dir, 'Preferences'), 'utf8'));
    return { ask: d?.download?.prompt_for_download === true, folder: typeof d?.download?.default_directory === 'string' ? d.download.default_directory : '' };
  } catch { return { ask: false, folder: '' }; }
}
/** Claude in Chrome's profiles, the open ones first: where the owner's Chrome downloads land. */
export function claudeProfiles(): string[] {
  const on = claudeExtension(), open = openProfiles();
  return [...on.filter((d) => open.includes(d)), ...on.filter((d) => !open.includes(d))];
}
/** The "Save as" window, said plainly, for the profiles that ask. */
export function saveAsMessage(profiles: string[], names = profileNames()) {
  return forBrowser(`Chrome asks where to save each download in ${list(profiles.map((d) => `“${names[d] ?? d}”`))}, so Flash’s downloads wait for a window nobody answers. ` +
    'In Chrome, open Settings → Downloads and switch off “Ask where to save each file before downloading”, then try again.');
}

/** Google refusing to sign in to a Chrome a program controls (1.14.0): "This browser or app may not be secure". Kept as
 *  a source string so the same pattern runs inside a page (SEO's Keyword Planner reader) and here. */
export const SIGN_IN_BLOCKED_RE = String.raw`(this )?browser or app may not be secure|couldn.t sign you in|try using a different browser`;
export const signInBlocked = (text: string) => new RegExp(SIGN_IN_BLOCKED_RE, 'i').test(text);
export const SIGN_IN_BLOCKED = 'Google refused to sign in there: it says the browser may not be secure, because Flash ' +
  'controls FlashForward’s Chrome. Press “Sign in without Flash’s connection”: FlashForward’s Chrome reopens as a normal ' +
  'Chrome window on Google’s sign-in. Sign in there, then quit that window (Chrome → Quit Google Chrome, with that window ' +
  'in front) and press Retry. The sign-in stays, and Flash uses it from then on.';
/** The same, in the owner's browser's words (app 1.16.0). */
export const signInBlockedMessage = () => forBrowser(SIGN_IN_BLOCKED);

/** The profiles Chrome has open, as it last wrote them (empty when it can't tell). */
export function openProfiles(root = browserDir()): string[] {
  try { const x = JSON.parse(readFileSync(join(root, 'Local State'), 'utf8'))?.profile?.last_active_profiles; return Array.isArray(x) ? x.filter((d) => typeof d === 'string') : []; }
  catch { return []; }
}
/** Has `claude --chrome` linked Claude Code to Chrome on this Mac? */
export const claudeLinked = () => existsSync(linkFile());

/** What a Chrome run gave back that can say why it failed (ThinkResult has these). */
export type ChromeOutcome = { error?: string; text?: string; chrome?: { status?: string; errors?: string[] } };
export type ChromeWhy = {
  code: 'no_chrome' | 'no_extension' | 'extension_off' | 'two_browsers' | 'not_linked' | 'not_connected' | 'extension_signed_out' | 'site_permission' | 'usage_limit' | 'agent_signed_out' | 'unknown';
  /** What's wrong, one sentence. */
  say: string;
  /** What to do. */
  fix: string;
  /** The words it came from (the Chrome tool's error, the agent's error or reply), short. Empty when nothing came back. */
  raw: string;
};

const short = (s: string, n = 220) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const DOWNLOAD = 'Download it from google.com/chrome and open it once (or choose the other browser in Settings → Agent and Chrome), then press Check Chrome again.';

/**
 * Why a Chrome run failed. What's on this Mac is looked at first (Chrome, the extension, the link), then the words that
 * came back. `local` stands in for the Mac's state in tests.
 */
export function explainChrome(r: ChromeOutcome, agent: AgentId, local: { chrome: boolean; extension: boolean; linked: boolean; off?: string[]; where?: string[] } =
  { chrome: !!chromePath(), extension: claudeExtension().length > 0, linked: claudeLinked(), off: claudeExtensionOff().map((d) => profileNames()[d] ?? d), where: claudeExtension().map((d) => profileNames()[d] ?? d) }): ChromeWhy {
  const words = [...(r.chrome?.errors ?? []), r.error ?? ''].map((x) => short(x)).filter(Boolean);
  const raw = short(words.join(' · ') || r.text || '');
  const all = `${words.join('\n')}\n${r.text ?? ''}`;
  const is = (code: ChromeWhy['code'], say: string, fix: string): ChromeWhy => ({ code, say: forBrowser(say), fix: forBrowser(fix), raw });
  // Claude Code itself, whatever the browser: these aren't Chrome's fault and a Chrome fix won't help.
  if (/usage limit|hit your ([\w-]+ )?limit|limit reached|limit will reset|resets? at \d|out of (extra )?usage|credit balance is too low/i.test(all))
    return is('usage_limit', `${agent === 'claude' ? 'Claude Code' : 'Your agent'} has reached its usage limit for now.`, 'Wait until it resets (the time is in the details), or change the plan, then press Check Chrome again.');
  if (/not logged in|please run \/login|invalid api key|authentication_error|oauth token (has )?expired/i.test(all))
    return is('agent_signed_out', `${agent === 'claude' ? 'Claude Code' : 'Your agent'} isn’t signed in.`, agent === 'claude' ? 'Open Terminal, run claude, type /login and sign in, then press Check Chrome again.' : 'Sign in to it in Terminal, then press Check Chrome again.');
  if (!local.chrome) return is('no_chrome', 'Google Chrome isn’t on this Mac.', DOWNLOAD);
  if (agent !== 'claude') return is('unknown', 'Flash couldn’t open a page, type and click in FlashForward’s Chrome window.', 'Close that Chrome window and press Check Chrome again. If it keeps happening, the details below say what came back.');
  if (!local.extension && local.off?.length) return is('extension_off', `Claude in Chrome is switched off in Chrome (in ${list(local.off.map((n) => `“${n}”`))}).`, 'Open Chrome there, open Manage extensions (the puzzle-piece icon), switch Claude on, then press Check Chrome again.');
  if (!local.extension) return is('no_extension', 'Claude in Chrome isn’t installed in Chrome on this Mac.', 'Install it from claude.com/chrome (Add to Chrome), click its icon in the toolbar and sign in with the same Claude account as Claude Code, then press Check Chrome again.');
  // Two browsers with the extension (1.16.0): Claude Code asks which, and nobody is there to answer.
  if (/multiple (chrome )?browsers are connected|several browsers are connected|none has been selected/i.test(all))
    return { code: 'two_browsers', say: `Claude in Chrome is switched on in two browsers, so Claude Code didn’t know which to use.`, fix: `Switch it off in ${otherBrowser().short} (Manage extensions), keep it in ${browserApp().short}, then press Check ${browserApp().short} again.`, raw };
  if (!local.linked) return is('not_linked', 'Claude Code isn’t linked to Chrome yet.', 'Open Terminal, run claude --chrome once and follow what it asks, then press Check Chrome again.');
  if (/(sign|log) ?in (to|with) (claude|your account)|not signed in|signed out|logged out|please (sign|log) in/i.test(all))
    return is('extension_signed_out', 'Claude in Chrome isn’t signed in.', 'Click the Claude icon in Chrome’s toolbar and sign in with the same Claude account as Claude Code, then press Check Chrome again.');
  if (/permission (to|for) (this|the) site|allow (claude|access) (on|to) (this|the) site|site (isn.t|is not) allowed|blocked by (the )?(extension|user) settings/i.test(all))
    return is('site_permission', 'Claude in Chrome asked for permission to use the page, and nobody was there to allow it.', 'Click the Claude icon in Chrome’s toolbar, allow it on all sites (or on localhost and the sites Flash uses), then press Check Chrome again.');
  if ((r.chrome?.status && r.chrome.status !== 'connected') || /not connected|isn.t connected|no (chrome )?(browser|extension) (is )?(connected|found|available)|couldn.t (connect|reach)|unable to connect|disconnected|native (messaging )?host|extension (is )?(not|isn.t) (running|responding|available)/i.test(all))
    return is('not_connected', 'Claude Code couldn’t reach Claude in Chrome.', `Open Google Chrome in ${local.where?.length ? `${local.where.length > 1 ? 'one of ' : ''}${list(local.where.map((n) => `“${n}”`))}, the profile${local.where.length > 1 ? 's' : ''} with Claude in Chrome` : 'the profile where Claude in Chrome is installed'}, check the Claude icon is in the toolbar and signed in, then press Check Chrome again.`);
  return is('unknown', 'Flash couldn’t use Chrome, for a reason it doesn’t recognise.', 'Open Chrome, check Claude in Chrome is signed in, and press Check Chrome again. If it keeps happening, the details below say what came back.');
}

/** One message for the owner: what's wrong, what to do, and the words it came from. Never empty. */
export function chromeMessage(w: ChromeWhy) {
  return `${w.say} ${w.fix}${w.raw ? ` (Details: “${w.raw}”)` : w.code === 'unknown' ? ' (Nothing came back from Chrome: it may not have opened at all.)' : ''}`;
}

// ---------------------------------------------------------------- the Chrome chain (app 1.10.0, onboarding phase 3)
// What Flash needs to work in Chrome, one link at a time, in order. The first broken link is what the owner fixes next,
// with a button where FlashForward can do it for them (open Chrome, open the extension's page). Every link but the last
// is plain code, free and instant; the last is the live check (an agent run), only when the owner presses it.

/** Chrome profile folders ("Profile 8") with the names the owner gave them ("Work"), as Chrome shows them. */
export function profileNames(root = browserDir()): Record<string, string> {
  try {
    const cache = JSON.parse(readFileSync(join(root, 'Local State'), 'utf8'))?.profile?.info_cache ?? {};
    return Object.fromEntries(Object.entries(cache).map(([dir, v]: [string, any]) => [dir, typeof v?.name === 'string' && v.name.trim() ? v.name.trim() : dir]));
  } catch { return {}; }
}
const otherNames = () => profileNames(otherBrowser().dir);
const run = (cmd: string, args: string[]) => promisify(execFile)(cmd, args, { timeout: 8000 }).then((r) => String(r.stdout)).catch(() => null);
/** Is Google Chrome open? Claude in Chrome only answers while it is. */
export const chromeRunning = async () => (await run('pgrep', ['-x', browserApp().process])) !== null;
let cliChrome: { at: number; ok: boolean } | null = null;
/** Does this Claude Code have Claude in Chrome (`--chrome`)? An old one doesn't. Asked once every 10 minutes. */
export async function claudeHasChrome() {
  if (cliChrome && Date.now() - cliChrome.at < 10 * 60_000) return cliChrome.ok;
  const help = await run('claude', ['--help']);
  cliChrome = { at: Date.now(), ok: help === null ? true : /--chrome\b/.test(help) }; // can't tell: don't block on it
  return cliChrome.ok;
}

export type ChainAction = 'download_chrome' | 'open_chrome' | 'open_extension' | 'open_other_extensions' | 'copy_link_command' | 'update_claude' | 'check';
export type ChainLink = { id: string; label: string; ok: boolean | null; say: string; fix: string; action?: ChainAction };
export type ChainState = { chrome: boolean; extension: string[]; linked: boolean; running: boolean; cliChrome: boolean; connected: boolean; names: Record<string, string>;
  /** 1.14.0: installed but switched off, and the profiles Chrome has open (empty: can't tell). */
  off?: string[]; open?: string[];
  /** 1.16.0: the owner's browser, and Claude in Chrome's profiles switched on in the other one (with its name). */
  browser?: { id: string; short: string; name: string }; other?: string[]; otherName?: string };

/** This Mac's state for the chain (tests pass their own). */
export async function chainState(connected: boolean): Promise<ChainState> {
  const [running, cli] = await Promise.all([chromeRunning(), claudeHasChrome()]);
  const b = browserApp(), o = otherBrowser();
  return { chrome: !!chromePath(), extension: claudeExtension(), linked: claudeLinked(), running, cliChrome: cli, connected, names: profileNames(), off: claudeExtensionOff(), open: openProfiles(),
    browser: { id: b.id, short: b.short, name: b.name }, other: extensionInOther().map((d) => otherNames()[d] ?? d), otherName: o.short };
}

const list = (xs: string[]) => xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`;

/**
 * The links, in order. `ok: null` is a link not looked at yet because one before it is broken. For Codex and
 * Antigravity Flash works in a Chrome window of FlashForward's own, so only Chrome and the live check matter.
 */
export function chromeChain(agent: AgentId, s: ChainState): ChainLink[] {
  const links: ChainLink[] = [];
  const chrome: ChainLink = s.chrome
    ? { id: 'chrome', label: 'Google Chrome is on this Mac', ok: true, say: 'Installed.', fix: '' }
    : { id: 'chrome', label: 'Google Chrome is on this Mac', ok: false, say: 'Google Chrome isn’t on this Mac.', fix: 'Download it, open it once (or choose the other browser above), then press Check again.', action: 'download_chrome' };
  links.push(chrome);
  if (agent === 'claude') {
    const where = s.extension.map((d) => `“${s.names[d] ?? d}”`);
    links.push(s.cliChrome
      ? { id: 'cli', label: 'Claude Code can use Chrome', ok: true, say: 'Yes.', fix: '' }
      : { id: 'cli', label: 'Claude Code can use Chrome', ok: false, say: 'This Claude Code is too old for Claude in Chrome.', fix: 'Open Terminal and run claude update, then press Check again.', action: 'update_claude' });
    links.push(s.extension.length
      ? { id: 'extension', label: 'Claude in Chrome is installed', ok: true, say: `In your Chrome profile${where.length > 1 ? 's' : ''} ${list(where)}.`, fix: where.length > 1 ? 'Flash uses whichever of these is open: keep one open and signed in.' : '' }
      : s.off?.length
      // Switched off (1.14.0): installed, but Chrome doesn't run it.
      ? { id: 'extension', label: 'Claude in Chrome is installed', ok: false, say: `Claude in Chrome is installed in ${list(s.off.map((d) => `“${s.names[d] ?? d}”`))}, but switched off.`, fix: 'Open Chrome there (the button opens its extensions page), switch Claude on, then press Check again.', action: 'open_chrome' }
      : { id: 'extension', label: 'Claude in Chrome is installed', ok: false, say: 'Claude in Chrome isn’t installed in Chrome.', fix: `${s.browser?.id === 'edge' ? 'First, in Edge open edge://extensions and switch on “Allow extensions from other stores” (bottom left). Then open' : 'Open'} its page in Chrome, press Add to Chrome, click its icon in the toolbar and sign in with the same Claude account as Claude Code. Then press Check again.`, action: 'open_extension' });
    // On in the other browser too (app 1.16.0): Claude Code then sees two browsers and, in a run nobody watches, picks
    // neither ("Multiple Chrome browsers are connected… none has been selected", seen with Chrome and Edge on one Mac).
    // One browser for everything, so it's switched off there.
    if (s.other?.length) links.push({ id: 'other', label: `Claude in Chrome is only in ${s.browser?.short ?? 'Chrome'}`, ok: false, say: `Claude in Chrome is also switched on in ${s.otherName ?? 'the other browser'} (${list(s.other.map((d) => `“${d}”`))}). With it on in two browsers, Claude Code won’t choose one, and every page Flash opens fails.`, fix: `Switch it off in ${s.otherName ?? 'the other browser'} (the button opens its extensions page), then press Check again.`, action: 'open_other_extensions' });
    else links.push({ id: 'other', label: `Claude in Chrome is only in ${s.browser?.short ?? 'Chrome'}`, ok: true, say: 'Yes.', fix: '' });
    links.push(s.linked
      ? { id: 'linked', label: 'Claude Code is linked to Chrome', ok: true, say: 'Yes.', fix: '' }
      : { id: 'linked', label: 'Claude Code is linked to Chrome', ok: false, say: 'Claude Code isn’t linked to Chrome yet.', fix: 'Open Terminal, run claude --chrome once and follow what it asks, then press Check again.', action: 'copy_link_command' });
    // Open, but in another profile (1.14.0): Claude in Chrome only answers from a profile it's in.
    const elsewhere = s.running && !!s.open?.length && !s.extension.some((d) => s.open!.includes(d));
    links.push(s.running && elsewhere
      ? { id: 'running', label: 'Chrome is open', ok: false, say: `Chrome is open in ${list(s.open!.map((d) => `“${s.names[d] ?? d}”`))}, but Claude in Chrome is in ${list(where)}.`, fix: `Open Chrome in ${where.length > 1 ? 'one of ' : ''}${list(where)} (the button does it, or use Chrome’s profile menu at the top right), then press Check again.`, action: 'open_chrome' }
      : s.running
      ? { id: 'running', label: 'Chrome is open', ok: true, say: 'Yes.', fix: '' }
      : { id: 'running', label: 'Chrome is open', ok: false, say: 'Chrome isn’t open, and Claude in Chrome only answers while it is.', fix: `Open Chrome${where.length ? ` in ${where.length > 1 ? 'one of ' : ''}${list(where)}` : ''}, then press Check again.`, action: 'open_chrome' });
  }
  links.push(s.connected
    ? { id: 'live', label: 'Flash can open a page, type and click', ok: true, say: 'Checked.', fix: '' }
    : { id: 'live', label: 'Flash can open a page, type and click', ok: false, say: 'Not checked yet.', fix: 'Press Check Chrome: Flash opens a test page in Chrome, types and clicks (about a minute).', action: 'check' });
  // Everything after the first broken link isn't looked at: fixing that one may change the rest.
  const first = links.findIndex((l) => !l.ok);
  // In the owner's browser's words; the "other" link is already written with both names (it names the other browser).
  const words = links.map((l) => l.id === 'other' ? l : ({ ...l, label: forBrowser(l.label), say: forBrowser(l.say), fix: forBrowser(l.fix) }));
  return first < 0 ? words : words.map((l, i) => i > first ? { ...l, ok: null, say: '', fix: '' } : l);
}
