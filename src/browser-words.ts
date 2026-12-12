// Help written for Chrome, in the owner's browser's words (app 1.16.0): pure, so the server (src/browser-app.ts →
// forBrowser) and the dashboard (frontend/lib/browser.ts, every module screen) share it. On Edge: "Google Chrome" →
// "Microsoft Edge", "Chrome" → "Edge", chrome:// → edge://, google.com/chrome → microsoft.com/edge. Names that stay: the
// extension ("Claude in Chrome"), the store and its button ("Chrome Web Store", "Add to Chrome", which Edge shows too),
// Chrome's own user agent words and Claude Code's flag.
export type BrowserWords = { id: 'chrome' | 'edge'; name: string; short: string; scheme: string };

const KEEP = ['Claude in Chrome', 'Chrome Web Store', 'Add to Chrome', 'HeadlessChrome', 'claude --chrome', '--chrome'];

export function swapBrowserWords(text: string, b: BrowserWords | null | undefined): string {
  if (!b || b.id === 'chrome' || !text || !text.includes('hrome')) return text;
  let s = text;
  KEEP.forEach((k, i) => { s = s.split(k).join(`\u0000${i}\u0000`); });
  s = s.replace(/Google Chrome/g, b.name).replace(/google\.com\/chrome\/?/g, 'microsoft.com/edge').replace(/chrome:\/\//g, `${b.scheme}://`).replace(/\bChrome\b/g, b.short);
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => KEEP[Number(i)]);
}
