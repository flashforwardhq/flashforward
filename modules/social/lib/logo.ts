// The business's logo, for the brand mark on posts (kit.ts → brandMark, endSlide). One file in the library:
// library/brand-logo.<ext>, described by library/logo.json. Found on the website (structured data, the header's logo
// picture, the app icon), or uploaded by the owner, whose logo is never replaced by one found later.
// The logo is added on top of a drawn slide; it never goes through the image model (which garbles logos).
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync as writeTemp } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { FFMPEG } from './reel.ts';
import { pathIn, writeFile, readText, exists, today } from '../../../src/files.ts';

export const LOGO_JSON = 'library/logo.json';
/** `tone`: a light logo (white on transparent) sits on a dark chip, any other on a white one. `solid`: it fills its
 *  whole square with its own background (an app icon), so it's shown with rounded corners. */
export type Logo = { file: string; src: string; from: 'site' | 'you'; at: string; tone?: 'light' | 'dark'; solid?: boolean };
type Saved = Logo | { file: ''; src: ''; from: 'site'; at: string }; // looked, found none

const EXTS = ['.png', '.jpg', '.webp', '.svg'];

/** The logo in use, or null (none found or uploaded, or its file is gone). */
export function logoOf(bid: number): Logo | null {
  try {
    const l = JSON.parse(readText(bid, LOGO_JSON)) as Saved;
    return l.file && existsSync(pathIn(bid, l.file)) ? (l as Logo) : null;
  } catch { return null; }
}

/** When Flash last looked on the website ('' = never), so it doesn't look every day. */
export function lastLooked(bid: number): string {
  try { return exists(bid, LOGO_JSON) ? String(JSON.parse(readText(bid, LOGO_JSON)).at ?? '') : ''; } catch { return ''; }
}

/** What kind of picture these bytes are ('' when not one a slide can show). */
export function kindOf(buf: Buffer): '' | '.png' | '.jpg' | '.webp' | '.svg' {
  if (buf[0] === 0x89 && buf.subarray(1, 4).toString() === 'PNG') return '.png';
  if (buf[0] === 0xff && buf[1] === 0xd8) return '.jpg';
  if (buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP') return '.webp';
  let head = buf.subarray(0, 600).toString('utf8').trimStart();
  if (/^<\?xml/i.test(head)) {
    const end = head.indexOf('>');
    if (end < 0) return '';
    head = head.slice(end + 1).trimStart();
  }
  while (head.startsWith('<!--')) {
    const end = head.indexOf('-->');
    if (end < 0) return '';
    head = head.slice(end + 3).trimStart();
  }
  if (/^<!doctype\s+svg/i.test(head)) {
    const end = head.indexOf('>');
    if (end < 0) return '';
    head = head.slice(end + 1).trimStart();
  }
  if (/^<svg[\s>]/i.test(head)) return '.svg';
  return '';
}

/** A PNG's width and height from its header (null for other kinds). */
function pngSize(buf: Buffer) {
  return buf.length > 24 && kindOf(buf) === '.png' ? { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) } : null;
}

export function saveLogo(bid: number, buf: Buffer, src: string, from: 'site' | 'you', o: { solid?: boolean } = {}): Logo {
  const ext = kindOf(buf);
  if (!ext) throw new Error('Choose a PNG, JPEG, WebP or SVG picture.');
  for (const e of EXTS) if (e !== ext) rmSync(pathIn(bid, `library/brand-logo${e}`), { force: true });
  const logo: Logo = { file: `library/brand-logo${ext}`, src, from, at: today(), tone: toneOf(buf, src), ...(o.solid ? { solid: true } : {}) };
  writeFile(bid, logo.file, buf);
  writeFile(bid, LOGO_JSON, JSON.stringify(logo, null, 2));
  return logo;
}

export function removeLogo(bid: number) {
  for (const e of EXTS) rmSync(pathIn(bid, `library/brand-logo${e}`), { force: true });
  // Remember it was removed on purpose: Flash doesn't put a logo back from the website by itself.
  writeFile(bid, LOGO_JSON, JSON.stringify({ file: '', src: '', from: 'you', at: today() }, null, 2));
}

/** Was the last logo the owner's choice (uploaded, or removed)? Then Flash leaves it alone. */
export function ownersChoice(bid: number) {
  try { return JSON.parse(readText(bid, LOGO_JSON)).from === 'you'; } catch { return false; }
}

/** Forget that the owner removed the logo, so Flash may look on the website again (they asked it to). */
export function forgetLogoChoice(bid: number) { rmSync(pathIn(bid, LOGO_JSON), { force: true }); }

const abs = (raw: string, base: string) => { const u = raw.replace(/&amp;/g, '&').trim(); try { return new URL(u.startsWith('//') ? `https:${u}` : u, base).href; } catch { return ''; } };

// ---------------------------------------------------------------- light or dark
const lum = (r: number, g: number, b: number) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
const NAMED: Record<string, [number, number, number]> = { white: [255, 255, 255], black: [0, 0, 0], snow: [255, 250, 250], ivory: [255, 255, 240] };
function rgbOf(c: string): [number, number, number] | null {
  const s = c.trim().toLowerCase();
  if (NAMED[s]) return NAMED[s];
  let m = /^#([0-9a-f]{3})$/.exec(s);
  if (m) return [0, 1, 2].map((i) => parseInt(m![1][i] + m![1][i], 16)) as any;
  m = /^#([0-9a-f]{6})/.exec(s);
  if (m) return [0, 2, 4].map((i) => parseInt(m![1].slice(i, i + 2), 16)) as any;
  m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/.exec(s);
  return m ? [+m[1], +m[2], +m[3]] : null;
}

/** The average lightness (0–1) of a PNG's visible pixels, or null when it can't be read (8-bit, not interlaced only). */
export function pngLightness(buf: Buffer): number | null {
  try {
    if (kindOf(buf) !== '.png') return null;
    let o = 8, w = 0, h = 0, depth = 0, type = 0, interlace = 0;
    const idat: Buffer[] = []; let plte: Buffer | null = null; let trns: Buffer | null = null;
    while (o + 8 <= buf.length) {
      const len = buf.readUInt32BE(o); const t = buf.subarray(o + 4, o + 8).toString(); const d = buf.subarray(o + 8, o + 8 + len);
      if (t === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); depth = d[8]; type = d[9]; interlace = d[12]; }
      else if (t === 'PLTE') plte = d; else if (t === 'tRNS') trns = d; else if (t === 'IDAT') idat.push(d); else if (t === 'IEND') break;
      o += 12 + len;
    }
    const ch = ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 } as Record<number, number>)[type];
    if (depth !== 8 || interlace || !ch || !w || !h || w * h > 16e6) return null;
    const raw = inflateSync(Buffer.concat(idat));
    const stride = w * ch; const px = Buffer.alloc(stride * h);
    for (let y = 0; y < h; y++) {
      const f = raw[y * (stride + 1)]; const src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
      for (let x = 0; x < stride; x++) {
        const a = x >= ch ? px[y * stride + x - ch] : 0; const b = y ? px[(y - 1) * stride + x] : 0; const c = x >= ch && y ? px[(y - 1) * stride + x - ch] : 0;
        const p = a + b - c; const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        const pred = f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : f === 4 ? (pa <= pb && pa <= pc ? a : pb <= pc ? b : c) : 0;
        px[y * stride + x] = (src[x] + pred) & 255;
      }
    }
    let sum = 0, n = 0;
    const step = Math.max(1, Math.floor((w * h) / 40000));
    for (let i = 0; i < w * h; i += step) {
      const q = i * ch; let r: number, g: number, b: number, al = 255;
      if (type === 3) { const k = px[q]; if (!plte || k * 3 + 2 >= plte.length) continue; r = plte[k * 3]; g = plte[k * 3 + 1]; b = plte[k * 3 + 2]; al = trns && k < trns.length ? trns[k] : 255; }
      else if (type === 0 || type === 4) { r = g = b = px[q]; if (type === 4) al = px[q + 1]; }
      else { r = px[q]; g = px[q + 1]; b = px[q + 2]; if (type === 6) al = px[q + 3]; }
      if (al < 128) continue;
      sum += lum(r, g, b); n++;
    }
    // A logo with no see-through pixels carries its own background: it reads on a white chip either way.
    if (n > (w * h) / step * 0.97) return 0.5;
    return n ? sum / n : null;
  } catch { return null; }
}

/** Light (needs a dark chip) or dark, from the picture itself, else from its name ("logo-white.png"). */
export function toneOf(buf: Buffer, src = ''): 'light' | 'dark' {
  const kind = kindOf(buf);
  let l: number | null = null;
  if (kind === '.png') l = pngLightness(buf);
  else if (kind === '.svg') {
    const svg = buf.toString('utf8');
    const cols = [...svg.matchAll(/\b(?:fill|stroke|stop-color)\s*[:=]\s*["']?\s*(#[0-9a-f]{3,8}|rgba?\([^)]*\)|white|black|snow|ivory)/gi)].map((m) => rgbOf(m[1])).filter(Boolean) as [number, number, number][];
    l = cols.length ? cols.reduce((a, c) => a + lum(...c), 0) / cols.length : 0; // no colour = black
  }
  if (l == null) return /white|light|inverse|negative|reverse/i.test(src) ? 'light' : 'dark';
  return l > 0.82 ? 'light' : 'dark';
}
const attr = (tag: string, name: string) => tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'))?.slice(1).find((x) => x != null) ?? '';

/**
 * Where a page's logo may be, best first: the logo in its structured data (schema.org Organization), a picture
 * marked as the logo (its file name, class, id or alt), the app icons (apple-touch-icon, large icons, SVG icons).
 * Favicons (.ico) are too small for a post.
 */
export function logoCandidates(html: string, base: string): string[] {
  const out: string[] = [];
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const walk = (x: any): void => {
        if (!x || typeof x !== 'object') return;
        if (Array.isArray(x)) { x.forEach(walk); return; }
        const l = x.logo;
        if (typeof l === 'string') out.push(abs(l, base));
        else if (l && typeof l === 'object') out.push(abs(String(l.url ?? l.contentUrl ?? ''), base));
        for (const k of ['@graph', 'publisher', 'brand', 'organization']) walk(x[k]);
      };
      walk(JSON.parse(m[1].trim()));
    } catch { /* not JSON */ }
  }
  for (const m of html.matchAll(/<img\b[^>]*>/gi)) {
    const t = m[0];
    const src = attr(t, 'src') || attr(t, 'data-src') || (attr(t, 'srcset').split(/[\s,]+/)[0] ?? '');
    if (!src || src.startsWith('data:')) continue;
    if (/logo/i.test(`${src} ${attr(t, 'class')} ${attr(t, 'id')} ${attr(t, 'alt')}`) && !/payment|visa|mastercard|paypal|partner|client|badge|footer/i.test(src)) out.push(abs(src, base));
  }
  // An inline <svg> logo (common on Shopify and hand-made sites): kept as an SVG file.
  for (const m of html.matchAll(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi)) {
    const svg = m[0];
    if (svg.length > 80_000 || svg.length < 120) continue;
    const before = html.slice(Math.max(0, m.index! - 600), m.index);
    const opener = before.slice(before.lastIndexOf('<a '));
    const marked = /logo/i.test(svg.slice(0, 300)) || (/logo/i.test(opener) && !/<\/a>/i.test(opener)) || (/href=["']\/["']/.test(opener) && !/<\/a>/i.test(opener));
    if (!marked || /<use\b/i.test(svg)) continue; // a <use> points at a sprite elsewhere on the page
    const fixed = (svg.includes('xmlns=') ? svg : svg.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"')).replace(/currentColor/g, '#111111');
    out.push(`data:image/svg+xml;base64,${Buffer.from(fixed).toString('base64')}`);
  }
  const icons: [number, string][] = [];
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    const t = m[0];
    const rel = attr(t, 'rel').toLowerCase();
    const href = attr(t, 'href');
    if (!href || /\.ico(\?|$)/i.test(href)) continue;
    const size = Number(attr(t, 'sizes').split('x')[0]) || 0;
    if (rel.includes('apple-touch-icon')) icons.push([1000 + size, abs(href, base)]);
    else if (rel.split(/\s+/).includes('icon') && (size >= 96 || /\.svg(\?|$)/i.test(href) || attr(t, 'type') === 'image/svg+xml')) icons.push([size || 500, abs(href, base)]);
  }
  out.push(...icons.sort((a, b) => b[0] - a[0]).map(([, u]) => u));
  return [...new Set(out.filter(Boolean))];
}

// ---------------------------------------------------------------- the background around a logo
/**
 * Cut a flat light background (white, off-white) out of a logo's pixels (RGBA, changed in place): the background
 * reached from the edges goes see-through, with a soft edge, so a white box never shows on a coloured slide. Only
 * when every edge pixel is that same light colour; white inside the logo (letters, a white shape) stays. `solid`:
 * the logo has no see-through pixels and a background that isn't flat and light (an app icon), so it isn't cut.
 */
export function cutLightBackground(px: Buffer, w: number, h: number): { cut: boolean; solid: boolean } {
  const n = w * h;
  let seeThrough = 0;
  for (let i = 0; i < n; i++) if (px[i * 4 + 3] < 250) seeThrough++;
  const opaque = seeThrough < n * 0.01;
  if (w < 8 || h < 8) return { cut: false, solid: false };
  if (!opaque) {
    // A pre-rounded app icon has transparent corners (~5–25%) but a solid opaque interior.
    if (seeThrough < n * 0.35) {
      let mid = 0, midClear = 0;
      for (let y = Math.floor(h * 0.25); y < Math.ceil(h * 0.75); y++) {
        for (let x = Math.floor(w * 0.25); x < Math.ceil(w * 0.75); x++) {
          mid++;
          if (px[(y * w + x) * 4 + 3] < 250) midClear++;
        }
      }
      if (mid > 0 && midClear <= mid * 0.05) return { cut: false, solid: true };
    }
    return { cut: false, solid: false };
  }
  const edge: number[] = [];
  for (let x = 0; x < w; x++) edge.push(x, (h - 1) * w + x);
  for (let y = 1; y < h - 1; y++) edge.push(y * w, y * w + w - 1);
  let r = 0, g = 0, b = 0;
  for (const i of edge) { r += px[i * 4]; g += px[i * 4 + 1]; b += px[i * 4 + 2]; }
  r /= edge.length; g /= edge.length; b /= edge.length;
  const dist = (i: number) => Math.max(Math.abs(px[i * 4] - r), Math.abs(px[i * 4 + 1] - g), Math.abs(px[i * 4 + 2] - b));
  const light = lum(r, g, b) > 0.9;
  if (!light || edge.some((i) => dist(i) > 24)) return { cut: false, solid: true };
  const NEAR = 40, SOFT = 110;
  const seen = new Uint8Array(n);
  const stack = edge.filter((i) => dist(i) <= NEAR);
  for (const i of stack) seen[i] = 1;
  let cleared = 0;
  while (stack.length) {
    const i = stack.pop()!;
    px[i * 4 + 3] = 0; cleared++;
    const x = i % w, y = (i - x) / w;
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) {
      if (j < 0 || seen[j]) continue;
      const d = dist(j);
      if (d <= NEAR) { seen[j] = 1; stack.push(j); }
      else if (d < SOFT) { seen[j] = 2; px[j * 4 + 3] = Math.min(px[j * 4 + 3], Math.round((255 * (d - NEAR)) / (SOFT - NEAR))); }
    }
  }
  // Everything went: the logo itself is that light colour. Leave it as it was (shown as a solid square).
  if (cleared > n * 0.97) { for (let i = 0; i < n; i++) px[i * 4 + 3] = 255; return { cut: false, solid: true }; }
  return { cut: true, solid: false };
}

const exec = (bin: string, args: string[]) => new Promise<Buffer>((res, rej) =>
  execFile(bin, args, { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024, timeout: 20_000 }, (e, out) => (e ? rej(e) : res(out))));

/**
 * Ready a logo for posts: a flat light background around it cut out (a PNG then), and whether it's a solid square.
 * Needs ffmpeg to read the picture; without it, or for an SVG, the logo is kept as it is.
 */
export async function prepareLogo(buf: Buffer): Promise<{ buf: Buffer; solid: boolean; cut: boolean }> {
  const kind = kindOf(buf);
  const keep = { buf, solid: kind === '.jpg', cut: false };
  if (!FFMPEG || !kind || kind === '.svg') return keep;
  const dir = mkdtempSync(join(tmpdir(), 'ff-logo-'));
  try {
    const src = join(dir, `in${kind}`);
    writeTemp(src, buf);
    const probe = JSON.parse((await exec(FFMPEG.replace(/ffmpeg$/, 'ffprobe'), ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'json', src])).toString());
    const w0 = Number(probe.streams?.[0]?.width), h0 = Number(probe.streams?.[0]?.height);
    if (!(w0 > 0 && h0 > 0)) return keep;
    const s = Math.min(1, 1024 / Math.max(w0, h0));
    const w = Math.max(1, Math.round(w0 * s)), h = Math.max(1, Math.round(h0 * s));
    const px = await exec(FFMPEG, ['-v', 'error', '-i', src, '-vf', `scale=${w}:${h}:flags=lanczos,format=rgba`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgba', 'pipe:1']);
    if (px.length !== w * h * 4) return keep;
    const r = cutLightBackground(px, w, h);
    if (!r.cut) return { buf, solid: r.solid, cut: false };
    writeTemp(join(dir, 'out.rgba'), px);
    await exec(FFMPEG, ['-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${w}x${h}`, '-i', join(dir, 'out.rgba'), '-frames:v', '1', join(dir, 'out.png')]);
    return { buf: readFileSync(join(dir, 'out.png')), solid: false, cut: true };
  } catch { return keep; } finally { rmSync(dir, { recursive: true, force: true }); }
}

async function fetchBuf(url: string, signal?: AbortSignal) {
  const res = await fetch(url, { signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(20_000)]) : AbortSignal.timeout(20_000), headers: { 'User-Agent': 'Mozilla/5.0 (FlashForward; +local)' }, redirect: 'follow' });
  if (!res.ok) throw new Error(`${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

/**
 * Look for the logo on the business's website and keep the first good one. Leaves an uploaded (or removed) logo
 * alone. Returns the logo, or null when none was found (remembered, so Flash looks again in 30 days).
 */
export async function collectLogo(bid: number, site: string, signal?: AbortSignal): Promise<Logo | null> {
  if (ownersChoice(bid)) return logoOf(bid);
  const base = /^https?:\/\//.test(site) ? site : `https://${site}`;
  const html = (await fetchBuf(base, signal)).toString('utf8');
  for (const url of logoCandidates(html, base).slice(0, 8)) {
    try {
      const buf = url.startsWith('data:image/svg+xml;base64,') ? Buffer.from(url.slice(26), 'base64') : await fetchBuf(url, signal);
      if (!kindOf(buf) || buf.length < 200 || buf.length > 5 * 1024 * 1024) continue;
      const sz = pngSize(buf);
      if (sz && Math.max(sz.w, sz.h) < 96) continue; // too small to look sharp on a slide
      const ready = await prepareLogo(buf);
      return saveLogo(bid, ready.buf, url.startsWith('data:') ? `${base} (drawn in the page)` : url, 'site', { solid: ready.solid });
    } catch { /* next one */ }
  }
  writeFile(bid, LOGO_JSON, JSON.stringify({ file: '', src: '', from: 'site', at: today() }, null, 2));
  return null;
}
