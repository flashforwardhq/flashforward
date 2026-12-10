// Why Flash couldn't use Chrome, in plain words with what to do (app 1.8.0, owner's call 2026-12-10). A customer got
// "Flash couldn't type and click… Check the Chrome setup steps" with no reason at every step: Claude Code finishes a run
// "successfully" even when Claude in Chrome isn't there, and the reason (the Chrome tool's own error, Claude's reply,
// Claude Code's report of the Chrome connection) was thrown away. Now brain.ts keeps it, and this turns it into one
// sentence and a fix. An error we don't recognise still shows its own words: an error is never empty. Mac only.
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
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
