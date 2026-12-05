// The brand's three colours, grown into a palette, and the backgrounds a slide sits on.
//
// Colours are worked in OKLCH (lightness, chroma, hue), where "lighter" and "darker" keep a colour's hue. Mixing the
// background and the accent directly is avoided: two far-apart hues (navy and orange) mix to mud. Shades of the
// background's own hue, and the accent only as a small light, keep a background clean.

export type Palette = {
  bg: string; ink: string; accent: string;
  /** The background, a step darker and a step lighter, same hue; and a lighter neighbour hue for a second light. */
  deep: string; lift: string; tint: string;
  /** A light paper in the background's hue, and the dark text on it. */
  paper: string; paperInk: string;
  /** Text on an accent fill (a button, an avatar). */
  onAccent: string;
  /** The accent, nudged to read clearly on the background. */
  accentOnBg: string;
  dark: boolean;
};

/** A background behind the words. `auto` picks one per post (`lookFor`). */
export const LOOKS = ['mesh', 'glow', 'dots', 'grid', 'plain', 'paper'] as const;
export type Look = (typeof LOOKS)[number];

// ---------------------------------------------------------------- colour maths (sRGB ↔ OKLab)
type Lch = [number, number, number];
const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const toLin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGam = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

function rgbOf(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  const n = m ? parseInt(m[1], 16) : 0;
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
const hexOf = (rgb: number[]) => '#' + rgb.map((c) => Math.round(clamp(c) * 255).toString(16).padStart(2, '0')).join('');

function lchOf(hex: string): Lch {
  const [r, g, b] = rgbOf(hex).map(toLin);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(A, B), (Math.atan2(B, A) * 180) / Math.PI];
}

function rgbFromLch([L, C, H]: Lch): number[] {
  const a = C * Math.cos((H * Math.PI) / 180), b = C * Math.sin((H * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map(toGam);
}

/** OKLCH → hex, lowering the chroma until the colour fits in sRGB (so it never clips to a different hue). */
function hexFromLch([L, C, H]: Lch): string {
  L = clamp(L);
  for (let c = C; c >= 0; c -= 0.004) {
    const rgb = rgbFromLch([L, c, H]);
    if (rgb.every((x) => x >= -0.001 && x <= 1.001)) return hexOf(rgb);
  }
  return hexOf(rgbFromLch([L, 0, H]));
}

/** WCAG contrast ratio between two colours (1 to 21). */
export function contrast(a: string, b: string) {
  const lum = (h: string) => { const [r, g, bl] = rgbOf(h).map(toLin); return 0.2126 * r + 0.7152 * g + 0.0722 * bl; };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
const best = (on: string, ...choices: string[]) => choices.reduce((p, c) => (contrast(c, on) > contrast(p, on) ? c : p));

// ---------------------------------------------------------------- the palette
const cache = new Map<string, Palette>();

/** The full palette from the brand's background, text and accent colours. */
export function paletteOf(bg: string, ink: string, accent: string): Palette {
  const key = `${bg}|${ink}|${accent}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const [L, C, H] = lchOf(bg);
  const dark = L < 0.6;
  // Shades keep the hue; a dark navy gets a little more colour as it lightens, so it glows instead of going grey.
  const deep = hexFromLch(dark ? [L * 0.72, C * 0.9, H] : [L - 0.06, C * 1.1, H]);
  const lift = hexFromLch(dark ? [Math.min(L + 0.13, 0.5), Math.min(C * 1.5 + 0.01, 0.14), H] : [Math.min(L + 0.04, 0.99), C * 0.8, H]);
  // A neighbouring hue (navy → violet, green → teal): a second light that stays close enough in hue to avoid mud.
  const tint = hexFromLch(dark ? [Math.min(L + 0.15, 0.54), Math.min(C * 1.5 + 0.02, 0.14), H + 26] : [Math.min(L + 0.02, 0.98), Math.min(C * 1.3 + 0.02, 0.08), H + 24]);
  const paper = hexFromLch([0.968, Math.min(C * 0.25, 0.018), C < 0.01 ? 80 : H]);
  const paperInk = hexFromLch([0.2, Math.min(C * 0.6, 0.04), H]);
  // The brand's text colour, unless it's hard to read on the background.
  const safeInk = contrast(ink, bg) >= 4.5 ? ink : best(bg, '#FFFFFF', '#121212', ink);
  const onAccent = best(accent, '#FFFFFF', '#121212', bg);
  // The accent as text on the background: nudged lighter or darker (same hue) until it reads.
  let [aL, aC, aH] = lchOf(accent);
  let accentOnBg = accent;
  for (let i = 0; i < 12 && contrast(accentOnBg, bg) < 3; i++) { aL += dark ? 0.04 : -0.04; accentOnBg = hexFromLch([aL, aC, aH]); }
  const p: Palette = { bg, ink: safeInk, accent, deep, lift, tint, paper, paperInk, onAccent, accentOnBg, dark };
  cache.set(key, p);
  return p;
}

/** The palette as CSS variables (on top of --bg, --ink, --accent). */
export const paletteCss = (p: Palette) =>
  `--bg:${p.bg};--ink:${p.ink};--accent:${p.accent};--deep:${p.deep};--lift:${p.lift};--paper:${p.paper};--paper-ink:${p.paperInk};--on-accent:${p.onAccent};--accent-text:${p.accentOnBg}`;

// ---------------------------------------------------------------- backgrounds
/** Fine film grain, drawn in SVG (offline, no files). Makes a flat fill look printed instead of digital. */
const GRAIN = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='240' height='240'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='2' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/></filter><rect width='100%' height='100%' filter='url(#n)' opacity='.07'/></svg>`,
)}")`;

const alpha = (hex: string, a: number) => { const [r, g, b] = rgbOf(hex).map((c) => Math.round(c * 255)); return `rgba(${r},${g},${b},${a})`; };

/**
 * The CSS background for a look. `paper` is a light page in the brand's hue (the slide's text turns dark on it).
 * Every look but `plain` and `paper` carries a little grain.
 */
export function backdropCss(p: Palette, look: Look): string {
  const grain = `${GRAIN} repeat`;
  const g = p.dark ? 1 : 0.55; // glows are softer on a light background
  switch (look) {
    case 'mesh':
      return [
        grain,
        `radial-gradient(70% 55% at 12% 8%, ${alpha(p.lift, 0.95)}, transparent 70%)`,
        `radial-gradient(55% 40% at 95% 92%, ${alpha(p.tint, 0.55 * g)}, transparent 70%)`,
        `radial-gradient(80% 60% at 85% 20%, ${alpha(p.deep, 0.9)}, transparent 70%)`,
        `linear-gradient(170deg, ${p.bg} 0%, ${p.deep} 100%)`,
      ].join(',');
    case 'glow':
      return [
        grain,
        `radial-gradient(55% 40% at 50% 38%, ${alpha(p.lift, 1)}, transparent 75%)`,
        `radial-gradient(120% 90% at 50% 40%, ${p.bg} 30%, ${p.deep} 100%)`,
      ].join(',');
    case 'dots':
      return [
        grain,
        `radial-gradient(${alpha(p.ink, p.dark ? 0.1 : 0.14)} 2.5px, transparent 3px) 0 0/44px 44px`,
        `radial-gradient(90% 70% at 20% 10%, ${p.lift}, ${p.bg} 60%, ${p.deep} 100%)`,
      ].join(',');
    case 'grid':
      return [
        grain,
        `linear-gradient(${alpha(p.ink, p.dark ? 0.06 : 0.08)} 2px, transparent 2px) 0 0/90px 90px`,
        `linear-gradient(90deg, ${alpha(p.ink, p.dark ? 0.06 : 0.08)} 2px, transparent 2px) 0 0/90px 90px`,
        `radial-gradient(80% 60% at 50% 0%, ${p.lift}, ${p.bg} 70%)`,
      ].join(',');
    case 'paper':
      return [`${GRAIN} repeat`, `radial-gradient(90% 70% at 30% 10%, #FFFFFF, ${p.paper} 70%)`].join(',');
    default:
      return p.bg;
  }
}

/** The looks a post may get on its own: `paper` and `plain` only when asked for. */
const AUTO: Look[] = ['mesh', 'glow', 'dots', 'grid'];

/** A look for a post, the same every time the same post is drawn, and different from post to post. */
export function lookFor(seed: string): Look {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return AUTO[(h >>> 0) % AUTO.length];
}
