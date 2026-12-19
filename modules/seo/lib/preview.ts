// Seeing a website change before approving it (1.24.0), part 2: the pictures. For every page fix waiting in Ready for
// you, Flash builds the site with the draft in it in a private copy (preview-build.ts) and takes the page before and
// after, on a desktop and a phone, with what changed outlined; how it reads in Google; and whether the site still
// builds. Plain code and the owner's browser, hidden, with an empty profile: no Claude, nothing pushed, nothing public.
//
// A site that can't be built here (its host makes the pages, it needs private keys): the live page is opened instead and
// the new words are put in place of the old ones, marked "approximate". When that doesn't work either, the owner sees
// the text changes as before, and why there's no picture.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cdp, chromePath, sleep } from '../../../src/chrome.ts';
import { config } from '../../../src/config.ts';
import { mediaUrl, writeFile } from '../../../src/files.ts';
import * as store from '../../../src/store.ts';
import * as S from './store.ts';
import { draftKey, readable } from './readable.ts';
import { baseCopy, baseNow, Broken, buildDraft, CantBuild, draftCopy, keepCopies, openCompare, serveSite } from './preview-build.ts';

/** before / after: close up on what changed. Full: the whole page. */
export type Shot = { before?: string; after?: string; beforeFull?: string; afterFull?: string };
export type Google = { title: string; desc: string };
export type SitePreview = {
  /** The exact draft these pictures are of (draftKey): after an edit they're out of date. */
  key: string; at: string;
  /** ready: pictures. same: the page looks the same. broken: the site doesn't build with it. none: no pictures, and why. */
  status: 'ready' | 'same' | 'broken' | 'none';
  /** build: the real page, from a private copy. approx: the live page with the new words put in. */
  mode?: 'build' | 'approx';
  why?: string; desktop?: Shot; phone?: Shot; marks?: number; isNew?: boolean;
  /** There are changes further down the page than the close-up shows. */
  more?: boolean;
  /** A new page's words, to read without opening it. */
  text?: string;
  google?: { before: Google | null; after: Google } | null;
};

const VIEWS = { desktop: { w: 1280, h: 860, scale: 1, mobile: false, full: 9000 }, phone: { w: 390, h: 844, scale: 2, mobile: true, full: 7000 } } as const;
type View = keyof typeof VIEWS;
// The close-up: the changed part with a little around it, wide enough to see where on the page it is.
const NEAR = { desktop: { w: 760, h: 380, max: 560, top: 800, scale: 2 }, phone: { w: 390, h: 420, max: 560, top: 700, scale: 1 } } as const;
type Box = { x: number; y: number; w: number; h: number };
/** Where the close-up is cut: the first changed blocks that fit together, or the top of the page when none are marked.
 *  `above`: the text over the change, so the cut doesn't go through a line of it. */
export function closeUp(view: View, boxes: Box[], pageH: number, above: Box[] = []): Box {
  const v = VIEWS[view], n = NEAR[view], pad = 56;
  if (!boxes.length) return { x: 0, y: 0, w: v.w, h: n.top };
  const all = [...boxes].sort((a, b) => a.y - b.y), y0 = all[0].y;
  const seen = all.filter((b, i) => !i || b.y + b.h - y0 <= n.max - 2 * pad);
  const x0 = Math.min(...seen.map((b) => b.x)), x1 = Math.max(...seen.map((b) => b.x + b.w)), tall = Math.max(...seen.map((b) => b.y + b.h)) - y0;
  const w = Math.round(Math.min(v.w, Math.max(n.w, x1 - x0 + 2 * pad))), h = Math.round(Math.min(n.max, Math.max(n.h, tall + 2 * pad)));
  const put = (at: number, size: number, end: number) => Math.round(Math.max(0, Math.min(at, end - size)));
  let y = put(tall + 2 * pad > h ? y0 - pad : y0 - (h - tall) / 2, h, Math.max(pageH, h));
  const lowest = y0 + tall + 24 - h; // any higher and the change itself is cut off
  for (const b of [...above].sort((a, c) => c.y - a.y)) if (b.y < y && b.y + b.h > y && b.y - 14 >= lowest) y = Math.max(0, Math.round(b.y - 14));
  return { x: put((x0 + x1 - w) / 2, w, v.w), y, w, h };
}
// Visitor counters: a picture isn't a visit.
const COUNTERS = ['*google-analytics.com*', '*googletagmanager.com*', '*doubleclick.net*', '*facebook.net*', '*clarity.ms*', '*hotjar.com*', '*posthog.com*', '*plausible.io*', '*segment.com*', '*segment.io*', '*mixpanel.com*', '*amplitude.com*', '*_vercel/insights*', '*_vercel/speed-insights*', '*umami.is*'];

// ---------------------------------------------------------------- the hidden browser
type Tab = Awaited<ReturnType<typeof cdp>>;
async function withBrowser<T>(f: (tab: () => Promise<Tab>) => Promise<T>): Promise<T> {
  const bin = chromePath();
  if (!bin) throw new Error('Chrome isn’t installed, so there are no pictures.');
  const profile = mkdtempSync(join(tmpdir(), 'ff-shot-'));
  const p = spawn(bin, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--mute-audio', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--remote-debugging-port=0', '--remote-debugging-address=127.0.0.1', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
  p.on('error', () => {});
  const tabs: Tab[] = [];
  try {
    const file = join(profile, 'DevToolsActivePort');
    for (let i = 0; i < 100 && !(existsSync(file) && readFileSync(file, 'utf8').includes('\n')); i++) { if (p.exitCode !== null) break; await sleep(100); }
    if (!existsSync(file)) throw new Error('The hidden browser didn’t start.');
    const port = readFileSync(file, 'utf8').split('\n')[0];
    const v: any = await (await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(10_000) })).json();
    const all = await cdp(v.webSocketDebuggerUrl);
    tabs.push(all);
    return await f(async () => {
      // Each page in a window of its own: a tab behind another one is slowed down and doesn't draw.
      const t = await all.send('Target.createTarget', { url: 'about:blank', newWindow: true });
      const tab = await cdp(`ws://127.0.0.1:${port}/devtools/page/${t.result.targetId}`);
      tabs.push(tab);
      return tab;
    });
  } finally {
    for (const t of tabs) t.close();
    const gone = new Promise((ok) => { p.once('exit', ok); if (p.exitCode !== null) ok(0); });
    p.kill('SIGTERM');
    await Promise.race([gone, sleep(4000)]);
    p.kill('SIGKILL');
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* the system clears it */ }
  }
}

// Runs in the page. Everything that moves is put in its end state, and every piece of text gets a name to compare.
const SETTLE = `(async()=>{const s=document.createElement('style');s.textContent='*,*::before,*::after{animation-duration:.001s!important;animation-delay:0s!important;animation-iteration-count:1!important;transition-duration:0s!important;transition-delay:0s!important;scroll-behavior:auto!important;caret-color:transparent!important}';document.head.append(s);
const wait=ms=>new Promise(r=>setTimeout(r,ms));const end=Math.min(document.documentElement.scrollHeight,20000);for(let y=0;y<end;y+=innerHeight*.8){scrollTo(0,y);await wait(40)}scrollTo(0,0);
document.querySelectorAll('video').forEach(v=>{try{v.pause()}catch{}});await Promise.race([document.fonts.ready,wait(2000)]);await wait(250);return document.documentElement.scrollHeight})()`;
const COLLECT = `(()=>{const t=s=>s.replace(/\\s+/g,' ').trim();const skip='script,style,noscript,template,svg *,head *';const out=[];
for(const e of document.body.querySelectorAll('*')){if(e.matches(skip))continue;let k='';
if(e.tagName==='IMG')k='img|'+(e.getAttribute('src')||'');else if(e.tagName==='A'&&t(e.textContent))k='a|'+(e.getAttribute('href')||'')+'|'+t(e.textContent);
else if([...e.childNodes].some(n=>n.nodeType===3&&n.nodeValue.trim()))k='t|'+t(e.textContent);
if(k)out.push([e,k])}return out})()`;
const READ = `(()=>{window.__ff=${COLLECT};const d=document.querySelector('meta[name="description"]');return{keys:window.__ff.map(x=>x[1]),title:document.title,desc:d?d.content:'',status:performance.getEntriesByType('navigation')[0]?.responseStatus??0}})()`;
/** Outline what the other version doesn't have: the smallest blocks of text, opened if they're folded away. */
const MARK = (others: string[], color: string) => `(()=>{const o=new Set(${JSON.stringify(others).replace(/</g, '\\u003c')});const inl=new Set(['A','IMG','SPAN','B','STRONG','EM','I','SMALL','CODE','MARK','BUTTON','TIME','SUP','SUB']);
const ch=window.__ff.filter(x=>!o.has(x[1])).map(x=>x[0]);const big=ch.filter(e=>!inl.has(e.tagName));
const keep=[...big.filter(e=>!big.some(x=>x!==e&&e.contains(x))),...ch.filter(e=>inl.has(e.tagName)&&!big.some(x=>x.contains(e))&&!ch.some(x=>x!==e&&inl.has(x.tagName)&&x.contains(e)))];
for(const e of keep){let d=e.closest('details');while(d){d.open=true;d=d.parentElement&&d.parentElement.closest('details')}}
const seen=keep.filter(e=>{const r=e.getBoundingClientRect();return r.width>1&&r.height>1&&getComputedStyle(e).visibility!=='hidden'});
if(seen.length<=60)for(const e of seen){e.style.setProperty('outline','3px solid ${color}','important');e.style.setProperty('outline-offset','4px','important');e.style.setProperty('border-radius','4px')}
const boxes=seen.slice(0,60).map(e=>{const r=e.getBoundingClientRect();return{x:r.left+scrollX,y:r.top+scrollY,w:r.width,h:r.height}});
const y0=boxes.length?Math.min(...boxes.map(b=>b.y)):0;const above=window.__ff.map(x=>x[0].getBoundingClientRect()).map(r=>({x:r.left+scrollX,y:r.top+scrollY,w:r.width,h:r.height})).filter(b=>b.w>1&&b.h>1&&b.h<=220&&b.y+b.h<=y0+2&&b.y>y0-420);
return{n:seen.length,boxes,above,height:document.documentElement.scrollHeight}})()`;
/** The live page with the new words in place of the old ones. Returns how many changes found their place. */
const SWAP = (pairs: { a: string; b: string }[]) => `(()=>{const t=s=>s.replace(/\\s+/g,' ').trim();const ps=${JSON.stringify(pairs).replace(/</g, '\\u003c')};let n=0;
for(const p of ps){const els=[...document.body.querySelectorAll('*')].filter(e=>!e.matches('script,style,noscript,template')&&t(e.textContent).includes(p.a));const e=els.find(x=>!els.some(y=>y!==x&&x.contains(y)));
if(e){e.textContent=t(e.textContent).replace(p.a,()=>p.b);n++}}return n})()`;

type PageRead = { keys: string[]; title: string; desc: string; status: number };
async function load(tab: Tab, url: string, view: View): Promise<void> {
  const v = VIEWS[view];
  await tab.send('Page.enable'); await tab.send('Network.enable');
  await tab.send('Network.setBlockedURLs', { urls: [...COUNTERS, `*://localhost:${config.port}/*`, `*://127.0.0.1:${config.port}/*`] });
  await tab.send('Emulation.setDeviceMetricsOverride', { width: v.w, height: v.h, deviceScaleFactor: v.scale, mobile: v.mobile });
  await tab.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await tab.send('Page.navigate', { url });
  const t0 = Date.now();
  while (Date.now() - t0 < 20_000) { await sleep(200); if ((await tab.evaluate('location.href!=="about:blank"&&document.readyState').catch(() => '')) === 'complete') break; }
  // Settling scrolls the whole page, which can take longer than one message to Chrome may.
  await tab.evaluate(`void ${SETTLE}.then(()=>{window.__ffok=1},()=>{window.__ffok=1})`);
  for (let i = 0; i < 60 && !(await tab.evaluate('window.__ffok').catch(() => 0)); i++) await sleep(250);
}
/** The text of a page, without what changes by itself (a clock, a typing effect). */
async function read(tab: Tab): Promise<PageRead> {
  const a: PageRead = await tab.evaluate(READ);
  await sleep(500);
  const b: PageRead = await tab.evaluate(READ);
  if (!a?.keys || !b?.keys) throw new Error('The page couldn’t be read.');
  const was = new Set(a.keys);
  const moving = b.keys.filter((k) => !was.has(k));
  if (moving.length) await tab.evaluate(`(()=>{const m=new Set(${JSON.stringify(moving).replace(/</g, '\\u003c')});window.__ff=window.__ff.filter(x=>!m.has(x[1]))})()`);
  return { ...b, keys: [...new Set([...a.keys, ...b.keys])] };
}
async function shoot(tab: Tab, c: Box, scale = 1): Promise<Buffer | null> {
  try {
    const r = await tab.send('Page.captureScreenshot', { format: 'jpeg', quality: 78, captureBeyondViewport: true, clip: { x: c.x, y: c.y, width: c.w, height: c.h, scale } });
    return Buffer.from(r.result.data, 'base64');
  } catch { return null; }
}

/** Take both versions of one page at one size. */
async function pair(tab: () => Promise<Tab>, view: View, urls: { before: string | null; after: string }, swap?: { a: string; b: string }[]) {
  const A = await tab(), B = urls.before ? await tab() : null;
  await Promise.all([load(A, urls.after, view), B ? load(B, urls.before!, view) : null]);
  const swapped = swap ? Number(await A.evaluate(SWAP(swap))) : 0;
  const [a, b] = await Promise.all([read(A), B ? read(B) : null]);
  if (a.status >= 400) throw new CantBuild('This page isn’t in the copy Flash built.');
  const was = b && b.status < 400 ? b : null; // a page that isn't there yet has no before
  const ma: any = was ? await A.evaluate(MARK(was.keys, '#ff6a1a')) : { n: 0, height: await A.evaluate('document.documentElement.scrollHeight') };
  const mb: any = was ? await B!.evaluate(MARK(a.keys, '#8b8f9c')) : null;
  const v = VIEWS[view];
  const full = (m: any) => Math.min(v.full, Math.max(v.h, Number(m?.height) || v.h));
  // The change may sit a little higher or lower in one of them (a centred page moves): line the two up at the change,
  // so what's above it stays still when you switch.
  const [ba, bb]: Box[][] = [ma.boxes ?? [], mb?.boxes ?? []], first = (b: Box[]) => Math.min(...b.map((x) => x.y));
  const off = ba.length && bb.length && Math.abs(first(bb) - first(ba)) < 300 ? Math.round(first(bb) - first(ba)) : 0;
  const near = closeUp(view, [...ba, ...bb.map((b) => ({ ...b, y: b.y - off }))], Math.max(Number(ma.height) || 0, Number(mb?.height) || 0), ba.length ? ma.above : mb?.above);
  const nearB = { ...near, y: Math.max(0, near.y + off) };
  const more = ba.some((b) => b.y >= near.y + near.h) || bb.some((b) => b.y >= nearB.y + nearB.h);
  const text = was ? '' : String((await A.evaluate(`(document.querySelector('main')||document.body).innerText`).catch(() => '')) ?? '').replace(/\n{3,}/g, '\n\n').trim().slice(0, 30_000);
  const take = async (t: Tab, m: any, n: Box) => [await shoot(t, n, NEAR[view].scale), await shoot(t, { x: 0, y: 0, w: v.w, h: full(m) })];
  const [after, afterFull] = await take(A, ma, near), [before, beforeFull] = was ? await take(B!, mb, nearB) : [null, null];
  const shots = { after, afterFull, before, beforeFull };
  A.close(); B?.close();
  return { a, b: was, swapped, marks: (ma.n ?? 0) + (mb?.n ?? 0), more, text, shots };
}

// ---------------------------------------------------------------- one draft
const decode = (t: string) => t.replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos|nbsp);/gi, (_m, e: string) => { const x = e.toLowerCase(); return x[0] === '#' ? String.fromCodePoint(x[1] === 'x' ? parseInt(x.slice(2), 16) : Number(x.slice(1))) : ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' } as any)[x]; });
/** What Google shows, from a page's HTML. */
export function googleOf(html: string): Google {
  const meta = (html.match(/<meta\b[^>]*>/gi) ?? []).find((m) => /\bname\s*=\s*["']?description\b/i.test(m)) ?? '';
  const c = meta.match(/\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
  return { title: decode(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '').replace(/\s+/g, ' ').trim(), desc: decode(c?.[1] ?? c?.[2] ?? '').replace(/\s+/g, ' ').trim() };
}
/** A page without what only Google and AI read: two versions equal here look the same to visitors. */
export const visible = (html: string) => html.replace(/<title[^>]*>[\s\S]*?<\/title>/gi, '').replace(/<meta\b[^>]*>/gi, '').replace(/<link\b[^>]*\brel\s*=\s*["']?(canonical|alternate)\b[^>]*>/gi, '').replace(/<script\b[^>]*application\/ld\+json[^>]*>[\s\S]*?<\/script>/gi, '').replace(/\salt\s*=\s*("[^"]*"|'[^']*')/gi, '').replace(/\s+/g, ' ');
const htmlOf = async (url: string) => { const r = await fetch(url, { signal: AbortSignal.timeout(20_000) }); return r.ok ? r.text() : ''; };
const isPage = (path: string) => !/\.(xml|txt|json|md|rss|webmanifest)$/i.test(path);
const clean = (t: string) => t.replace(/\s+/g, ' ').trim();

/** Make the pictures for one draft and keep them on it. Returns what it found. */
export async function makePreview(bid: number, item: any, o: { signal?: AbortSignal; note?: (t: string) => void; again?: boolean } = {}): Promise<SitePreview> {
  const site = await S.getSite(bid);
  const key = draftKey(item), page = String(item.page || '/'), changes: any[] = item.changes ?? [];
  const isNew = changes.some((c) => c.create) && isPage(page);
  const base: Pick<SitePreview, 'key' | 'at' | 'isNew'> = { key, at: new Date().toISOString(), ...(isNew && { isNew }) };
  const save = (got: { view: View; r: Awaited<ReturnType<typeof pair>> }[], mode: 'build' | 'approx'): SitePreview => {
    const d = got.find((g) => g.view === 'desktop')!.r, out: SitePreview = { ...base, status: 'ready', mode, marks: d.marks, ...(d.more && { more: true }), ...(isNew && d.text && { text: d.text }) };
    const seen = isNew || !d.b || got.some((g) => g.r.marks > 0);
    // No words changed: the same picture to the last dot means nothing to see.
    if (!seen && got.every((g) => g.r.shots.afterFull && g.r.shots.beforeFull && g.r.shots.afterFull.equals(g.r.shots.beforeFull))) out.status = 'same';
    for (const { view, r } of got) {
      const s: Shot = {};
      for (const [k, b] of Object.entries(r.shots)) if (b) { const rel = `seo/previews/${item.id}/${view}-${k}.jpg`; writeFile(bid, rel, b); (s as any)[k] = `${mediaUrl(bid, rel)}?v=${key}`; }
      out[view] = s;
    }
    const g = { before: d.b ? { title: clean(d.b.title), desc: clean(d.b.desc) } : null, after: { title: clean(d.a.title), desc: clean(d.a.desc) } };
    out.google = !g.before || g.before.title !== g.after.title || g.before.desc !== g.after.desc ? g : null;
    return out;
  };
  const both = (urls: { before: string | null; after: string }, swap?: { a: string; b: string }[]) => withBrowser(async (tab) => {
    const got = [];
    for (const view of ['desktop', 'phone'] as View[]) { o.signal?.throwIfAborted(); got.push({ view, r: await pair(tab, view, urls, swap) }); }
    return got;
  });

  let why = '';
  try {
    if (!site.folder) throw new CantBuild('The website’s code isn’t on this computer.');
    const now = await baseCopy(bid, site.folder, o);
    o.note?.(`Building your site with the change to ${page}`);
    const draft = await buildDraft(bid, now, item.id, changes, o.signal);
    if (!isPage(page)) return { ...base, status: 'same', mode: 'build', why: 'This file is for Google and AI, so there’s nothing to see on a page. Your site still builds with it.' };
    const [a, b] = [await serveSite(bid, draft), isNew ? null : await serveSite(bid, now.built)];
    // Only what Google and AI read changed (a title, a description, hidden labels): no pictures to compare.
    const [ha, hb] = [await htmlOf(`http://localhost:${a}${page}`), b ? await htmlOf(`http://localhost:${b}${page}`) : ''];
    if (ha && hb && visible(ha) === visible(hb)) {
      const g = { before: googleOf(hb), after: googleOf(ha) };
      return { ...base, status: 'same', mode: 'build', google: g.before.title !== g.after.title || g.before.desc !== g.after.desc ? g : null };
    }
    o.note?.(`Taking pictures of ${page}, before and after`);
    return save(await both({ before: b ? `http://localhost:${b}${page}` : null, after: `http://localhost:${a}${page}` }), 'build');
  } catch (e: any) {
    if (o.signal?.aborted) throw e;
    if (e instanceof Broken) return { ...base, status: 'broken', mode: 'build', why: e.message.slice(0, 600) };
    why = String(e?.message ?? e).slice(0, 400);
  }
  // Second best: the live page, with the new words put in.
  const none = (w: string): SitePreview => ({ ...base, status: 'none', why: w });
  if (isNew || !isPage(page) || !site.url) return none(why);
  const pairs = changes.map((c) => ({ a: clean(readable(c.before)), b: clean(readable(c.after)) })).filter((p) => p.a.length > 3 && p.b && p.a !== p.b);
  if (!pairs.length) return none(why);
  try {
    o.note?.(`Taking pictures of the live ${page} with the new words put in`);
    const url = new URL(page, site.url).toString();
    const got = await both({ before: url, after: url }, pairs);
    const g = got[0].r.b;
    const swapText = (t: string) => pairs.reduce((x, p) => (x.includes(p.a) ? x.replace(p.a, () => p.b) : x), clean(t));
    if (g) for (const { r } of got) { r.a.title = swapText(g.title); r.a.desc = swapText(g.desc); }
    const inGoogle = !!g && (clean(g.title) !== got[0].r.a.title || clean(g.desc) !== got[0].r.a.desc);
    if (!got[0].r.swapped && !inGoogle) return none(why);
    const p = save(got, 'approx');
    return { ...p, why, ...(!got[0].r.swapped && { status: 'same' as const }) };
  } catch (e: any) { if (o.signal?.aborted) throw e; return none(why); }
}

/** Website drafts waiting for the owner whose pictures aren't made yet, or are of an older version. */
export async function unpictured(bid: number): Promise<any[]> {
  return (await store.listItems(bid, 'ready')).filter((i: any) => i.tool === 'seo' && i.kind === 'fix' && i.changes?.length && i.sitePreview?.key !== draftKey(i));
}
const BROKEN = 'Your site doesn’t build with this change, so it wouldn’t go live. Ask for edits and Flash fixes it.';
/** Pictures for these drafts (or every one that needs them), one after the other. Each is saved as soon as it's made. */
export async function runPreviews(bid: number, ids: string[] | null, o: { signal?: AbortSignal; note?: (t: string) => void; again?: boolean } = {}) {
  const want = (ids ? (await Promise.all(ids.map((id) => store.getItem(bid, id)))).filter((i: any) => i?.status === 'ready' && i.kind === 'fix' && i.changes?.length) : await unpictured(bid)).slice(0, 12) as any[];
  const n = { ready: 0, same: 0, broken: 0, none: 0 };
  keepCopies(bid, (await store.listItems(bid, 'ready')).map((i: any) => i.id));
  for (const it of want) {
    const p = await makePreview(bid, it, o);
    n[p.status]++;
    o.again = false; // a site that couldn't be built is tried again once, not once a draft
    const now: any = await store.getItem(bid, it.id);
    if (!now || now.status !== 'ready' || draftKey(now) !== p.key) continue; // decided or edited meanwhile
    await store.patchItem(bid, it.id, { sitePreview: p, ...(p.status === 'broken' ? { warn: BROKEN } : now.warn === BROKEN ? { warn: null } : {}) });
  }
  const bits = [n.ready && `${n.ready} with pictures`, n.same && `${n.same} with nothing to see on the page`, n.broken && `${n.broken} that stop${n.broken === 1 ? 's' : ''} the site from building`, n.none && `${n.none} without pictures`].filter(Boolean);
  return { ...n, summary: want.length ? `Previewed ${want.length} website change${want.length === 1 ? '' : 's'}: ${bits.join(', ')}` : 'No website change needed a preview' };
}

/** "Open the page": the address of the private copy, or null when it has to be made first. */
export async function openPreview(bid: number, item: any): Promise<string | null> {
  const draft = draftCopy(bid, item.id);
  if (!draft || item.sitePreview?.key !== draftKey(item) || item.sitePreview?.mode !== 'build') return null;
  const now = item.sitePreview.isNew ? null : baseNow(bid);
  const port = await openCompare(`open:${bid}`, now ? await serveSite(bid, now.built) : null, await serveSite(bid, draft));
  return `http://localhost:${port}${String(item.page || '/')}`;
}
