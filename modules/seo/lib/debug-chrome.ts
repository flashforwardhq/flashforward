// Debug Chrome: a separate Chrome with its own empty profile (never your logged-in one), started with remote debugging
// on 127.0.0.1 so plain code can open pages in it and read them over the DevTools protocol. Claude in Chrome isn't
// involved. It's how SEO & AEO asks Google, AI Mode and ChatGPT a question logged out, so answers aren't personalised.
import { cdp, chromePath, chromeProfile, sleep, type PageRead } from '../../../src/chrome.ts';
import { ENGINES } from './engines.ts';

export { chromePath };
export const PORT = Number(process.env.FF_DEBUG_CHROME_PORT || 9333);
const profile = chromeProfile(PORT, 'debug-chrome');
export const { base: BASE, alive, launch, openTab, closeTab } = profile;
/** Open a page and read it (src/chrome.ts), read again when it landed on a page switch (our glitch, see `steady`). */
export async function readPage(url: string, o?: { settleMs?: number; timeoutMs?: number }): Promise<PageRead> {
  for (let i = 0; ; i++) {
    try { return await profile.readPage(url, o); }
    catch (e: any) { if (i >= 2 || !GLITCH.test(String(e?.message))) throw e; await sleep(1000); }
  }
}

/** A page that answered but isn't the real thing: a bot check, a consent wall, a login wall. */
/** Google's own refusal page: "403. That's an error. Your client does not have permission to get URL…" (SEO 1.16.1). */
export const FORBIDDEN_RE = /\b403\b[\s\S]{0,40}That[’']s an error|does not have permission to get URL|Error 403 \(Forbidden\)/i;
export function blocked(p: PageRead): string {
  const s = `${p.title}\n${p.text.slice(0, 1500)}`;
  if (FORBIDDEN_RE.test(s)) return 'Google’s “403 Forbidden” page';
  if (/just a moment|verify you are human|unusual traffic|captcha|are you a robot/i.test(s)) return 'a bot check';
  if (/before you continue|consent\.google/i.test(s) || /consent\./.test(p.url)) return 'a cookie consent page';
  if (/too many requests|rate limit|you(’|')ve reached (the|our) limit|try again later|unusual activity/i.test(s)) return 'a “too many requests” page';
  if (/(log ?in|sign ?in|sign ?up) to continue|log in or sign up to (continue|keep)/i.test(s)) return 'a login wall';
  return '';
}

/** Why an engine didn't answer (SEO 1.2.0): `blocked` (a bot check, a rate limit, a login wall: it's refusing us), or
 *  `timeout` (no answer in time, nothing refusing on the page). The AI check stops asking a site that blocks it. */
export class EngineError extends Error {
  readonly kind: 'blocked' | 'timeout';
  constructor(message: string, kind: 'blocked' | 'timeout') { super(message); this.kind = kind; }
}

// ---------------------------------------------------------------- reading search and AI answers
// How each engine's page is read lives in engines.ts (selectors and small page scripts), so a redesign means editing
// that file, not this one. These never click through bot checks or consent walls: they report them and stop.

type Tab = Awaited<ReturnType<typeof cdp>>;
// The last page a site refused us on (2026-12-12). Google lets a popular search like "what is seo" through while it
// sends the business's own searches to its robot page, so the robot task opens and re-checks this page, not a fixed one.
const lastBlocked: Partial<Record<'google' | 'chatgpt', string>> = {};
export const blockedUrl = (site: 'google' | 'chatgpt'): string | undefined => lastBlocked[site];
/** Remember the page a site refused us on (Google or ChatGPT, by its address). */
export const rememberBlocked = (url: string) => { lastBlocked[/chatgpt\.com/.test(url) ? 'chatgpt' : 'google'] = url; };
// Reading a page in the half second it switches to another (a redirect as the tab opens, the jump after Enter) fails
// with "Cannot find default execution context" or "Execution context was destroyed". That's the timing of our read,
// not the engine refusing (SEO 1.2.0): read again a moment later, a few times, before calling it an error.
export const GLITCH = /execution context|Cannot find context|Inspected target navigated/i;
export function steady(c: Tab): Tab {
  const evaluate = async (expression: string) => {
    for (let i = 0; ; i++) {
      try { return await c.evaluate(expression); }
      catch (e: any) { if (i >= 6 || !GLITCH.test(String(e?.message))) throw e; await sleep(400 + i * 300); }
    }
  };
  return { ...c, evaluate };
}
/** Open `url` in a window behind the owner's, run `fn` with it, always close it. */
async function withTab<T>(url: string, fn: (c: Tab) => Promise<T>, timeoutMs = 25_000): Promise<T> {
  if (!(await alive())) throw new Error('Debug Chrome isn’t running. Start it from SEO & AEO → Setup.');
  const tab = await profile.openTab(url); // in a window of its own, behind the owner's (app 1.3.0)
  const c = steady(tab.client);
  try {
    const t0 = Date.now();
    while (Date.now() - t0 < timeoutMs) { if ((await c.evaluate('document.readyState')) === 'complete') break; await sleep(400); }
    return await fn(c);
  } catch (e) {
    if (e instanceof EngineError && e.kind === 'blocked') rememberBlocked(url);
    throw e;
  } finally {
    await tab.close();
  }
}
const parse = (v: unknown) => { try { return JSON.parse(String(v ?? '{}')); } catch { return {}; } };
async function check(c: Tab) {
  const p = parse(await c.evaluate(`JSON.stringify({ url: location.href, title: document.title, text: (document.body ? document.body.innerText : '').slice(0, 1500) })`));
  const b = blocked({ url: p.url ?? '', title: p.title ?? '', text: p.text ?? '', ms: 0 });
  if (b) throw new EngineError(`The page showed ${b} instead of results.`, 'blocked');
}
/** Nothing came back in time: say whether the page is refusing us, or just showing something else (and what). */
async function noAnswer(c: Tab, engine: string, secs: number): Promise<never> {
  const p = parse(await c.evaluate(`JSON.stringify({ url: location.href, title: document.title, text: (document.body ? document.body.innerText : '').slice(-4000) })`).catch(() => '{}'));
  const b = blocked({ url: p.url ?? '', title: p.title ?? '', text: p.text ?? '', ms: 0 });
  if (b) throw new EngineError(`${engine} showed ${b}.`, 'blocked');
  const tail = String(p.text ?? '').replace(/\s+/g, ' ').trim().slice(-140);
  throw new EngineError(`${engine} didn’t answer within ${secs} s${tail ? ` (the page ended with: “${tail}”)` : ''}.`, 'timeout');
}

export type Serp = { query: string; results: { pos: number; url: string; domain: string; title: string }[]; ai: { text: string; links: string[] } | null; paa: string[]; url: string };
/** The address Flash reads a Google search at: the plain one a person would get (no `num=`, no `pws=0`). */
export const serpUrl = (query: string, o: { hl?: string; gl?: string } = {}) =>
  `https://www.google.com/search?q=${encodeURIComponent(query)}&hl=${o.hl ?? 'en'}&gl=${o.gl ?? 'us'}`;
/** Google's results for a search, logged out, with the AI Overview when Google shows one. */
export async function googleSerp(query: string, o: { hl?: string; gl?: string } = {}): Promise<Serp> {
  // No `num=` or `pws=0` (2026-12-12): Google sends a search carrying either one to its robot page (/sorry/), while the
  // same search without them opens normally. The robot task's window opens a plain search, so the owner saw no check.
  const url = serpUrl(query, o);
  return withTab(url, async (c) => {
    await sleep(2500);
    await check(c);
    // The AI Overview can load a moment after the results.
    let r: any = {};
    for (let i = 0; i < 6; i++) { r = parse(await c.evaluate(ENGINES.google.read)); if (r.ai || i >= 2) break; await sleep(1200); }
    const results = (r.results ?? []).map((x: any, i: number) => ({ pos: i + 1, url: x.url, domain: host(x.url), title: x.title }));
    return { query, results, ai: r.ai ?? null, paa: Array.isArray(r.paa) ? r.paa.map(String).slice(0, 12) : [], url };
  });
}
/** Type a question into an engine's box and send it with Enter, like a person would. */
async function ask(c: Tab, box: string, query: string, engine: string) {
  if (!(await waitFor(c, box, 15_000))) {
    await check(c);
    throw new EngineError(`${engine} didn’t show its message box (it may want you to log in, or changed its page).`, 'blocked');
  }
  await c.evaluate(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(box)})].find((e) => e.offsetParent) || document.querySelector(${JSON.stringify(box)}); b.focus(); return true; })()`);
  await c.send('Input.insertText', { text: query });
  await sleep(500);
  await c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
}
/** Google AI Mode's answer, logged out, with the sources it links. Logged out, AI Mode ignores a question in the address, so it's typed in. */
export async function googleAiMode(query: string) {
  return withTab(ENGINES.ai_mode.url, async (c) => {
    await sleep(1500);
    await check(c);
    await ask(c, ENGINES.ai_mode.box, query, 'AI Mode');
    await sleep(3000);
    const r = await settle(c, ENGINES.ai_mode.read, 60_000);
    if (!r.text) await noAnswer(c, 'AI Mode', 60);
    return { engine: 'ai_mode', query, text: r.text ?? '', links: r.links ?? [], items: r.items ?? [], url: ENGINES.ai_mode.url };
  }, 30_000);
}
/** ChatGPT's answer, logged out: types the question in, waits for the answer to finish, reads it and its sources. */
export async function chatgpt(query: string) {
  return withTab(ENGINES.chatgpt.url, async (c) => {
    await sleep(2500);
    await check(c);
    await ask(c, ENGINES.chatgpt.box, query, 'ChatGPT');
    const r = await settle(c, ENGINES.chatgpt.read, 90_000);
    if (!r.text) await noAnswer(c, 'ChatGPT', 90);
    return { engine: 'chatgpt', query, text: r.text, links: r.links ?? [], items: r.items ?? [], url: ENGINES.chatgpt.url };
  }, 30_000);
}

const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
async function waitFor(c: Tab, selector: string, ms: number) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (await c.evaluate(`!!document.querySelector(${JSON.stringify(selector)})`)) return true; await sleep(500); }
  return false;
}
/** Read the answer again and again until it stops changing for 3 seconds (it streams in), or time runs out. */
async function settle(c: Tab, read: string, ms: number): Promise<any> {
  const t0 = Date.now();
  let last = '', same = 0, r: any = {};
  while (Date.now() - t0 < ms) {
    await sleep(1000);
    r = parse(await c.evaluate(read));
    const now = `${r.text ?? ''}|${r.busy ? 1 : 0}`;
    if (r.text && !r.busy && now === last) { if (++same >= 3) return r; } else same = 0;
    last = now;
  }
  return r;
}
/** Open a page, wait, and run a script in it (for working out how to read a page that changed). */
export async function probe(url: string, expression: string, waitMs = 3000) {
  return withTab(url, async (c) => { await sleep(waitMs); return c.evaluate(expression); });
}
