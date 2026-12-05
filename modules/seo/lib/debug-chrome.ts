// Debug Chrome: a separate Chrome with its own empty profile (never your logged-in one), started with remote debugging
// on 127.0.0.1 so plain code can open pages in it and read them over the DevTools protocol. Claude in Chrome isn't
// involved. It's how SEO & AEO asks Google, AI Mode and ChatGPT a question logged out, so answers aren't personalised.
import { cdp, chromePath, chromeProfile, sleep, type PageRead } from '../../../src/chrome.ts';
import { ENGINES } from './engines.ts';

export { chromePath };
export const PORT = Number(process.env.FF_DEBUG_CHROME_PORT || 9333);
export const { base: BASE, alive, launch, readPage } = chromeProfile(PORT, 'debug-chrome');

/** A page that answered but isn't the real thing: a bot check, a consent wall, a login wall. */
export function blocked(p: PageRead): string {
  const s = `${p.title}\n${p.text.slice(0, 1500)}`;
  if (/just a moment|verify you are human|unusual traffic|captcha|are you a robot/i.test(s)) return 'a bot check';
  if (/before you continue|consent\.google/i.test(s) || /consent\./.test(p.url)) return 'a cookie consent page';
  return '';
}

// ---------------------------------------------------------------- reading search and AI answers
// How each engine's page is read lives in engines.ts (selectors and small page scripts), so a redesign means editing
// that file, not this one. These never click through bot checks or consent walls: they report them and stop.

type Tab = Awaited<ReturnType<typeof cdp>>;
/** Open a tab on `url`, run `fn` with it, always close it. */
async function withTab<T>(url: string, fn: (c: Tab) => Promise<T>, timeoutMs = 25_000): Promise<T> {
  if (!(await alive())) throw new Error('Debug Chrome isn’t running. Start it from SEO & AEO → Setup.');
  const res = await fetch(`${BASE}/json/new?${encodeURI(url)}`, { method: 'PUT', signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error(`Debug Chrome couldn’t open a tab (${res.status}).`);
  const tab: any = await res.json();
  const c = await cdp(tab.webSocketDebuggerUrl);
  try {
    const t0 = Date.now();
    while (Date.now() - t0 < timeoutMs) { if ((await c.evaluate('document.readyState')) === 'complete') break; await sleep(400); }
    return await fn(c);
  } finally {
    c.close();
    await fetch(`${BASE}/json/close/${tab.id}`, { signal: AbortSignal.timeout(3000) }).catch(() => {});
  }
}
const parse = (v: unknown) => { try { return JSON.parse(String(v ?? '{}')); } catch { return {}; } };
async function check(c: Tab) {
  const p = parse(await c.evaluate(`JSON.stringify({ url: location.href, title: document.title, text: (document.body ? document.body.innerText : '').slice(0, 1500) })`));
  const b = blocked({ url: p.url ?? '', title: p.title ?? '', text: p.text ?? '', ms: 0 });
  if (b) throw new Error(`The page showed ${b} instead of results. Open debug Chrome and deal with it there once, then try again.`);
}

export type Serp = { query: string; results: { pos: number; url: string; domain: string; title: string }[]; ai: { text: string; links: string[] } | null; paa: string[]; url: string };
/** Google's results for a search, logged out, with the AI Overview when Google shows one. */
export async function googleSerp(query: string, o: { hl?: string; gl?: string } = {}): Promise<Serp> {
  const url = `https://www.google.com/search?q=${encodeURIComponent(query)}&hl=${o.hl ?? 'en'}&gl=${o.gl ?? 'us'}&num=20&pws=0`;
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
  if (!(await waitFor(c, box, 15_000))) throw new Error(`${engine} didn’t show its message box (it may want you to log in, or changed its page).`);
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
    if (!r.text) throw new Error('ChatGPT didn’t answer in time.');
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
