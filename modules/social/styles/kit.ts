// What every style's layout gets: the business's brand, and small helpers for drawing a 1080×1350 slide (or a
// 1080×1920 Reel screen).
// A style's render.ts turns the content Claude wrote (checked here, so a bad field fails with a plain message)
// into one HTML page per slide. Chrome draws each page offline: only the fonts and the pictures named in the
// content are there, nothing from the web.

import { paletteOf, paletteCss, backdropCss, type Look, type Palette } from './look.ts';
export { lookFor, paletteOf, type Look, type Palette } from './look.ts';

export type Ending = { line: string; cta?: string };
export type Kit = {
  /** The business's name, and its Instagram handle without the @ (may be empty). */
  name: string;
  handle: string;
  bg: string;
  ink: string;
  accent: string;
  /** CSS font-family for headlines: the brand's choice of sans or serif. */
  display: string;
  /** Today, as the posts' fake timestamps show it ("29 November 2026"). */
  date: string;
  /** Picture files the post may use (product photos and AI pictures, by file name). */
  pictures: string[];
  /** Which purpose the ending serves ('' when the post has none). */
  ending: '' | 'sell' | 'connect' | 'show';
  /** The background the post sits on (look.ts). Set per post before the layout runs; `plain` when missing. */
  look?: Look;
  /** True when rendering a transparent PNG overlay to sit on top of a video clip (false for style previews). */
  overlay?: boolean;
  /** Optional text scale factor applied on redraw (0.75..1.5, default 1). */
  textScale?: number;
  /** The business's logo file, by name (like "brand-logo.png"), when it has one (lib/logo.ts). */
  logo?: string;
  /** 'light' for a white logo: it goes on a dark chip. */
  logoTone?: 'light' | 'dark';
  /** The logo fills its square with its own background (an app icon): shown with rounded corners, no chip. */
  logoSolid?: boolean;
};

/** The brand's palette for this post (the `paper` look swaps in a light page and dark text). */
export function paletteFor(k: Kit): Palette {
  const p = paletteOf(k.bg, k.ink, k.accent);
  return k.look === 'paper' ? paletteOf(p.paper, p.paperInk, k.accent) : p;
}

/** The post's background as CSS, for a layout that draws its own box (an ad, a card). */
export const backdrop = (k: Kit) => backdropCss(paletteFor(k), k.look === 'paper' ? 'paper' : (k.look ?? 'plain'));
/** Warm paper surface with subtle grain and soft highlight, in the brand's hue. */
export const paperBackdrop = (k: Kit) => backdropCss(paletteOf(k.bg, k.ink, k.accent), 'paper');

export const W = 1080;
export const H = 1350;
export const SANS = `Inter, -apple-system, 'Helvetica Neue', Arial, 'Noto Sans Devanagari', 'Noto Sans Tamil', sans-serif`;
export const SERIF = `'Instrument Serif', Georgia, 'Noto Serif Devanagari', serif`;
export const MONO = `'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace`;
export const MEME = `'Impact', 'Arial Black', ${SANS}`;

export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
/** Escaped text with line breaks kept. */
export const lines = (s: unknown) => esc(s).replace(/\n/g, '<br>');

/** Deterministic 32-bit hash for picking repeatable visual variations per post. */
export function hashSeed(seed: string): number {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

/** Throws a plain message when the content is missing something, so Flash can fix it and try again. */
export function need(ok: unknown, what: string): asserts ok {
  if (!ok) throw new Error(`The content is missing ${what}.`);
}
export const str = (x: unknown, max = 400) => (typeof x === 'string' ? x.trim().slice(0, max) : '');
export const list = (x: unknown, max = 10, len = 400): string[] => (Array.isArray(x) ? x.map((s) => str(s, len)).filter(Boolean).slice(0, max) : []);

/** A font size (px) for text of this length (accounting for explicit line breaks): the first step whose limit fits. */
export function fit(text: string, steps: [number, number][], linePenalty = 28) {
  const s = String(text ?? '');
  const breaks = Math.max(0, s.split('\n').length - 1);
  const n = [...s].length + breaks * linePenalty;
  for (const [max, px] of steps) if (n <= max) return px;
  return steps[steps.length - 1][1];
}

/** A picture the post may use, as an <img>, or '' when the name isn't one of its pictures. */
export function picture(k: Kit, name: unknown, style = '') {
  const n = str(name, 80);
  if (!n || !k.pictures.includes(n) || !/^[\w.-]+\.(png|jpe?g|webp)$/i.test(n)) return '';
  return `<img src="${esc(n)}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;${style}">`;
}

/** The ending the content wrote, checked. */
export function endingOf(c: any): Ending | null {
  const e = c?.ending;
  if (!e || typeof e !== 'object') return null;
  const line = str(e.line, 160);
  return line ? { line, cta: str(e.cta, 80) } : null;
}

/** A Reel's screens are 1080×1920 (9:16). Instagram's buttons and caption cover the bottom ~420 px and the top ~220 px. */
export const REEL_H = 1920;

/**
 * A slide: its own size (a post's 1080×1350, or `h` = REEL_H for a Reel), the brand's palette as CSS variables, the
 * post's background, and the style's CSS. Variables: --bg --ink --accent (the brand's, ink made readable), --deep and
 * --lift (the background a step darker / lighter), --paper and --paper-ink (a light page and its text), --on-accent
 * (text on an accent fill), --accent-text (the accent as text on the background), --display (headline font).
 */
export function slide(k: Kit, css: string, body: string, h = H, transparent = false) {
  return `<style>
:root{${paletteCss(paletteFor(k))};--display:${k.display}}
.s{position:relative;width:${W}px;height:${h}px;overflow:hidden;background:${transparent ? 'transparent' : backdrop(k)};color:var(--ink);font-family:${SANS};overflow-wrap:anywhere}
.handle{position:absolute;left:72px;bottom:60px;font-size:30px;font-weight:600;opacity:.75;letter-spacing:.01em}
${css}</style><div class="s">${body}</div>`;
}

/** A 1080×1920 Reel overlay slide: transparent when composited over a clip, branded backdrop in style previews. */
export const overlaySlide = (k: Kit, css: string, body: string, h = REEL_H) => slide(k, css, body, h, !!k.overlay);

/** The last slide for the post's ending (its second purpose): one big line, a small call to action, the handle. */
export function endSlide(k: Kit, e: Ending, look: 'brand' | 'light' | 'card' = 'brand', h = H) {
  const reel = h >= REEL_H;
  const light = look === 'light';
  const card = look === 'card';
  const serif = k.display.includes('Instrument') || k.display.includes('Serif');
  const pad = reel ? '260px 88px 440px' : '120px 88px';
  const paper = paperBackdrop(k);
  const p = paletteFor(k);
  const lightAccent = paletteOf(p.paper, p.paperInk, k.accent).accentOnBg;
  const ebColor = card ? paletteOf('#FFFFFF', '#0F1419', k.accent).accentOnBg : light ? lightAccent : 'var(--accent-text)';
  const bgCss = light ? `background:${paper};color:var(--paper-ink)` : '';
  const align = reel ? 'text-align:center;align-items:center' : '';
  const ctaAlign = reel ? 'center' : 'flex-start';
  const wrapCss = card
    ? `.e{position:absolute;inset:0;padding:88px;display:flex;align-items:center;justify-content:center}
.ec{width:100%;background:#fff;color:#0F1419;border-radius:44px;padding:72px 64px;display:flex;flex-direction:column;gap:40px;box-shadow:0 30px 80px rgba(0,0,0,.25),0 0 0 1px rgba(15,20,25,.06)}`
    : `.e{position:absolute;inset:0;padding:${pad};display:flex;flex-direction:column;justify-content:center;gap:42px;${bgCss};${align}}`;
  const endLogo = k.logo ? (!reel && k.logoTone === 'light' && !k.logoSolid && (light || card) ? logoChip(k, 128) : logoBare(k, reel ? 200 : 128)) : '';
  const inner = `${endLogo ? `<div class="elg">${endLogo}</div>` : `<div class="eb">${esc(k.name)}</div>`}
    <div class="l" style="font-size:${fit(e.line, [[40, 100], [70, 84], [110, 70], [160, 58]])}px">${lines(e.line)}</div>
    ${e.cta ? `<div class="c">${esc(e.cta)}</div>` : ''}
    ${k.handle ? `<div class="h">@${esc(k.handle)}</div>` : ''}`;
  return slide(k, `
${wrapCss}
.elg{line-height:0}
.eb{font-size:28px;font-weight:750;letter-spacing:5px;text-transform:uppercase;color:${ebColor};opacity:.9}
.l{font-family:var(--display);line-height:1.08;font-weight:${serif ? 400 : 800};letter-spacing:-.02em}
.c{align-self:${ctaAlign};background:var(--accent);color:var(--on-accent);font-size:${reel ? 44 : 38}px;font-weight:760;padding:22px 42px;border-radius:999px;box-shadow:0 12px 30px rgba(0,0,0,.16)}
.h{font-size:${reel ? 36 : 32}px;font-weight:600;opacity:.65}`,
  `<div class="e">${card ? `<div class="ec">${inner}</div>` : inner}</div>`, h);
}

/** The logo by itself, with no chip (a Reel's ending): its own shape with a soft shadow so it reads on the brand
 *  colour; a solid square logo (an app icon) gets rounded corners. */
export function logoBare(k: Kit, h: number) {
  if (!k.logo || !/^[\w.-]+\.(png|jpe?g|webp|svg)$/i.test(k.logo)) return '';
  return `<img src="${esc(k.logo)}" alt="" style="display:block;height:${h}px;max-width:${Math.round(h * 3.4)}px;object-fit:contain;${k.logoSolid ? `border-radius:${Math.round(h * 0.22)}px;` : ''}filter:drop-shadow(0 8px 22px rgba(0,0,0,.3))">`;
}

/** The logo as an <img> in a white rounded chip (so a dark, light or square logo reads on any background). */
export function logoChip(k: Kit, h: number, extra = '') {
  if (!k.logo || !/^[\w.-]+\.(png|jpe?g|webp|svg)$/i.test(k.logo)) return '';
  const pad = Math.round(h * 0.16);
  return `<span style="display:inline-flex;align-items:center;justify-content:center;background:${k.logoTone === 'light' ? '#0F1419' : '#fff'};border-radius:${Math.round(h * 0.26)}px;padding:${pad}px ${Math.round(pad * 1.3)}px;box-shadow:0 6px 18px rgba(0,0,0,.18);${extra}"><img src="${esc(k.logo)}" alt="" style="display:block;height:${h - pad * 2}px;max-width:${Math.round(h * 3.4)}px;object-fit:contain"></span>`;
}

/**
 * The brand mark on a post's first slide (or a Reel's first screen): the logo in the top-right corner without a white
 * box, or, without a logo, the business name in the headline font. Skipped when the slide already displays the logo
 * (e.g. a Tweet or Page post avatar) or name. Added by layout() (lib/styles.ts) unless style.json says "mark": false.
 */
export function brandMark(k: Kit, reel: boolean, html = '') {
  const top = reel ? 300 : 56; // a Reel's top ~220 px is under Instagram's buttons (and progress bars)
  const right = reel ? 64 : 56;
  if (k.logo) {
    if (html.includes(esc(k.logo))) return '';
    return `<div class="ff-mark" style="position:absolute;top:${top}px;right:${right}px;z-index:50;line-height:0">${logoBare(k, reel ? 96 : 84)}</div>`;
  }
  const name = esc(k.name);
  if (!name || html.includes(name)) return '';
  return `<div class="ff-mark" style="position:absolute;top:${top}px;right:${right}px;z-index:50;max-width:420px;padding:12px 22px;border-radius:999px;background:rgba(255,255,255,.92);color:#0F1419;font-family:${k.display};font-size:${reel ? 34 : 30}px;font-weight:${k.display.includes('Instrument') ? 400 : 750};letter-spacing:-.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;box-shadow:0 6px 18px rgba(0,0,0,.18)">${name}</div>`;
}

/** "1 / 5" in a corner. */
export const pageNo = (i: number, n: number) => (n > 1 ? `<div style="position:absolute;right:64px;bottom:56px;font-family:${MONO};font-size:28px;font-weight:600;opacity:.6">${i + 1} / ${n}</div>` : '');
