// The owner's browser (app 1.16.0, owner's call 2026-12-12): Google Chrome or Microsoft Edge, chosen once in setup, and
// everything runs in it: Claude in Chrome (Claude Code), FlashForward's own browser (Codex, Antigravity), SEO's debug
// browser and the hidden one that draws slides. Both are Chromium: the same debugging protocol, the same extension
// (from the Chrome Web Store; Edge needs "Allow extensions from other stores"), and Claude Code links to both.
// Mac only. Saved in `settings.browser_app`; kept here in memory so the many plain (sync) callers can read it.
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { swapBrowserWords, type BrowserWords } from './browser-words.ts';

export type BrowserId = 'chrome' | 'edge';
export type BrowserApp = {
  id: BrowserId;
  /** "Google Chrome" / "Microsoft Edge": the app's name, as `open -a` and the Dock know it. */
  name: string;
  /** "Chrome" / "Edge": in sentences. */
  short: string;
  /** Where its program may be. */
  bins: string[];
  /** Its profiles folder (Local State, Default, Profile 1…). */
  dir: string;
  /** Its process name (pgrep -x). */
  process: string;
  /** Its own pages: chrome://extensions / edge://extensions. */
  scheme: 'chrome' | 'edge';
  download: string;
};

const app = (id: BrowserId): BrowserApp => id === 'edge'
  ? {
    id, name: 'Microsoft Edge', short: 'Edge', process: 'Microsoft Edge', scheme: 'edge', download: 'https://www.microsoft.com/edge',
    bins: ['/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', join(homedir(), 'Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge')],
    dir: join(homedir(), 'Library/Application Support/Microsoft Edge'),
  }
  : {
    id, name: 'Google Chrome', short: 'Chrome', process: 'Google Chrome', scheme: 'chrome', download: 'https://www.google.com/chrome/',
    bins: ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', join(homedir(), 'Applications/Google Chrome.app/Contents/MacOS/Google Chrome')],
    dir: join(homedir(), 'Library/Application Support/Google/Chrome'),
  };
export const BROWSERS: Record<BrowserId, BrowserApp> = { chrome: app('chrome'), edge: app('edge') };

/** Is it on this Mac? */
export const installed = (id: BrowserId) => BROWSERS[id].bins.some((p) => existsSync(p));
/** The browsers on this Mac, Chrome first. */
export const installedBrowsers = (): BrowserId[] => (['chrome', 'edge'] as BrowserId[]).filter(installed);

let chosen: BrowserId | null = null;
const valid = (x: unknown): x is BrowserId => x === 'chrome' || x === 'edge';

/** The owner's choice, if they made one (FF_BROWSER overrides it, for tests and scripts). */
export const chosenBrowser = (): BrowserId | null => (valid(process.env.FF_BROWSER) ? process.env.FF_BROWSER : chosen);
/** The browser everything runs in: the owner's choice; with none, Chrome when it's here, else Edge when it is, else
 *  Chrome (so the help says to get it). Existing setups keep Chrome. */
export function browserApp(): BrowserApp {
  const c = chosenBrowser();
  if (c) return BROWSERS[c];
  return BROWSERS[installed('chrome') || !installed('edge') ? 'chrome' : 'edge'];
}
/** The other one (where Claude in Chrome should be off, so Claude Code never picks it). */
export const otherBrowser = (): BrowserApp => BROWSERS[browserApp().id === 'edge' ? 'chrome' : 'edge'];

/** Read the saved choice (on start, and after it changes). */
export async function loadBrowserApp() {
  const { q } = await import('./db.ts');
  const [r] = await q(`SELECT value FROM settings WHERE key = 'browser_app'`).catch(() => [] as any[]);
  chosen = valid(r?.value?.id) ? r.value.id : null;
  return browserApp();
}
/** Save the owner's choice. */
export async function setBrowserApp(id: BrowserId) {
  if (!valid(id)) throw new Error('Choose Google Chrome or Microsoft Edge.');
  const { q } = await import('./db.ts');
  await q(`INSERT INTO settings (key, value) VALUES ('browser_app', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [JSON.stringify({ id, at: new Date().toISOString() })]);
  chosen = id;
  return browserApp();
}
/** For tests: forget the choice. */
export const resetBrowserApp = (id: BrowserId | null = null) => { chosen = id; };

/** Help written for Chrome, in the owner's browser's words (the swap is in src/browser-words.ts, shared with the
 *  dashboard). */
export function forBrowser(text: string, b: BrowserApp = browserApp()): string {
  return swapBrowserWords(text, b);
}
/** What the dashboard needs to say it the same way. */
export const browserWords = (b: BrowserApp = browserApp()): BrowserWords => ({ id: b.id, name: b.name, short: b.short, scheme: b.scheme });
