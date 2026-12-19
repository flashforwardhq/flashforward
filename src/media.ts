// Pictures for posts, made by FlashForward's own code (Claude only decides what to make):
//
//   makeImage     an AI picture from a prompt, optionally built around a real product photo, with the image
//                 model you connected (Google Gemini or OpenRouter). Billed to your own account.
//   renderSlide   a slide Claude designed as HTML → a 1080×1350 PNG (1080×1920 for a Reel), with headless Chrome. The page can't reach
//                 the network: it only sees the pictures and fonts placed next to it.
//   collectPhotos product photos from your own website → library/, so posts show what you really sell.
import { execFile } from 'node:child_process';
import { browserApp, otherBrowser } from './browser-app.ts';
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, extname, join } from 'node:path';
import { ROOT } from './config.ts';
import { secretOf, isOn, IMGBB } from './connectors.ts';
import { pathIn, writeFile, writeDoc, today } from './files.ts';
import { recordUse, PRICES } from './usage.ts';

export const W = 1080;
export const H = 1350;

// ---------------------------------------------------------------- AI pictures
const mimeOf = (file: string) => ({ '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' }[extname(file).toLowerCase()] ?? 'image/png');

/** Which image maker this business has connected, if any. */
export async function imageMaker(bid: number): Promise<'gemini' | 'openrouter' | null> {
  if (await isOn(bid, ['gemini'])) return 'gemini';
  if (await isOn(bid, ['openrouter'])) return 'openrouter';
  return null;
}

/**
 * Make one picture (4:5 unless `aspect` says, for an Instagram post). `refs` are photos inside the business folder to build it
 * around (a product photo, say). Returns the PNG/JPEG bytes. Throws a plain message on failure.
 */
export async function makeImage(bid: number, prompt: string, refs: string[] = [], signal?: AbortSignal, aspect = '4:5'): Promise<Buffer> {
  const maker = await imageMaker(bid);
  if (!maker) throw new Error('No image maker is connected.');
  const s = await secretOf(bid, maker);
  if (!s?.key) throw new Error(`${maker} is connected but has no key.`);
  const images = refs.slice(0, 3).map((r) => ({ mime: mimeOf(r), b64: readFileSync(pathIn(bid, r)).toString('base64') }));
  const timeout = AbortSignal.timeout(150_000);
  const sig = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const t0 = Date.now();

  if (maker === 'gemini') {
    const model = String(s.data?.model || 'gemini-2.5-flash-image');
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST', signal: sig,
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': s.key },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }, ...images.map((i) => ({ inline_data: { mime_type: i.mime, data: i.b64 } }))] }],
        generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: aspect } },
      }),
    });
    const body: any = await res.json().catch(() => ({}));
    const part = (body.candidates?.[0]?.content?.parts ?? []).find((p: any) => p.inlineData?.data || p.inline_data?.data);
    const data = part?.inlineData?.data ?? part?.inline_data?.data;
    // Gemini doesn't say what a call cost: a picture is priced from the price list, and a call with none isn't.
    const um = body.usageMetadata ?? {};
    void recordUse({ service: 'gemini', model, ok: res.ok && !!data, input: um.promptTokenCount, output: um.candidatesTokenCount, units: data ? 1 : 0, ms: Date.now() - t0,
      cost: data ? PRICES[model]?.usd ?? PRICES['gemini-2.5-flash-image'].usd : 0, costKind: 'estimated' });
    if (!res.ok) throw new Error(`Gemini: ${body?.error?.message ?? res.status}`);
    if (!data) throw new Error(`Gemini made no picture${body.candidates?.[0]?.finishReason ? ` (${body.candidates[0].finishReason})` : ''}.`);
    return Buffer.from(data, 'base64');
  }

  const model = String(s.data?.model || 'google/gemini-2.5-flash-image');
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST', signal: sig,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${s.key}`, 'X-Title': 'FlashForward' },
    body: JSON.stringify({
      model, modalities: ['image', 'text'], image_config: { aspect_ratio: aspect }, usage: { include: true },
      messages: [{ role: 'user', content: [{ type: 'text', text: prompt }, ...images.map((i) => ({ type: 'image_url', image_url: { url: `data:${i.mime};base64,${i.b64}` } }))] }],
    }),
  });
  const body: any = await res.json().catch(() => ({}));
  const url: string = body.choices?.[0]?.message?.images?.[0]?.image_url?.url ?? '';
  const m = url.match(/^data:[^;]+;base64,(.+)$/);
  // OpenRouter reports what the call cost (in its credits, which are US dollars).
  const u = body.usage ?? {};
  void recordUse({ service: 'openrouter', model, ok: res.ok && !!m, input: u.prompt_tokens, output: u.completion_tokens, units: m ? 1 : 0, ms: Date.now() - t0,
    cost: Number(u.cost ?? 0), costKind: u.cost != null ? 'reported' : 'estimated' });
  if (!res.ok) throw new Error(`OpenRouter: ${body?.error?.message ?? res.status}`);
  if (!m) throw new Error('OpenRouter made no picture.');
  return Buffer.from(m[1], 'base64');
}

// ---------------------------------------------------------------- slides (HTML → PNG)
// The owner's browser, hidden (app 1.16.0: Chrome or Edge, src/browser-app.ts); any Chromium will do for a picture, so
// the other one is used when the chosen one isn't here.
const chromeBin = () => process.env.FF_CHROME || [
  ...browserApp().bins, ...otherBrowser().bins,
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
].find((p) => existsSync(p)) || '';
export const canRender = () => !!chromeBin();
/** Why slides can't be drawn, in the owner's browser's words. */
export const noRenderMessage = (what = 'slides') => `${browserApp().name} isn’t installed, so FlashForward can’t draw ${what}. Install it, or set FF_CHROME to a Chrome or Edge.`;

const FONTS: [string, string, string, string][] = [
  ['Inter', 'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2', '100 900', 'normal'],
  ['Inter', 'node_modules/@fontsource-variable/inter/files/inter-latin-wght-italic.woff2', '100 900', 'italic'],
  ['Instrument Serif', 'node_modules/@fontsource/instrument-serif/files/instrument-serif-latin-400-normal.woff2', '400', 'normal'],
  ['Instrument Serif', 'node_modules/@fontsource/instrument-serif/files/instrument-serif-latin-400-italic.woff2', '400', 'italic'],
  ['JetBrains Mono', 'node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-600-normal.woff2', '600', 'normal'],
];
const fontFaces = FONTS.map(([name, file, weight, style]) =>
  `@font-face{font-family:'${name}';src:url('${basename(file)}') format('woff2');font-weight:${weight};font-style:${style}}`).join('');

/** The page a slide is drawn on: fixed size, local fonts, nothing else. */
export function slidePage(inner: string, w = W, h = H) {
  // Anything that would load from the web is removed; the renderer has no network anyway.
  const safe = inner.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<(link|meta|base|iframe|object|embed)\b[^>]*>/gi, '')
    .replace(/\b(src|href)\s*=\s*["']?\s*(https?:|\/\/)[^"'\s>]*["']?/gi, '').replace(/@import[^;]+;/gi, '');
  return `<!doctype html><html><head><meta charset="utf-8"><style>${fontFaces}
html,body{margin:0;padding:0;width:${w}px;height:${h}px;overflow:hidden}*{box-sizing:border-box}
body{font-family:Inter,-apple-system,Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased}</style></head><body>${safe}</body></html>`;
}

function chrome(args: string[], timeout = 45_000): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(chromeBin(), args, { timeout }, (err) => (err ? reject(new Error(`${browserApp().short} couldn’t draw the slide: ${err.message.split('\n')[0]}`)) : resolve()));
  });
}

/**
 * Draw slides. Each slide is HTML for a 1080×1350 page (or `size`, e.g. 1080×1920 for a Reel's screens) that may use
 * the files in `assets` (relative names, like "photo-1.png"). Writes each PNG to `outRel(i)` inside the business folder.
 */
export async function renderSlides(bid: number, slides: string[], assets: string[], outRel: (i: number) => string, size: { w: number; h: number; transparent?: boolean } = { w: W, h: H }) {
  if (!chromeBin()) throw new Error(noRenderMessage());
  const dir = mkdtempSync(join(tmpdir(), 'ff-slide-'));
  try {
    for (const [, f] of FONTS) if (existsSync(join(ROOT, f))) copyFileSync(join(ROOT, f), join(dir, basename(f)));
    for (const a of assets) copyFileSync(pathIn(bid, a), join(dir, basename(a)));
    const out: string[] = [];
    for (let i = 0; i < slides.length; i++) {
      writeFileSync(join(dir, `s${i}.html`), slidePage(slides[i], size.w, size.h));
      const png = join(dir, `s${i}${extname(outRel(i)).toLowerCase() === '.jpg' ? '.jpg' : '.png'}`); // Chrome picks the format from the name
      await chrome(['--headless=new', '--disable-gpu', '--run-all-compositor-stages-before-draw', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
        '--force-device-scale-factor=1', `--window-size=${size.w},${size.h}`, `--user-data-dir=${join(dir, 'profile')}`,
        ...(size.transparent ? ['--default-background-color=00000000'] : []),
        // No network: file:// pages still load, everything else goes to a closed port.
        '--proxy-server=127.0.0.1:9', '--proxy-bypass-list=<-loopback>', '--virtual-time-budget=3000',
        `--screenshot=${png}`, `file://${join(dir, `s${i}.html`)}`]);
      if (!existsSync(png)) throw new Error('Chrome didn’t write the slide.');
      writeFile(bid, outRel(i), readFileSync(png));
      out.push(outRel(i));
    }
    return out;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** A slide as a JPEG (Instagram takes nothing else), drawn by Chrome from the PNG. Returns its path. */
export async function toJpeg(bid: number, rel: string, outRel: string) {
  if (/\.jpe?g$/i.test(rel)) return rel;
  const [out] = await renderSlides(bid, [`<img src="${basename(rel)}" style="display:block;width:${W}px;height:${H}px;object-fit:cover">`], [rel], () => outRel);
  return out;
}

/**
 * A screenshot of a web page (the business's own site), as a phone sees its first screen: 430×932 at 2× by default.
 * Unlike slides this loads from the web. Writes the PNG to `outRel` in the business folder and returns it.
 */
export async function screenshotPage(bid: number, url: string, outRel: string, size: { w: number; h: number; scale?: number } = { w: 430, h: 932, scale: 2 }) {
  if (!chromeBin()) throw new Error(noRenderMessage('a screenshot'));
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  const dir = mkdtempSync(join(tmpdir(), 'ff-shot-'));
  try {
    const png = join(dir, 'shot.png');
    await chrome(['--headless=new', '--disable-gpu', '--run-all-compositor-stages-before-draw', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
      `--force-device-scale-factor=${size.scale ?? 1}`, `--window-size=${size.w},${size.h}`, `--user-data-dir=${join(dir, 'profile')}`,
      '--virtual-time-budget=8000', `--screenshot=${png}`, url], 60_000);
    if (!existsSync(png)) throw new Error('Chrome didn’t take the screenshot.');
    writeFile(bid, outRel, readFileSync(png));
    return outRel;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Put a picture on the web for a while (ImgBB), so Instagram can fetch it. Returns its public address. */
export async function hostImage(key: string, bytes: Buffer, name: string, signal?: AbortSignal) {
  const form = new FormData();
  form.set('image', bytes.toString('base64'));
  form.set('name', name.replace(/[^\w.-]+/g, '-').slice(0, 60));
  const sig = signal ? AbortSignal.any([signal, AbortSignal.timeout(60_000)]) : AbortSignal.timeout(60_000);
  const res = await fetch(`${IMGBB}?expiration=3600&key=${encodeURIComponent(key)}`, { method: 'POST', body: form, signal: sig });
  const body: any = await res.json().catch(() => ({}));
  const url = body?.data?.image?.url ?? body?.data?.url;
  if (!res.ok || !url) throw new Error(`ImgBB: ${body?.error?.message ?? res.status}`);
  void recordUse({ service: 'imgbb', units: 1, costKind: 'free' });
  return String(url);
}

// ---------------------------------------------------------------- product photos from your website
export type Photo = { file: string; title: string; src: string };

const LIB = 'library/photos.json';
export function listPhotos(bid: number): Photo[] {
  try { return JSON.parse(readFileSync(pathIn(bid, LIB), 'utf8')); } catch { return []; }
}

async function get(url: string, as: 'text' | 'json' | 'buf', signal?: AbortSignal) {
  const res = await fetch(url, { signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(20_000)]) : AbortSignal.timeout(20_000), headers: { 'User-Agent': 'Mozilla/5.0 (FlashForward; +local)' }, redirect: 'follow' });
  if (!res.ok) throw new Error(`${res.status}`);
  if (as === 'json') return res.json();
  if (as === 'text') return res.text();
  return Buffer.from(await res.arrayBuffer());
}
const abs = (u: string, base: string) => { try { return new URL(u.startsWith('//') ? `https:${u}` : u, base).href; } catch { return ''; } };

/**
 * Find product photos on the business's own website and save up to `max` of them in library/.
 * Shopify stores answer /products.json; other sites give their pages' share pictures and large images.
 */
export async function collectPhotos(bid: number, site: string, max = 24, signal?: AbortSignal): Promise<Photo[]> {
  const base = /^https?:\/\//.test(site) ? site : `https://${site}`;
  const found: { url: string; title: string }[] = [];
  let reached = false; // the site answered at all (so "no photos" is true, not a network failure)
  try {
    const j: any = await get(new URL('/products.json?limit=60', base).href, 'json', signal);
    reached = true;
    for (const p of j.products ?? []) {
      const img = p.images?.[0]?.src;
      if (img) found.push({ url: `${img}${img.includes('?') ? '&' : '?'}width=1200`, title: String(p.title ?? '').slice(0, 90) });
    }
  } catch { /* not a Shopify store */ }
  if (found.length < 6) {
    const pages = [base];
    try {
      const home = String(await get(base, 'text', signal));
      reached = true;
      const links = [...home.matchAll(/href="([^"#]+)"/g)].map((m) => abs(m[1], base))
        .filter((u) => u.startsWith(new URL(base).origin) && /product|shop|collection|item|catalog/i.test(u));
      pages.push(...[...new Set(links)].slice(0, 8));
    } catch { /* keep the home page */ }
    for (const p of pages) {
      if (found.length >= max) break;
      try {
        const html = String(await get(p, 'text', signal));
        reached = true;
        const title = (html.match(/<meta[^>]+property="og:title"[^>]+content="([^"]+)"/i)?.[1] ?? html.match(/<title>([^<]+)/i)?.[1] ?? '').trim();
        const og = html.match(/<meta[^>]+property="og:image(?::secure_url)?"[^>]+content="([^"]+)"/i)?.[1];
        if (og) found.push({ url: abs(og, p), title });
        for (const m of html.matchAll(/<img[^>]+(?:data-src|src)="([^"]+\.(?:jpe?g|png|webp)[^"]*)"[^>]*?(?:alt="([^"]*)")?/gi)) {
          if (/logo|icon|sprite|badge|payment|flag/i.test(m[1])) continue;
          found.push({ url: abs(m[1], p), title: (m[2] || title).trim() });
        }
      } catch { /* next page */ }
    }
  }
  if (!reached) throw new Error(`Couldn’t reach ${new URL(base).hostname}. Check the internet connection; Flash tries again tomorrow.`);
  const seen = new Set<string>();
  const photos: Photo[] = [];
  for (const f of found) {
    if (photos.length >= max) break;
    const key = f.url.replace(/[?#].*$/, '');
    if (!f.url || seen.has(key)) continue;
    seen.add(key);
    try {
      const buf = await get(f.url, 'buf', signal) as Buffer;
      if (buf.length < 12_000) continue; // icons and thumbnails
      const ext = buf[0] === 0x89 ? '.png' : buf[0] === 0xff ? '.jpg' : buf.subarray(8, 12).toString() === 'WEBP' ? '.webp' : '';
      if (!ext) continue;
      const file = `library/photo-${photos.length + 1}${ext}`;
      writeFile(bid, file, buf);
      photos.push({ file, title: f.title || `Photo ${photos.length + 1}`, src: f.url });
    } catch { /* skip it */ }
  }
  // Old photos from an earlier collection that this one didn't overwrite.
  const keep = new Set(photos.map((p) => basename(p.file)));
  try { for (const f of readdirSync(pathIn(bid, 'library'))) if (/^photo-\d+\./.test(f) && !keep.has(f)) rmSync(pathIn(bid, `library/${f}`)); } catch { /* none */ }
  writeFile(bid, LIB, JSON.stringify(photos, null, 2));
  await writeDoc(bid, { module: 'social', kind: 'library', path: 'library/README.md', title: `Product photos from ${new URL(base).hostname}`,
    summary: `${photos.length} photos`, body: [`# Product photos`, '', `Collected from ${base} on ${today()}. Flash builds post pictures around these, so posts show what you really sell.`, '',
      ...photos.map((p) => `- \`${basename(p.file)}\` ${p.title} (${p.src})`)].join('\n') });
  return photos;
}
