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
import type { AgentId } from './agents.ts';

const CHROME_DIR = join(homedir(), 'Library/Application Support/Google/Chrome');
const EXTENSION_ID = 'fcoeoabgfenejglbffodgkkbkcdhcgfn';
/** The file `claude --chrome` writes so Chrome's extension can reach Claude Code (seen on macOS, Claude Code 2.1). */
const LINK_FILE = join(CHROME_DIR, 'NativeMessagingHosts', 'com.anthropic.claude_code_browser_extension.json');

/** The Chrome profiles that have Claude in Chrome installed (their folder names: Default, Profile 1…). */
export function claudeExtension(): string[] {
  if (!existsSync(CHROME_DIR)) return [];
  const found: string[] = [];
  try { for (const p of readdirSync(CHROME_DIR)) if (existsSync(join(CHROME_DIR, p, 'Extensions', EXTENSION_ID))) found.push(p); } catch { /* unreadable */ }
  return found;
}
/** Has `claude --chrome` linked Claude Code to Chrome on this Mac? */
export const claudeLinked = () => existsSync(LINK_FILE);

/** What a Chrome run gave back that can say why it failed (ThinkResult has these). */
export type ChromeOutcome = { error?: string; text?: string; chrome?: { status?: string; errors?: string[] } };
export type ChromeWhy = {
  code: 'no_chrome' | 'no_extension' | 'not_linked' | 'not_connected' | 'extension_signed_out' | 'site_permission' | 'usage_limit' | 'agent_signed_out' | 'unknown';
  /** What's wrong, one sentence. */
  say: string;
  /** What to do. */
  fix: string;
  /** The words it came from (the Chrome tool's error, the agent's error or reply), short. Empty when nothing came back. */
  raw: string;
};

const short = (s: string, n = 220) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const DOWNLOAD = 'Download it from google.com/chrome, open it once, then press Check Chrome again.';

/**
 * Why a Chrome run failed. What's on this Mac is looked at first (Chrome, the extension, the link), then the words that
 * came back. `local` stands in for the Mac's state in tests.
 */
export function explainChrome(r: ChromeOutcome, agent: AgentId, local = { chrome: !!chromePath(), extension: claudeExtension().length > 0, linked: claudeLinked() }): ChromeWhy {
  const words = [...(r.chrome?.errors ?? []), r.error ?? ''].map((x) => short(x)).filter(Boolean);
  const raw = short(words.join(' · ') || r.text || '');
  const all = `${words.join('\n')}\n${r.text ?? ''}`;
  const is = (code: ChromeWhy['code'], say: string, fix: string): ChromeWhy => ({ code, say, fix, raw });
  // Claude Code itself, whatever the browser: these aren't Chrome's fault and a Chrome fix won't help.
  if (/usage limit|limit reached|limit will reset|resets? at \d|out of (extra )?usage|credit balance is too low/i.test(all))
    return is('usage_limit', `${agent === 'claude' ? 'Claude Code' : 'Your agent'} has reached its usage limit for now.`, 'Wait until it resets (the time is in the details), or change the plan, then press Check Chrome again.');
  if (/not logged in|please run \/login|invalid api key|authentication_error|oauth token (has )?expired/i.test(all))
    return is('agent_signed_out', `${agent === 'claude' ? 'Claude Code' : 'Your agent'} isn’t signed in.`, agent === 'claude' ? 'Open Terminal, run claude, type /login and sign in, then press Check Chrome again.' : 'Sign in to it in Terminal, then press Check Chrome again.');
  if (!local.chrome) return is('no_chrome', 'Google Chrome isn’t on this Mac. FlashForward works in Chrome (not Edge or Safari).', DOWNLOAD);
  if (agent !== 'claude') return is('unknown', 'Flash couldn’t open a page, type and click in FlashForward’s Chrome window.', 'Close that Chrome window and press Check Chrome again. If it keeps happening, the details below say what came back.');
  if (!local.extension) return is('no_extension', 'Claude in Chrome isn’t installed in Chrome on this Mac.', 'Install it from claude.com/chrome (Add to Chrome), click its icon in the toolbar and sign in with the same Claude account as Claude Code, then press Check Chrome again.');
  if (!local.linked) return is('not_linked', 'Claude Code isn’t linked to Chrome yet.', 'Open Terminal, run claude --chrome once and follow what it asks, then press Check Chrome again.');
  if (/(sign|log) ?in (to|with) (claude|your account)|not signed in|signed out|logged out|please (sign|log) in/i.test(all))
    return is('extension_signed_out', 'Claude in Chrome isn’t signed in.', 'Click the Claude icon in Chrome’s toolbar and sign in with the same Claude account as Claude Code, then press Check Chrome again.');
  if (/permission (to|for) (this|the) site|allow (claude|access) (on|to) (this|the) site|site (isn.t|is not) allowed|blocked by (the )?(extension|user) settings/i.test(all))
    return is('site_permission', 'Claude in Chrome asked for permission to use the page, and nobody was there to allow it.', 'Click the Claude icon in Chrome’s toolbar, allow it on all sites (or on localhost and the sites Flash uses), then press Check Chrome again.');
  if ((r.chrome?.status && r.chrome.status !== 'connected') || /not connected|isn.t connected|no (chrome )?(browser|extension) (is )?(connected|found|available)|couldn.t (connect|reach)|unable to connect|disconnected|native (messaging )?host|extension (is )?(not|isn.t) (running|responding|available)/i.test(all))
    return is('not_connected', 'Claude Code couldn’t reach Claude in Chrome.', 'Open Google Chrome (the profile where Claude in Chrome is installed), check the Claude icon is in the toolbar and signed in, then press Check Chrome again.');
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
export function profileNames(): Record<string, string> {
  try {
    const cache = JSON.parse(readFileSync(join(CHROME_DIR, 'Local State'), 'utf8'))?.profile?.info_cache ?? {};
    return Object.fromEntries(Object.entries(cache).map(([dir, v]: [string, any]) => [dir, typeof v?.name === 'string' && v.name.trim() ? v.name.trim() : dir]));
  } catch { return {}; }
}
const run = (cmd: string, args: string[]) => promisify(execFile)(cmd, args, { timeout: 8000 }).then((r) => String(r.stdout)).catch(() => null);
/** Is Google Chrome open? Claude in Chrome only answers while it is. */
export const chromeRunning = async () => (await run('pgrep', ['-x', 'Google Chrome'])) !== null;
let cliChrome: { at: number; ok: boolean } | null = null;
/** Does this Claude Code have Claude in Chrome (`--chrome`)? An old one doesn't. Asked once every 10 minutes. */
export async function claudeHasChrome() {
  if (cliChrome && Date.now() - cliChrome.at < 10 * 60_000) return cliChrome.ok;
  const help = await run('claude', ['--help']);
  cliChrome = { at: Date.now(), ok: help === null ? true : /--chrome\b/.test(help) }; // can't tell: don't block on it
  return cliChrome.ok;
}

export type ChainAction = 'download_chrome' | 'open_chrome' | 'open_extension' | 'copy_link_command' | 'update_claude' | 'check';
export type ChainLink = { id: string; label: string; ok: boolean | null; say: string; fix: string; action?: ChainAction };
export type ChainState = { chrome: boolean; extension: string[]; linked: boolean; running: boolean; cliChrome: boolean; connected: boolean; names: Record<string, string> };

/** This Mac's state for the chain (tests pass their own). */
export async function chainState(connected: boolean): Promise<ChainState> {
  const [running, cli] = await Promise.all([chromeRunning(), claudeHasChrome()]);
  return { chrome: !!chromePath(), extension: claudeExtension(), linked: claudeLinked(), running, cliChrome: cli, connected, names: profileNames() };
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
    : { id: 'chrome', label: 'Google Chrome is on this Mac', ok: false, say: 'Google Chrome isn’t on this Mac. FlashForward works in Chrome (not Edge or Safari).', fix: 'Download it, open it once, then press Check again.', action: 'download_chrome' };
  links.push(chrome);
  if (agent === 'claude') {
    const where = s.extension.map((d) => `“${s.names[d] ?? d}”`);
    links.push(s.cliChrome
      ? { id: 'cli', label: 'Claude Code can use Chrome', ok: true, say: 'Yes.', fix: '' }
      : { id: 'cli', label: 'Claude Code can use Chrome', ok: false, say: 'This Claude Code is too old for Claude in Chrome.', fix: 'Open Terminal and run claude update, then press Check again.', action: 'update_claude' });
    links.push(s.extension.length
      ? { id: 'extension', label: 'Claude in Chrome is installed', ok: true, say: `In your Chrome profile${where.length > 1 ? 's' : ''} ${list(where)}.`, fix: where.length > 1 ? 'Flash uses whichever of these is open: keep one open and signed in.' : '' }
      : { id: 'extension', label: 'Claude in Chrome is installed', ok: false, say: 'Claude in Chrome isn’t installed in Chrome.', fix: 'Open its page in Chrome, press Add to Chrome, click its icon in the toolbar and sign in with the same Claude account as Claude Code. Then press Check again.', action: 'open_extension' });
    links.push(s.linked
      ? { id: 'linked', label: 'Claude Code is linked to Chrome', ok: true, say: 'Yes.', fix: '' }
      : { id: 'linked', label: 'Claude Code is linked to Chrome', ok: false, say: 'Claude Code isn’t linked to Chrome yet.', fix: 'Open Terminal, run claude --chrome once and follow what it asks, then press Check again.', action: 'copy_link_command' });
    links.push(s.running
      ? { id: 'running', label: 'Chrome is open', ok: true, say: 'Yes.', fix: '' }
      : { id: 'running', label: 'Chrome is open', ok: false, say: 'Chrome isn’t open, and Claude in Chrome only answers while it is.', fix: `Open Chrome${where.length ? ` in ${where.length > 1 ? 'one of ' : ''}${list(where)}` : ''}, then press Check again.`, action: 'open_chrome' });
  }
  links.push(s.connected
    ? { id: 'live', label: 'Flash can open a page, type and click', ok: true, say: 'Checked.', fix: '' }
    : { id: 'live', label: 'Flash can open a page, type and click', ok: false, say: 'Not checked yet.', fix: 'Press Check Chrome: Flash opens a test page in Chrome, types and clicks (about a minute).', action: 'check' });
  // Everything after the first broken link isn't looked at: fixing that one may change the rest.
  const first = links.findIndex((l) => !l.ok);
  return first < 0 ? links : links.map((l, i) => i > first ? { ...l, ok: null, say: '', fix: '' } : l);
}
