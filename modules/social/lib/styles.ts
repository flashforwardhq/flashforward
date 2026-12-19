// The style library (modules/social/styles/): each folder is a style with style.json, write.md and
// render.ts. Read fresh on every use, so editing a style needs no restart.
import { existsSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, config } from '../../../src/config.ts';
import { renderSlides } from '../../../src/media.ts';
import { pathIn, writeFile } from '../../../src/files.ts';
import { scenePath } from './scenes.ts';
import { basename } from 'node:path';
import { SANS, SERIF, REEL_H, W, lookFor, brandMark, type Kit } from '../styles/kit.ts';
import { logoOf } from './logo.ts';
import { canVideo, renderReel, renderMeme, renderOverlayClip, renderHookReel, posterOf, stillWith, stackHalves, lengthOf, probe, musicFor, type Scene } from './reel.ts';
import { memeFiles, memePath, memeCatalog, memePick, memeDescribe } from './memes.ts';
import { ugcFiles, ugcPath, ugcCatalog, ugcPick, ugcDescribe } from './ugc.ts';
import { hookFiles, hookPath, hookCatalog, hookPick, hookDescribe } from './hooks.ts';
import { reactionFiles, reactionPath, reactionCatalog, reactionPick, reactionDescribe } from './reactions.ts';
import { PURPOSES, type Purpose, type PlanSettings, type Ending } from './plan.ts';

export const STYLES_DIR = join(ROOT, 'modules', 'social', 'styles');

/** Fast fingerprint of the style layouts and shared kit/look helpers so previews redraw when styles change. */
export function stylesStamp(): string {
  const parts: number[] = [];
  for (const f of ['kit.ts', 'look.ts']) {
    try { parts.push(Math.round(statSync(join(STYLES_DIR, f)).mtimeMs)); } catch { /* none */ }
  }
  for (const s of listStyles().filter((x) => x.usable)) {
    for (const f of ['render.ts', 'style.json']) {
      try { parts.push(Math.round(statSync(join(STYLES_DIR, s.id, f)).mtimeMs)); } catch { /* none */ }
    }
  }
  return parts.join(',');
}
/** Makers built so far. A style for a maker that isn't built yet stays out of Flash's choices. */
export const MAKERS: Record<string, string> = { page: 'Drawn from a layout', html: 'Designed by Flash', 'reel-slides': 'Screens made into a Reel', clip: 'Your words with a meme clip', 'ugc-clip': 'Your words over a UGC clip', 'hook-clip': 'A hook clip, then your pictures', 'scene-clip': 'A green-screen reaction over a scene' };
/** Makers that need something on this machine: ffmpeg for Reels, and clips for clip/ugc-clip makers. */
const READY: Record<string, () => boolean> = { 'reel-slides': canVideo, clip: () => canVideo() && memeFiles().length > 0, 'ugc-clip': () => canVideo() && ugcFiles().length > 0, 'hook-clip': () => canVideo() && hookFiles().length > 0, 'scene-clip': () => canVideo() && reactionFiles().length > 0 };
/** What a style that can't be made yet is waiting for. */
export const WAITING: Record<string, string> = {
  page: 'Layout coming soon', 'ai-scene': 'Needs AI image maker (Gemini or OpenRouter)', 'reel-slides': 'Needs ffmpeg on this computer',
  clip: 'Needs ffmpeg and reaction clips', 'ugc-clip': 'Needs ffmpeg and UGC clips', 'hook-clip': 'Needs ffmpeg and hook clips', 'scene-clip': 'Needs ffmpeg and green-screen reaction clips', 'ai-video': 'Needs AI video', footage: 'Needs your own clips',
};
/** Groups in the library, in order. */
export const GROUPS: Record<string, { kind: 'post' | 'reel'; name: string; d: string }> = {
  chats: { kind: 'post', name: 'Chats and messages', d: 'Looks like a message on a phone' },
  posts: { kind: 'post', name: 'Posts, notes and memes', d: 'Looks like something people post or jot down' },
  product: { kind: 'post', name: 'Product and headline', d: 'The product and one clear line' },
  features: { kind: 'post', name: 'Features and benefits', d: 'A reason to buy, or an answer to a doubt' },
  comparison: { kind: 'post', name: 'Comparison', d: 'You against the usual way' },
  lifestyle: { kind: 'post', name: 'Lifestyle and in use', d: 'Your line in a real-world scene' },
  news: { kind: 'post', name: 'Breaking news', d: 'A headline or an article page' },
  clip: { kind: 'reel', name: 'Your words over a clip', d: 'Text over a video' },
  person: { kind: 'reel', name: 'A person on camera', d: 'Someone talks to camera' },
  anim: { kind: 'reel', name: 'Animated stories', d: 'Animation with a narrator' },
  footage: { kind: 'reel', name: 'Built from your footage', d: 'Uses your own clips' },
};

export type Style = {
  id: string; name: string; desc: string; maker: string; purposes: Purpose[]; format: 'single' | 'carousel' | 'either' | 'reel';
  pictures: 'none' | 'optional' | 'required'; status: string; honest: string; sample: any;
  kind: 'post' | 'reel'; group: string; need: string; next: boolean;
  /** An example preview for a coming style: debug only (FF_DEBUG=1), from styles/coming-previews.json, not in the repo. */
  example: { poster: string; video?: string } | null;
  /** Its maker is built and its status is ready: Flash may use it. */
  usable: boolean;
  /** An ad-picture style (it has picture.md): the image model makes one picture, words included, in this shape. */
  ad: { aspect: string } | null;
  /** A clip style (maker `clip` or `scene-clip`): where the clip sits on the 1080×1920 screen, at the box's top
   *  (`anchor` "bottom": standing on the box's bottom edge). */
  box: { x: number; y: number; w: number; h: number; anchor?: 'top' | 'bottom' } | null;
  /** The brand mark (logo, or the name) goes on its first slide: unless style.json says "mark": false, or it's a creator clip. */
  mark: boolean;
  /** Flash may pick it by itself (style.json `"auto": false`: only when the owner or a plan names it). */
  auto: boolean;
};

function toStyle(id: string, j: any, built: boolean): Style {
  const purposes = (Array.isArray(j.purposes) ? j.purposes : []).filter((p: any) => PURPOSES.includes(p));
  const maker = String(j.maker ?? 'page');
  const status = built ? String(j.status ?? 'ready') : 'coming';
  const group = j.group in GROUPS ? String(j.group) : 'product';
  const kind = j.kind === 'reel' ? 'reel' : 'post';
  return {
    id, name: String(j.name ?? id), desc: String(j.desc ?? ''), maker, purposes,
    format: kind === 'reel' ? 'reel' : ['single', 'carousel'].includes(j.format) ? j.format : 'either',
    pictures: ['none', 'required'].includes(j.pictures) ? j.pictures : 'optional',
    status, honest: String(j.honest ?? ''), sample: j.sample ?? null, kind, group, need: String(j.need ?? ''), next: j.next === true, example: null,
    ad: built && existsSync(join(STYLES_DIR, id, 'picture.md')) ? { aspect: ASPECTS.includes(j.ad?.aspect) ? j.ad.aspect : '4:5' } : null,
    mark: j.mark !== false && maker !== 'ugc-clip' && maker !== 'hook-clip',
    auto: j.auto !== false,
    box: maker === 'clip' || maker === 'scene-clip' ? { ...(['x', 'y', 'w', 'h'].every((k) => Number.isFinite(j.box?.[k])) ? { x: +j.box.x, y: +j.box.y, w: +j.box.w, h: +j.box.h } : { x: 0, y: 760, w: 1080, h: 760 }), ...(j.box?.anchor === 'bottom' ? { anchor: 'bottom' as const } : {}) } : null,
    usable: built && status === 'ready' && maker in MAKERS && (READY[maker]?.() ?? true) && existsSync(join(STYLES_DIR, id, 'render.ts')),
  };
}

/** Every style: the built ones (a folder each), then the ones planned in coming.json (never usable). */
export function listStyles(): Style[] {
  if (!existsSync(STYLES_DIR)) return [];
  const out: Style[] = [];
  for (const id of readdirSync(STYLES_DIR).sort()) {
    const f = join(STYLES_DIR, id, 'style.json');
    if (!/^[a-z0-9-]+$/.test(id) || !existsSync(f)) continue;
    try { out.push(toStyle(id, JSON.parse(readFileSync(f, 'utf8')), true)); } catch (e: any) { console.error(`[styles] ${id}/style.json: ${e.message}`); }
  }
  try {
    const f = join(STYLES_DIR, 'coming.json');
    const seen = new Set(out.map((s) => s.id));
    if (existsSync(f)) for (const j of JSON.parse(readFileSync(f, 'utf8')).styles ?? []) {
      const id = String(j.id ?? '');
      if (/^[a-z0-9-]+$/.test(id) && !seen.has(id)) { seen.add(id); out.push(toStyle(id, j, false)); }
    }
  } catch (e: any) { console.error(`[styles] coming.json: ${e.message}`); }
  if (config.debug) try {
    const f = join(STYLES_DIR, 'coming-previews.json');
    if (existsSync(f)) {
      const ex = JSON.parse(readFileSync(f, 'utf8'));
      const url = (u: any) => (typeof u === 'string' && /^https:\/\//.test(u) ? u : '');
      for (const s of out) if (!s.usable && ex[s.id] && url(ex[s.id].poster)) s.example = { poster: url(ex[s.id].poster), ...(url(ex[s.id].video) ? { video: url(ex[s.id].video) } : {}) };
    }
  } catch (e: any) { console.error(`[styles] coming-previews.json: ${e.message}`); }
  return out;
}
export const getStyle = (id: string) => listStyles().find((s) => s.id === id) ?? null;
const read = (id: string, f: string) => { try { return readFileSync(join(STYLES_DIR, id, f), 'utf8'); } catch { return ''; } };
/** Resolve a clip file name for a `clip` or `ugc-clip` style, fetching & caching it on first use. */
export async function clipPathFor(maker: string, file: string, signal?: AbortSignal): Promise<string> {
  if (maker === 'ugc-clip') return ugcPath(file, signal);
  if (maker === 'hook-clip') return hookPath(file, signal);
  if (maker === 'clip') return memePath(file, signal);
  if (maker === 'scene-clip') return reactionPath(file, signal);
  return '';
}
/** List available clips with preview URLs and descriptions for the dashboard picker. */
export function clipCatalogFor(maker: string) {
  if (maker === 'ugc-clip') return ugcCatalog();
  if (maker === 'hook-clip') return hookCatalog();
  if (maker === 'clip') return memeCatalog();
  if (maker === 'scene-clip') return reactionCatalog();
  return [];
}

/** The style's contract: what it looks like, its fields and limits, examples of the shape (write.md), and for an
 *  ad-picture style how to brief its picture (picture.md). No writing advice: the model decides the post. */
export async function styleGuide(id: string) {
  return [read(id, 'write.md'), read(id, 'picture.md')].filter(Boolean).join('\n\n');
}

/** Clip styles: the model thinks of the idea, then shortlists clips for it from `clipMenu` (moods and descriptions,
 *  as text), and is shown frames of only those before it writes (lib/write-post.ts). `pickClip` (at random) is the
 *  fallback when the shortlist names no real clip. */
export const CLIP_MAKERS = ['clip', 'ugc-clip', 'hook-clip', 'scene-clip'];
export const isClipStyle = (s: Pick<Style, 'maker'>) => CLIP_MAKERS.includes(s.maker);
/** Clip makers whose words are a see-through layer drawn over the full-screen clip. */
export const isOverlayClip = (maker: string) => maker === 'ugc-clip' || maker === 'hook-clip';
export function pickClip(maker: string, avoid: string[] = [], rand = Math.random) {
  return maker === 'ugc-clip' ? ugcPick(avoid, rand) : maker === 'hook-clip' ? hookPick(avoid, rand) : maker === 'clip' ? memePick(avoid, rand) : maker === 'scene-clip' ? reactionPick(avoid, rand) : '';
}
export function clipDescription(maker: string, file: string) {
  return maker === 'ugc-clip' ? ugcDescribe(file) : maker === 'hook-clip' ? hookDescribe(file) : maker === 'clip' ? memeDescribe(file) : maker === 'scene-clip' ? reactionDescribe(file) : '';
}
/** The clip library as text, grouped by mood: one line per clip (its file and what happens in it). Clips in `avoid`
 *  (used lately) are left out while enough others are left. Shuffled every time (the moods and the clips in each):
 *  in the same order, the model picked the same clips for every new business. */
export function clipMenu(maker: string, avoid: string[] = [], rand = Math.random): string {
  const all = shuffled(clipCatalogFor(maker), rand);
  const skip = new Set(avoid);
  const fresh = all.filter((c) => !skip.has(c.file));
  const list = fresh.length >= 6 ? fresh : all;
  const by = new Map<string, string[]>();
  for (const c of list) {
    if (!by.has(c.mood)) by.set(c.mood, []);
    by.get(c.mood)!.push(c.desc ? `- \`${c.file}\`: ${c.desc}` : `- \`${c.file}\``);
  }
  return [...by].map(([m, lines]) => `${m}:\n${lines.join('\n')}`).join('\n\n') || '(none)';
}

/** A copy of `xs` in random order. */
export function shuffled<T>(xs: T[], rand = Math.random): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** A style's reference posts from other accounts: styles/<id>/refs/refs.json, `[{ "file": "1.png", "why": "…" }]`. */
export function styleRefs(id: string): { file: string; path: string; why: string }[] {
  const dir = join(STYLES_DIR, id, 'refs');
  try {
    const j = JSON.parse(readFileSync(join(dir, 'refs.json'), 'utf8'));
    return (Array.isArray(j) ? j : []).filter((r: any) => typeof r?.file === 'string' && /^[\w.-]+\.(png|jpe?g|webp)$/i.test(r.file) && existsSync(join(dir, r.file)))
      .map((r: any) => ({ file: r.file, path: join(dir, r.file), why: String(r.why ?? '').trim().slice(0, 300) }));
  } catch { return []; }
}

/** Shapes the image models take. */
export const ASPECTS = ['1:1', '4:5', '3:4', '2:3', '9:16', '16:9', '3:2', '4:3', '21:9'];
export type AdPicture = { headline: string; subline: string; scene: string; ref: string };
/** What Claude wrote for the ad picture, checked. */
export function adPictureOf(content: any): AdPicture | null {
  const p = content?.picture;
  const s = (x: unknown, n: number) => (typeof x === 'string' ? x.replace(/\s+/g, ' ').trim().slice(0, n) : '');
  const out = { headline: s(p?.headline, 80), subline: s(p?.subline, 90), scene: s(p?.scene, 400), ref: s(p?.ref, 80) };
  // A designed ad has a headline; a picture with no words (Tweet with a picture) has only a scene.
  return out.headline || out.scene ? out : null;
}
/**
 * The prompt for an ad-picture style: the ```prompt block in its picture.md, filled in from what Claude wrote and
 * the brand. A line with a {value} that's empty is left out. Claude never writes the whole prompt, so every picture
 * of a style is briefed the same way.
 */
export function adPrompt(id: string, pic: AdPicture, brand: { bg: string; ink: string; accent: string; font: string }): string {
  const t = read(id, 'picture.md').match(/```prompt\n([\s\S]*?)```/)?.[1];
  if (!t) throw new Error(`styles/${id}/picture.md has no prompt block.`);
  const v: Record<string, string> = { ...pic, ref: pic.ref ? '(attached)' : '', bg: brand.bg, ink: brand.ink, accent: brand.accent,
    font: brand.font === 'serif' ? 'serif' : 'sans-serif' };
  return t.split('\n').filter((l) => !/\{(\w+)\}/.test(l) || [...l.matchAll(/\{(\w+)\}/g)].every((m) => v[m[1]]))
    .map((l) => l.replace(/\{(\w+)\}/g, (_m, k) => v[k] ?? '')).join('\n').trim();
}

type Render = (content: any, kit: Kit) => string[];
/** A Reel style's render.ts may also say how long each screen shows (seconds, one per screen). */
type Seconds = (content: any) => number[];
async function renderer(id: string): Promise<{ render: Render; seconds: Seconds | null }> {
  const f = join(STYLES_DIR, id, 'render.ts');
  // The file's change time in the URL: an edited layout is loaded fresh.
  const mod = await import(`${pathToFileURL(f).href}?v=${statSync(f).mtimeMs}`);
  if (typeof mod.default !== 'function') throw new Error(`styles/${id}/render.ts has no default export.`);
  return { render: mod.default as Render, seconds: typeof mod.seconds === 'function' ? (mod.seconds as Seconds) : null };
}
/** The size a style's slides are drawn at: a Reel's screens are 9:16. */
export const sizeOf = (style: Style) => (style.kind === 'reel' ? { w: W, h: REEL_H } : undefined);

/** Clamp a slide text scale factor cleanly (75%..150%, default 1). */
export function clampTextScale(v: unknown): number {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return 1;
  return Math.round(Math.min(1.5, Math.max(0.75, n)) * 100) / 100;
}

/** The brand kit a layout draws with. */
export function kitFor(name: string, p: PlanSettings, handle: string, pictures: string[], ending: Ending, textScale?: number): Kit {
  const scale = clampTextScale(textScale);
  return {
    name, handle: (p.brand.handle || handle).replace(/^@/, ''), bg: p.brand.bg, ink: p.brand.ink, accent: p.brand.accent,
    display: p.brand.font === 'serif' ? SERIF : SANS,
    date: new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }),
    pictures, ending,
    ...(scale !== 1 ? { textScale: scale } : {}),
  };
}

/** Content → slide HTML. Throws a plain message when the content doesn't fit the style. */
/** A style's sample for its preview. Clip styles' samples leave `clip` empty (it's picked per post), and their layouts
 *  require one: the preview only draws the slides, never the clip, so any clip name on this computer (or a stand-in) will do. */
export function previewSample(style: Style): any {
  const s = style.sample;
  if (!s || typeof s !== 'object' || !isClipStyle(style) || String(s.clip ?? '').trim()) return s;
  const files: string[] = style.maker === 'clip' ? memeFiles() : style.maker === 'hook-clip' ? hookFiles() : style.maker === 'scene-clip' ? reactionFiles() : ugcFiles();
  return { ...s, clip: files[0] ?? 'preview' };
}

export async function layout(style: Style, content: any, kit: Kit): Promise<string[]> {
  if (!style.usable) throw new Error(`The style “${style.name}” can’t be made yet.`);
  if (!content || typeof content !== 'object') throw new Error('The content must be a JSON object.');
  // Each post gets its own background (the same one every time it's redrawn), so the feed doesn't look the same.
  const look = kit.look ?? lookFor(JSON.stringify(content));
  const scale = clampTextScale(kit.textScale ?? content?.textScale);
  const html = (await renderer(style.id)).render(content, { ...kit, look });
  if (!Array.isArray(html) || !html.length) throw new Error(`The style “${style.name}” made no slides.`);
  if (style.kind === 'reel' ? html.length > 12 : html.length > 10) throw new Error(style.kind === 'reel' ? 'More than 12 screens: keep a Reel short.' : 'More than 10 slides: Instagram takes at most 10.');
  const out = html.map(String);
  if (style.mark && !kit.overlay) {
    const mark = brandMark(kit, style.kind === 'reel', out[0]);
    if (mark) out[0] = /<\/div>\s*$/.test(out[0]) ? out[0].replace(/<\/div>\s*$/, `${mark}</div>`) : out[0] + mark;
  }
  return scale === 1 ? out : out.map((h) => h.replace(/(font-size\s*:\s*)(\d+(?:\.\d+)?)px/gi, (_, pre, n) => `${pre}${Math.round(Number(n) * scale * 10) / 10}px`));
}

/** The kit and the files to draw with, plus the business's logo when it has one (lib/logo.ts). */
export function withLogo(bid: number, kit: Kit, assets: string[] = []): { kit: Kit; assets: string[] } {
  const l = logoOf(bid);
  if (!l) return { kit, assets };
  return { kit: { ...kit, logo: basename(l.file), logoTone: l.tone ?? 'dark', logoSolid: !!l.solid }, assets: assets.includes(l.file) ? assets : [...assets, l.file] };
}

/** A style's preview picture (its sample's first screen) at `outRel`. A UGC hook's words go over a still from its
 *  sample clip, so the card shows a person and not text on a backdrop; without the clip, the drawn screen alone. */
export async function drawPreview(bid: number, style: Style, kit: Kit, assets: string[], outRel: string): Promise<void> {
  const sample = previewSample(style);
  // Green screen meme: the sample's scene and caption, with the reaction keyed over it (a still from a short render).
  if (style.maker === 'scene-clip') {
    const sp = await scenePath(sample?.scene).catch(() => '');
    const rel = sp ? `${dirname(outRel)}/${basename(sp)}` : '';
    if (sp) writeFile(bid, rel, readFileSync(sp));
    const k2 = sp ? { ...kit, pictures: [...kit.pictures, basename(sp)] } : kit;
    const a2 = sp ? [...assets, rel] : assets;
    const html = await layout(style, sample, k2);
    const clip = canVideo() ? await clipPathFor(style.maker, String(sample?.clip ?? '')).catch(() => '') : '';
    const screen = outRel.replace(/\.png$/i, '-screen.png'), vid = outRel.replace(/\.png$/i, '-clip.mp4');
    try {
      if (!clip) { await renderSlides(bid, [html[0]], a2, () => outRel, sizeOf(style)); return; }
      await renderSlides(bid, [html[0]], a2, () => screen, sizeOf(style));
      await renderMeme(bid, { screen, clip, box: style.box!, maxSeconds: 2 }, vid);
      await posterOf(bid, vid, outRel, 1.2);
    } finally { for (const f of [screen, vid, rel].filter(Boolean)) rmSync(pathIn(bid, f), { force: true }); }
    return;
  }
  const clip = isOverlayClip(style.maker) && canVideo() ? await clipPathFor(style.maker, String(sample?.clip ?? '')).catch(() => '') : '';
  if (clip) {
    const html = await layout(style, sample, { ...kit, overlay: true });
    const tmp = outRel.replace(/\.png$/i, '-overlay.png');
    await renderSlides(bid, [html[0]], assets, () => tmp, { w: W, h: REEL_H, transparent: true });
    if (style.maker === 'hook-clip' && html.length > 1) {
      // The hook on top, the first shot after the cut below, like its reference posts.
      const shot = outRel.replace(/\.png$/i, '-shot.png');
      const hook = outRel.replace(/\.png$/i, '-hook.png');
      try {
        await renderSlides(bid, [html[1]], assets, () => shot, { w: W, h: REEL_H });
        await stillWith(bid, clip, tmp, hook, 1);
        await stackHalves(bid, hook, shot, outRel);
      } finally { for (const f of [tmp, shot, hook]) rmSync(pathIn(bid, f), { force: true }); }
      return;
    }
    try { await stillWith(bid, clip, tmp, outRel, 1); } finally { rmSync(pathIn(bid, tmp), { force: true }); }
    return;
  }
  const html = await layout(style, sample, kit);
  await renderSlides(bid, [html[0]], assets, () => outRel, sizeOf(style));
}

/** Draw a post: content → slides (PNG files in the business folder). `assets` are the pictures it may use. */
export async function draw(bid: number, style: Style, content: any, kitIn: Kit, assetsIn: string[], outRel: (i: number) => string) {
  const { kit, assets } = withLogo(bid, kitIn, assetsIn);
  const overlay = isOverlayClip(style.maker);
  const html = await layout(style, content, overlay ? { ...kit, overlay: true } : kit);
  const sz = sizeOf(style);
  return renderSlides(bid, html, assets, outRel, sz ? { ...sz, transparent: overlay } : undefined);
}

/**
 * A Reel from its drawn screens: each shows for as long as the style says (3 s each when it doesn't), with a slow
 * zoom and a cross-fade, and a track from data/music/. Returns the MP4's path and its length.
 */
export async function drawReel(bid: number, style: Style, content: any, kit: Kit, screens: string[], outRel: string, o: { mood?: string; signal?: AbortSignal } = {}): Promise<{ video: string; length: number; frames: string[]; hasAudio: boolean }> {
  // The music: the owner's own tracks, else one from the linked CC0 library in the post's mood (lib/reel.ts).
  const music = () => musicFor(outRel, o.mood ?? '', o.signal);
  // Hook + product: screen 1 is the words over the hook (see-through), then one screen per shot, then the ending.
  if (style.maker === 'hook-clip') {
    const clip = await clipPathFor(style.maker, String(content?.clip ?? ''));
    if (!clip) throw new Error(`The content names a hook that isn’t in the list (“${String(content?.clip ?? '').slice(0, 60)}”).`);
    const hasEnd = Boolean(content?.ending && typeof content.ending === 'object' && String(content.ending.line ?? '').trim());
    const shotFiles = screens.slice(1, hasEnd ? -1 : undefined);
    const { seconds } = await renderer(style.id);
    const want = seconds ? seconds(content) : [];
    const shots = shotFiles.map((file, i) => ({ file, seconds: Number(want[i]) || 1.1 }));
    const words = typeof content?.hook === 'string' && content.hook.trim();
    const hasAudio = await probe(clip).then((i) => i.audio).catch(() => false);
    const length = await renderHookReel(bid, { clip, ...(words ? { screen: screens[0] } : {}), shots, end: hasEnd ? screens[screens.length - 1] : undefined, track: await music() }, outRel);
    const poster = await posterOf(bid, outRel, outRel.replace(/\.mp4$/i, '-poster.png'), 1);
    return { video: outRel, length, frames: [poster, ...shotFiles, ...(hasEnd ? [screens[screens.length - 1]] : [])], hasAudio };
  }
  // A clip style: the first screen is the caption/overlay for the clip, the second (if any) the ending.
  if (style.maker === 'clip' || style.maker === 'scene-clip' || style.maker === 'ugc-clip') {
    const clip = await clipPathFor(style.maker, String(content?.clip ?? ''));
    if (!clip) throw new Error(`The content names a clip that isn’t in the list (“${String(content?.clip ?? '').slice(0, 60)}”).`);
    const hasAudio = await probe(clip).then((i) => i.audio).catch(() => false);
    const hasPayoff = style.maker === 'ugc-clip' && typeof content?.payoff === 'string' && !!content.payoff.trim();
    const hasEnd = Boolean(content?.ending && typeof content.ending === 'object' && String(content.ending.line ?? '').trim());
    const endScreen = hasEnd ? screens[screens.length - 1] : undefined;
    const length = style.maker === 'ugc-clip'
      ? await renderOverlayClip(bid, { screen: screens[0], ...(hasPayoff ? { screen2: screens[1] } : {}), clip, end: endScreen, ...(hasAudio ? {} : { track: await music() }) }, outRel)
      : await renderMeme(bid, { screen: screens[0], clip, end: endScreen, box: style.box!, ...(hasAudio ? {} : { track: await music() }) }, outRel);
    const poster = await posterOf(bid, outRel, outRel.replace(/\.mp4$/i, '-poster.png'), Math.min(1.5, length / 3));
    return { video: outRel, length, frames: [poster, ...(endScreen ? [endScreen] : [])], hasAudio };
  }
  const { seconds } = await renderer(style.id);
  const want = seconds ? seconds(content) : [];
  const motions = ['in', 'pan-right', 'out', 'pan-left'] as const;
  const scenes: Scene[] = screens.map((file, i) => ({ file, seconds: Math.max(1.5, Math.min(8, Number(want[i]) || 3)), motion: motions[i % motions.length] }));
  if (lengthOf({ scenes }) < 3) scenes[scenes.length - 1].seconds += 3;
  const length = await renderReel(bid, { scenes, bg: kit.bg, track: await music() }, outRel);
  return { video: outRel, length, frames: screens, hasAudio: false };
}
