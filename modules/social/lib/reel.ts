// Reels: a timeline → an MP4 Instagram takes, made by ffmpeg on this machine (free, no service).
//
// Every video maker describes its Reel the same way, as a timeline: scenes in order (a picture and how long it
// shows, with a slow zoom), a cross-fade between them, and a sound track. One renderer turns any timeline into a
// 1080×1920 H.264/AAC MP4 within Instagram's Reel spec. Words are never made by a video model: they're drawn into
// the scenes by the style's layout, so they're spelled right and editing them only redraws.
//
// Music: royalty-free tracks you're allowed to use go in data/music/ (mp3, m4a, wav). A Reel picks one; without
// any, it gets a silent track (posting through the API can't use Instagram's own music library).
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { ROOT } from '../../../src/config.ts';
import { pathIn } from '../../../src/files.ts';

export const REEL_W = 1080;
export const REEL_H = 1920;
const FPS = 30;

export const FFMPEG = process.env.FF_FFMPEG || ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/usr/bin/ffmpeg'].find((p) => existsSync(p)) || '';
/** ffmpeg is on this machine, so Reels can be made. */
export const canVideo = () => !!FFMPEG;

export type Scene = {
  /** A picture inside the business folder. Any shape: it's fitted inside the frame on the background colour. */
  file: string;
  seconds: number;
  /** A slow zoom in (default), out, pan left/right, or none. */
  motion?: 'in' | 'out' | 'pan-left' | 'pan-right' | 'none';
};
export type Timeline = {
  scenes: Scene[];
  /** Seconds of cross-fade between scenes (0 = a cut). */
  fade?: number;
  /** Fills the frame around a scene that isn't 9:16. */
  bg?: string;
  /** A track inside data/music/, '' for silence, or undefined to pick one. */
  music?: string;
  /** A track by its full path (musicFor()), used instead of `music`. */
  track?: string;
};

const MUSIC = join(ROOT, 'data', 'music');
/** Tracks in data/music/ that a Reel may use. */
export function listMusic(): string[] {
  try { return readdirSync(MUSIC).filter((f) => /\.(mp3|m4a|aac|wav)$/i.test(f)).sort(); } catch { return []; }
}
/** Save an uploaded royalty-free audio track into data/music/. */
export function saveMusic(name: string, buf: Buffer): string {
  const clean = basename(name).replace(/[^\w.-]+/g, '-').replace(/^-+/, '').slice(0, 80);
  if (!/\.(mp3|m4a|aac|wav)$/i.test(clean)) throw new Error('Choose an MP3, M4A, AAC or WAV audio file.');
  if (buf.length < 1024 || buf.length > 20 * 1024 * 1024) throw new Error('Audio track must be under 20 MB.');
  mkdirSync(MUSIC, { recursive: true });
  writeFileSync(join(MUSIC, clean), buf);
  return clean;
}
/** Remove an audio track from data/music/. */
export function deleteMusic(name: string): void {
  const clean = basename(name);
  if (!clean || clean !== name || !/\.(mp3|m4a|aac|wav)$/i.test(clean)) throw new Error('Invalid track.');
  try { rmSync(join(MUSIC, clean), { force: true }); } catch { /* already gone */ }
}
/** A track for a Reel: the same post always gets the same one, different posts spread across the tracks. */
export function pickMusic(seed: string): string {
  const all = listMusic();
  if (!all.length) return '';
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return all[h % all.length];
}

/** A track from data/music/ by its full path, or '' when the owner has none. */
const ownTrack = (seed: string) => { const m = pickMusic(seed); return m ? join(MUSIC, m) : ''; };

// ---------------------------------------------------------------- the linked music library
// modules/social/music/index.json (scripts/music-index.ts): CC0 tracks linked from a public GitHub repo, each with a
// mood. Nothing is downloaded until a Reel uses a track; then it's kept in music/cache/.
const LIBRARY = join(ROOT, 'modules', 'social', 'music');
export type LinkedTrack = { file: string; url: string; size?: number; mood: string; title?: string };
export function linkedMusic(): LinkedTrack[] {
  try {
    const j = JSON.parse(readFileSync(join(LIBRARY, 'index.json'), 'utf8'));
    return (Array.isArray(j.items) ? j.items : []).filter((x: any) => typeof x?.file === 'string' && /^https:\/\//.test(String(x.url)) && /\.(mp3|m4a)$/i.test(x.file) && !x.file.includes('..') && typeof x.mood === 'string');
  } catch { return []; }
}
/** The words Flash writes for a Reel's music ("energetic", "calm"…), as the library's moods. */
const MOODS: Record<string, string[]> = {
  upbeat: ['upbeat', 'energetic', 'energy', 'happy', 'fun', 'bright', 'groovy', 'dance', 'party', 'positive', 'lively'],
  chill: ['chill', 'calm', 'relaxed', 'relaxing', 'lofi', 'lo-fi', 'mellow', 'soft', 'cozy', 'jazz', 'smooth', 'ambient'],
  warm: ['warm', 'emotional', 'inspiring', 'inspirational', 'heartfelt', 'hopeful', 'romantic', 'sentimental', 'nostalgic', 'gentle', 'piano'],
  funny: ['funny', 'playful', 'quirky', 'silly', 'comedy', 'comic', 'cheeky', 'whimsical', 'meme'],
  epic: ['epic', 'dramatic', 'cinematic', 'bold', 'powerful', 'heroic', 'intense', 'triumphant'],
  festive: ['festive', 'holiday', 'christmas', 'celebration', 'celebratory', 'diwali', 'new year'],
};
export const moodOfWords = (words: string) => {
  const w = ` ${words.toLowerCase().replace(/[^a-z0-9-]+/g, ' ')} `;
  return Object.keys(MOODS).find((m) => MOODS[m].some((x) => w.includes(` ${x} `))) ?? '';
};
const hashOf = (seed: string) => { let h = 0; for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };

/**
 * The track for a Reel, by its full path ('' = silence): the owner's own tracks in data/music/ first, else a track
 * from the linked library in this mood (any mood when none fits), downloaded the first time it's used. The same
 * seed always gets the same track.
 */
export async function musicFor(seed: string, mood = '', signal?: AbortSignal): Promise<string> {
  const own = ownTrack(seed);
  if (own) return own;
  const all = linkedMusic();
  if (!all.length) return '';
  const m = moodOfWords(mood);
  const fits = all.filter((t) => t.mood === m);
  const list = fits.length ? fits : all;
  const t = list[hashOf(seed) % list.length];
  const p = join(LIBRARY, 'cache', ...t.file.split('/'));
  if (existsSync(p)) return p;
  try {
    const res = await fetch(t.url, { signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(60_000)]) : AbortSignal.timeout(60_000) });
    if (!res.ok) return '';
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 1024 || buf.length > 15_000_000) return '';
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, buf);
    return p;
  } catch { return ''; }
}

/** How long a Reel lasts (the fades overlap the scenes). */
export const lengthOf = (t: Timeline) => {
  const fade = Math.max(0, t.fade ?? 0.4);
  return t.scenes.reduce((s, x) => s + x.seconds, 0) - fade * Math.max(0, t.scenes.length - 1);
};

const hex = (c: string | undefined) => (/^#[0-9a-f]{6}$/i.test(c ?? '') ? `0x${c!.slice(1)}` : '0x000000');

function ffmpeg(args: string[], timeout: number): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(FFMPEG, args, { timeout, maxBuffer: 8 * 1024 * 1024 }, (err, _out, errOut) => {
      if (!err) return resolve();
      const last = String(errOut ?? '').trim().split('\n').slice(-3).join(' ').slice(0, 300);
      reject(new Error(`ffmpeg couldn’t make the Reel: ${last || err.message.split('\n')[0]}`));
    });
  });
}

/**
 * Make the Reel: every scene fitted into 1080×1920 with a slow zoom, cross-faded in order, with the sound track
 * (faded out at the end). Writes `outRel` inside the business folder and returns its length in seconds.
 */
export async function renderReel(bid: number, t: Timeline, outRel: string): Promise<number> {
  if (!FFMPEG) throw new Error('ffmpeg isn’t installed, so FlashForward can’t make Reels. Install it (macOS: brew install ffmpeg), or set FF_FFMPEG to its path.');
  const scenes = t.scenes.filter((s) => s.seconds > 0);
  if (!scenes.length) throw new Error('A Reel needs at least one scene.');
  const fade = scenes.length > 1 ? Math.max(0, Math.min(t.fade ?? 0.4, ...scenes.map((s) => s.seconds / 3))) : 0;
  const total = lengthOf({ scenes, fade });
  if (total < 3) throw new Error('A Reel must last at least 3 seconds.');
  if (total > 90) throw new Error('This Reel would be longer than 90 seconds: make it shorter.');

  const args = ['-hide_banner', '-loglevel', 'error', '-y'];
  for (const s of scenes) args.push('-i', pathIn(bid, s.file));
  const music = t.music === undefined ? pickMusic(outRel) : t.music;
  const track = t.track !== undefined ? (t.track && existsSync(t.track) ? t.track : '') : music && existsSync(join(MUSIC, music)) ? join(MUSIC, music) : '';
  if (track) args.push('-stream_loop', '-1', '-i', track);
  else args.push('-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo');

  const f: string[] = [];
  scenes.forEach((s, i) => {
    const frames = Math.round(s.seconds * FPS);
    const step = (0.06 / frames).toFixed(6); // 6% over the scene
    const z = s.motion === 'none' ? '1'
      : s.motion === 'pan-left' || s.motion === 'pan-right' ? '1.05'
      : s.motion === 'out' ? `max(1.06-on*${step},1)` : `min(1+on*${step},1.06)`;
    const x = s.motion === 'pan-right' ? `(iw-iw/zoom)*on/${frames}`
      : s.motion === 'pan-left' ? `(iw-iw/zoom)*(1-on/${frames})`
      : 'iw/2-(iw/zoom/2)';
    // Fit into the frame on the background, at 2× so the zoom doesn't wobble, then zoom/pan smoothly.
    f.push(`[${i}:v]scale=${REEL_W * 2}:${REEL_H * 2}:force_original_aspect_ratio=decrease,` +
      `pad=${REEL_W * 2}:${REEL_H * 2}:(ow-iw)/2:(oh-ih)/2:color=${hex(t.bg)},setsar=1,` +
      `zoompan=z='${z}':x='${x}':y='ih/2-(ih/zoom/2)':d=${frames}:s=${REEL_W}x${REEL_H}:fps=${FPS},format=yuv420p[s${i}]`);
  });
  let last = 's0';
  let at = 0;
  for (let i = 1; i < scenes.length; i++) {
    at += scenes[i - 1].seconds - fade;
    const out = `x${i}`;
    f.push(fade > 0 ? `[${last}][s${i}]xfade=transition=fade:duration=${fade.toFixed(3)}:offset=${at.toFixed(3)}[${out}]` : `[${last}][s${i}]concat=n=2:v=1:a=0[${out}]`);
    last = out;
  }
  const a = scenes.length;
  f.push(`[${a}:a]atrim=0:${total.toFixed(3)},asetpts=N/SR/TB${track ? `,volume=0.8,afade=t=in:d=0.5,afade=t=out:st=${Math.max(0, total - 1.5).toFixed(3)}:d=1.5` : ''},aresample=48000[aout]`);

  const out = pathIn(bid, outRel);
  await writeMp4(args, f, last, 'aout', total, out);
  return Math.round(total * 10) / 10;
}

async function writeMp4(args: string[], filters: string[], vLabel: string, aLabel: string, total: number, out: string): Promise<void> {
  mkdirSync(dirname(out), { recursive: true });
  const tmp = `${out}.part.mp4`;
  args.push('-filter_complex', filters.join(';'), '-map', `[${vLabel}]`, '-map', `[${aLabel}]`,
    // Instagram's Reel spec: H.264 high, 4:2:0, closed GOP, ≤ 25 Mbps; AAC 48 kHz 128 kbps; the index at the front.
    '-c:v', 'libx264', '-profile:v', 'high', '-preset', 'medium', '-crf', '20', '-maxrate', '12M', '-bufsize', '24M',
    '-pix_fmt', 'yuv420p', '-r', String(FPS), '-g', String(FPS * 2),
    '-c:a', 'aac', '-b:a', '128k', '-ar', '48000', '-ac', '2',
    '-t', total.toFixed(3), '-movflags', '+faststart', tmp);
  try {
    await ffmpeg(args, 5 * 60_000);
    if (!existsSync(tmp) || statSync(tmp).size < 10_000) throw new Error('ffmpeg wrote no video.');
    rmSync(out, { force: true });
    renameSync(tmp, out);
  } finally {
    rmSync(tmp, { force: true });
  }
}

// ---------------------------------------------------------------- clips (meme green screens)
const FFPROBE = FFMPEG ? FFMPEG.replace(/ffmpeg$/, 'ffprobe') : '';

export type ClipInfo = { seconds: number; w: number; h: number; audio: boolean; alpha: boolean };
/** What's in a video file: its length, size, whether it has sound and whether it's already see-through. */
export function probe(file: string): Promise<ClipInfo> {
  return new Promise((resolve, reject) => {
    if (!FFPROBE || !existsSync(FFPROBE)) return reject(new Error('ffprobe isn’t installed (it comes with ffmpeg).'));
    execFile(FFPROBE, ['-v', 'error', '-show_entries', 'stream=codec_type,width,height,pix_fmt:format=duration', '-of', 'json', file], { timeout: 20_000 }, (err, out) => {
      if (err) return reject(new Error(`Couldn’t read the clip: ${err.message.split('\n')[0]}`));
      try {
        const j = JSON.parse(out);
        const v = (j.streams ?? []).find((s: any) => s.codec_type === 'video');
        if (!v) throw new Error('it has no video');
        resolve({ seconds: Number(j.format?.duration) || 0, w: Number(v.width), h: Number(v.height), audio: (j.streams ?? []).some((s: any) => s.codec_type === 'audio'),
          alpha: /^(yuva|rgba|argb|bgra|abgr|gbrap|ya)/.test(String(v.pix_fmt ?? '')) });
      } catch (e: any) { reject(new Error(`Couldn’t read the clip: ${e.message}`)); }
    });
  });
}

/** The green of a green screen, sampled across the 4 corners (handles corner logos); '' when the clip isn't on one. */
function keyColour(file: string, at: number, w: number, h: number): Promise<string> {
  const isGreen = (r: number, g: number, b: number) => g >= 90 && g >= r * 1.3 && g >= b * 1.3;
  if (w < 48 || h < 48) {
    return new Promise((resolve) => {
      execFile(FFMPEG, ['-v', 'error', '-ss', String(at), '-i', file, '-frames:v', '1', '-vf', 'crop=16:16:4:4,scale=1:1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
        { encoding: 'buffer', timeout: 20_000 }, (err, out: Buffer) => {
          if (err || out.length < 3 || !isGreen(out[0], out[1], out[2])) return resolve('');
          resolve(`0x${[out[0], out[1], out[2]].map((x) => x.toString(16).padStart(2, '0')).join('')}`);
        });
    });
  }
  return new Promise((resolve) => {
    const fc = '[0:v]split=4[c1][c2][c3][c4];[c1]crop=16:16:4:4,scale=1:1[p1];[c2]crop=16:16:iw-20:4,scale=1:1[p2];[c3]crop=16:16:4:ih-20,scale=1:1[p3];[c4]crop=16:16:iw-20:ih-20,scale=1:1[p4];[p1][p2][p3][p4]hstack=4';
    execFile(FFMPEG, ['-v', 'error', '-ss', String(at), '-i', file, '-frames:v', '1', '-filter_complex', fc, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
      { encoding: 'buffer', timeout: 20_000 }, (err, out: Buffer) => {
        if (err || out.length < 12) return resolve('');
        const greens: string[] = [];
        for (let i = 0; i < 4; i++) {
          const r = out[i * 3], g = out[i * 3 + 1], b = out[i * 3 + 2];
          if (isGreen(r, g, b)) greens.push(`0x${[r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('')}`);
        }
        resolve(greens.length >= 2 ? greens[0] : '');
      });
  });
}

export type MemeCut = {
  /** The screen behind and around the clip (the caption, drawn by the style), 1080×1920, inside the business folder. */
  screen: string;
  /** The meme clip: an absolute path. */
  clip: string;
  /** Where the clip goes on the screen: it's fitted inside this box, centred, at the top (right under the caption),
   *  or standing on its bottom edge with `anchor: 'bottom'` (a person keyed over a scene). */
  box: { x: number; y: number; w: number; h: number; anchor?: 'top' | 'bottom' };
  /** An end screen (the ending), shown after the clip. */
  end?: string;
  /** The music for a silent clip, by its full path (musicFor()); without it, one from data/music/. */
  track?: string;
  maxSeconds?: number;
};

async function clipTiming(clip: string, maxSeconds: number) {
  if (!FFMPEG) throw new Error('ffmpeg isn’t installed, so FlashForward can’t make Reels.');
  if (!existsSync(clip)) throw new Error('The clip isn’t there any more.');
  const info = await probe(clip);
  if (!(info.seconds > 0.2)) throw new Error('The clip is too short to use.');
  // A short clip plays again until it lasts about 4 seconds.
  const loops = info.seconds < 4 ? Math.min(6, Math.ceil(4 / info.seconds) - 1) : 0;
  const clipS = Math.min(info.seconds * (loops + 1), maxSeconds);
  return { info, loops, clipS };
}

function appendAudioMix(args: string[], f: string[], clipInputIdx: number, hasAudio: boolean, clipS: number, total: number, outRel: string, track?: string) {
  const music = hasAudio ? '' : track !== undefined ? (track && existsSync(track) ? track : '') : ownTrack(outRel);
  const extraIdx = args.filter((x) => x === '-i').length;
  if (music) args.push('-stream_loop', '-1', '-i', music);
  else args.push('-f', 'lavfi', '-t', total.toFixed(3), '-i', 'anullsrc=r=48000:cl=stereo');
  if (hasAudio) {
    f.push(`[${clipInputIdx}:a]atrim=0:${clipS.toFixed(3)},asetpts=N/SR/TB,aresample=48000,aformat=channel_layouts=stereo,apad,atrim=0:${total.toFixed(3)},afade=t=out:st=${Math.max(0, total - 0.6).toFixed(3)}:d=0.6[aout]`);
  } else {
    f.push(`[${extraIdx}:a]atrim=0:${total.toFixed(3)},asetpts=N/SR/TB${music ? `,volume=0.8,afade=t=out:st=${Math.max(0, total - 1).toFixed(3)}:d=1` : ''},aresample=48000[aout]`);
  }
}

function appendEndFade(f: string[], mainLabel: string, endIdx: number, clipS: number, endS: number, fade: number): string {
  f.push(`[${endIdx}:v]scale=${REEL_W}:${REEL_H},setsar=1,fps=${FPS},format=yuv420p[end]`);
  f.push(`[${mainLabel}][end]xfade=transition=fade:duration=${fade}:offset=${(clipS - fade).toFixed(3)}[v]`);
  return 'v';
}

/**
 * A meme Reel: the caption screen with the clip on it (its green removed), the clip's own sound, then the end
 * screen if there is one. Returns its length in seconds.
 */
export async function renderMeme(bid: number, m: MemeCut, outRel: string): Promise<number> {
  const { info, loops, clipS } = await clipTiming(m.clip, m.maxSeconds ?? 12);
  const endS = m.end ? 3 : 0;
  const fade = m.end ? 0.3 : 0;
  const total = Math.max(3, clipS + endS - fade);
  const key = info.alpha ? '' : await keyColour(m.clip, Math.min(0.5, clipS / 2), info.w, info.h);

  const args = ['-hide_banner', '-loglevel', 'error', '-y',
    '-loop', '1', '-framerate', String(FPS), '-t', clipS.toFixed(3), '-i', pathIn(bid, m.screen),
    ...(loops ? ['-stream_loop', String(loops)] : []), ...(info.alpha && /\.webm$/i.test(m.clip) ? ['-c:v', 'libvpx-vp9'] : []), '-t', clipS.toFixed(3), '-i', m.clip];
  if (m.end) args.push('-loop', '1', '-framerate', String(FPS), '-t', String(endS), '-i', pathIn(bid, m.end));

  const f: string[] = [];
  f.push(`[0:v]scale=${REEL_W}:${REEL_H},setsar=1,fps=${FPS},format=yuv420p[bg]`);
  // Key out the green (and the green spill on edges), then fit the clip inside its box.
  // Fit inside the box, but never enlarge a small clip more than 2.5× (a 400 px GIF stretched to 1080 px goes mushy).
  const k = Math.min(m.box.w / info.w, m.box.h / info.h, 2.5);
  const fw = Math.max(2, Math.round((info.w * k) / 2) * 2), fh = Math.max(2, Math.round((info.h * k) / 2) * 2);
  // Plain rectangular clips get anti-aliased 28 px rounded corners so they match the rounded caption card above.
  const round = !key && !info.alpha && fw >= 80 && fh >= 80
    ? `,format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='if(gt(abs(X-W/2),W/2-28)*gt(abs(Y-H/2),H/2-28),clip(255*(28-hypot(abs(X-W/2)-(W/2-28),abs(Y-H/2)-(H/2-28))),0,255),255)'`
    : '';
  f.push(`[1:v]fps=${FPS},${key ? `chromakey=${key}:0.13:0.06,despill=type=green,` : ''}scale=${fw}:${fh}:flags=lanczos${round},format=yuva420p,setsar=1[fg]`);
  f.push(`[bg][fg]overlay=x=${m.box.x}+(${m.box.w}-w)/2:y=${m.box.anchor === 'bottom' ? `${m.box.y + m.box.h}-h` : m.box.y}:shortest=1,format=yuv420p[main]`);
  const v = m.end ? appendEndFade(f, 'main', 2, clipS, endS, fade) : 'main';
  appendAudioMix(args, f, 1, info.audio, clipS, total, outRel, m.track);
  await writeMp4(args, f, v, 'aout', total, pathIn(bid, outRel));
  return Math.round(total * 10) / 10;
}

export type OverlayClip = {
  /** Transparent 1080×1920 PNG drawn by the style for Beat 1 (0 → ~3.5s), overlaid on top of the full-bleed clip. */
  screen: string;
  /** Optional second transparent PNG for Beat 2 (~3.5s → end), for timed Setup → Payoff reveals. */
  screen2?: string;
  /** The UGC clip: an absolute path. */
  clip: string;
  /** Optional end screen shown after the clip. */
  end?: string;
  maxSeconds?: number;
  /** The music for a silent clip, by its full path (musicFor()); without it, one from data/music/. */
  track?: string;
};

/**
 * Full-bleed UGC Reel: the clip fills 1080×1920 (no green-screen keying or rounded crop), the transparent hook
 * overlay sits on top, then an optional ending slide cross-fades in. Returns its length in seconds.
 */
export async function renderOverlayClip(bid: number, m: OverlayClip, outRel: string): Promise<number> {
  const { info, loops, clipS } = await clipTiming(m.clip, m.maxSeconds ?? 8);
  const endS = m.end ? 3 : 0;
  const fade = m.end ? 0.3 : 0;
  const total = Math.max(3, clipS + endS - fade);

  const args = ['-hide_banner', '-loglevel', 'error', '-y',
    ...(loops ? ['-stream_loop', String(loops)] : []), '-t', clipS.toFixed(3), '-i', m.clip,
    '-loop', '1', '-framerate', String(FPS), '-t', clipS.toFixed(3), '-i', pathIn(bid, m.screen)];
  if (m.screen2) args.push('-loop', '1', '-framerate', String(FPS), '-t', clipS.toFixed(3), '-i', pathIn(bid, m.screen2));
  if (m.end) args.push('-loop', '1', '-framerate', String(FPS), '-t', String(endS), '-i', pathIn(bid, m.end));

  const f: string[] = [];
  f.push(`[0:v]fps=${FPS},scale=${REEL_W}:${REEL_H}:force_original_aspect_ratio=increase,crop=${REEL_W}:${REEL_H},setsar=1,format=yuv420p[vid]`);
  if (m.screen2) {
    const split = Math.min(3.5, Math.max(2.0, clipS * 0.45));
    f.push(`[1:v]scale=${REEL_W}:${REEL_H},format=rgba[ov1]`);
    f.push(`[2:v]scale=${REEL_W}:${REEL_H},format=rgba[ov2]`);
    f.push(`[vid][ov1]overlay=0:0:enable='lt(t,${split.toFixed(2)})':shortest=1[v1]`);
    f.push(`[v1][ov2]overlay=0:0:enable='gte(t,${split.toFixed(2)})':shortest=1,format=yuv420p[main]`);
  } else {
    f.push(`[1:v]scale=${REEL_W}:${REEL_H},format=rgba[ov]`);
    f.push(`[vid][ov]overlay=0:0:shortest=1,format=yuv420p[main]`);
  }
  const endIdx = m.screen2 ? 3 : 2;
  const v = m.end ? appendEndFade(f, 'main', endIdx, clipS, endS, fade) : 'main';
  appendAudioMix(args, f, 0, info.audio, clipS, total, outRel, m.track);
  await writeMp4(args, f, v, 'aout', total, pathIn(bid, outRel));
  return Math.round(total * 10) / 10;
}

/** A still from the middle of a clip (an absolute path), for Flash's check to look at. */
export async function clipStill(bid: number, clip: string, outRel: string): Promise<string> {
  const { seconds } = await probe(clip);
  const out = pathIn(bid, outRel);
  mkdirSync(dirname(out), { recursive: true });
  await ffmpeg(['-v', 'error', '-y', '-ss', String(Math.max(0, seconds / 2)), '-i', clip, '-frames:v', '1', '-vf', 'scale=720:-2', out], 30_000);
  return outRel;
}

/** Three stills from a clip (near the start, the middle and the end) side by side in one picture, so the model sees
 *  what the clip does, not only one moment. A GIF works the same. */
export async function clipFrames(bid: number, clip: string, outRel: string): Promise<string> {
  const { seconds } = await probe(clip);
  const out = pathIn(bid, outRel);
  mkdirSync(dirname(out), { recursive: true });
  const at = [0.12, 0.5, 0.88].map((f) => Math.max(0, seconds * f));
  const args = ['-v', 'error', '-y'];
  for (const t of at) args.push('-ss', t.toFixed(2), '-i', clip);
  const scale = at.map((_, i) => `[${i}:v]scale=-2:640,setsar=1[f${i}]`).join(';');
  args.push('-filter_complex', `${scale};[f0][f1][f2]hstack=inputs=3`, '-frames:v', '1', out);
  await ffmpeg(args, 30_000);
  return outRel;
}

export type HookReel = {
  /** The hook clip: an absolute path. It plays whole (up to 9 s), with its own sound. */
  clip: string;
  /** Words drawn over the hook (a see-through screen inside the business folder), when there are any. */
  screen?: string;
  /** The business's shots after the cut, each a 1080×1920 screen inside the business folder, with how long it shows. */
  shots: { file: string; seconds: number }[];
  /** The ending screen, after the shots. */
  end?: string;
  /** The music after the cut (and under a silent hook), by its full path (musicFor()); '' for none. */
  track?: string;
};

/**
 * A Hook + product Reel: the hook clip with its own sound, a hard cut to the business's shots (each with a slight
 * zoom, cut on the beat) with the music coming in at the cut, then the ending. Returns its length in seconds.
 */
export async function renderHookReel(bid: number, m: HookReel, outRel: string): Promise<number> {
  if (!FFMPEG) throw new Error('ffmpeg isn’t installed, so FlashForward can’t make Reels.');
  if (!existsSync(m.clip)) throw new Error('The hook clip isn’t there any more.');
  if (!m.shots.length) throw new Error('A Hook + product Reel needs at least one shot after the hook.');
  const info = await probe(m.clip);
  const hookS = Math.min(9, Math.max(1, info.seconds));
  const endS = m.end ? 2.5 : 0;
  const shots = m.shots.map((s) => ({ ...s, seconds: Math.max(0.5, Math.min(4, s.seconds)) }));
  const total = hookS + shots.reduce((t, s) => t + s.seconds, 0) + endS;

  const args = ['-hide_banner', '-loglevel', 'error', '-y', '-t', hookS.toFixed(3), '-i', m.clip];
  let n = 1;
  const screenIdx = m.screen ? n++ : -1;
  if (m.screen) args.push('-loop', '1', '-framerate', String(FPS), '-t', hookS.toFixed(3), '-i', pathIn(bid, m.screen));
  const shotIdx = shots.map((s) => { args.push('-i', pathIn(bid, s.file)); return n++; });
  const endIdx = m.end ? n++ : -1;
  if (m.end) args.push('-loop', '1', '-framerate', String(FPS), '-t', String(endS), '-i', pathIn(bid, m.end));
  const track = m.track && existsSync(m.track) ? m.track : '';
  const musicIdx = n++;
  if (track) args.push('-stream_loop', '-1', '-i', track);
  else args.push('-f', 'lavfi', '-t', total.toFixed(3), '-i', 'anullsrc=r=48000:cl=stereo');

  const f: string[] = [];
  f.push(`[0:v]fps=${FPS},scale=${REEL_W}:${REEL_H}:force_original_aspect_ratio=increase,crop=${REEL_W}:${REEL_H},setsar=1,trim=0:${hookS.toFixed(3)},setpts=PTS-STARTPTS,format=yuv420p[hk0]`);
  if (m.screen) {
    f.push(`[${screenIdx}:v]scale=${REEL_W}:${REEL_H},format=rgba[hko]`);
    f.push(`[hk0][hko]overlay=0:0:shortest=1,format=yuv420p[hk]`);
  } else f.push('[hk0]null[hk]');
  shots.forEach((s, i) => {
    const frames = Math.max(1, Math.round(s.seconds * FPS));
    const step = (0.05 / frames).toFixed(6);
    const z = i % 2 ? `max(1.05-on*${step},1)` : `min(1+on*${step},1.05)`;
    f.push(`[${shotIdx[i]}:v]scale=${REEL_W * 2}:${REEL_H * 2},setsar=1,zoompan=z='${z}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=${REEL_W}x${REEL_H}:fps=${FPS},trim=end_frame=${frames},setpts=PTS-STARTPTS,format=yuv420p[s${i}]`);
  });
  if (m.end) f.push(`[${endIdx}:v]scale=${REEL_W}:${REEL_H},setsar=1,fps=${FPS},format=yuv420p[end]`);
  const parts = ['[hk]', ...shots.map((_, i) => `[s${i}]`), ...(m.end ? ['[end]'] : [])];
  f.push(`${parts.join('')}concat=n=${parts.length}:v=1:a=0[v]`);

  // The sound: the hook's own up to the cut, then the music from the cut on (a silent hook gets the music throughout).
  const rest = total - hookS;
  // Both evened out to the same loudness (Reels sit around -14 LUFS), so the sound doesn't drop at the cut.
  const LOUD = 'loudnorm=I=-15:TP=-1.5:LRA=11,aresample=48000';
  const musicChain = (len: number) => `[${musicIdx}:a]atrim=0:${len.toFixed(3)},asetpts=N/SR/TB,aresample=48000,aformat=channel_layouts=stereo${track ? `,${LOUD},aformat=channel_layouts=stereo,afade=t=out:st=${Math.max(0, len - 1.2).toFixed(3)}:d=1.2` : ''}`;
  if (info.audio) {
    f.push(`[0:a]atrim=0:${hookS.toFixed(3)},asetpts=N/SR/TB,aresample=48000,aformat=channel_layouts=stereo,${LOUD},aformat=channel_layouts=stereo,apad,atrim=0:${hookS.toFixed(3)},afade=t=out:st=${Math.max(0, hookS - 0.12).toFixed(3)}:d=0.12[ha]`);
    f.push(`${musicChain(rest)}[ma]`);
    f.push('[ha][ma]concat=n=2:v=0:a=1[aout]');
  } else {
    f.push(`${musicChain(total)}[aout]`);
  }
  await writeMp4(args, f, 'v', 'aout', total, pathIn(bid, outRel));
  return Math.round(total * 10) / 10;
}

/** A still from a clip (an absolute path) filling the Reel's frame, with a drawn overlay (a business file) on top: a
 *  clip style's preview, so the picker shows the person and the words together. */
export async function stillWith(bid: number, clip: string, overlayRel: string, outRel: string, at = 1): Promise<string> {
  const out = pathIn(bid, outRel);
  mkdirSync(dirname(out), { recursive: true });
  await ffmpeg(['-v', 'error', '-y', '-ss', String(at), '-i', clip, '-i', pathIn(bid, overlayRel), '-filter_complex',
    `[0:v]scale=${REEL_W}:${REEL_H}:force_original_aspect_ratio=increase,crop=${REEL_W}:${REEL_H},setsar=1[v];[1:v]scale=${REEL_W}:${REEL_H}[o];[v][o]overlay=0:0`,
    '-frames:v', '1', out], 30_000);
  return outRel;
}

/** Two 1080×1920 pictures (business files) as one: the middle half of each, one above the other, with a thin line
 *  between. A Hook + product preview: the hook on top, then what the Reel cuts to. */
export async function stackHalves(bid: number, topRel: string, bottomRel: string, outRel: string): Promise<string> {
  const out = pathIn(bid, outRel);
  mkdirSync(dirname(out), { recursive: true });
  await ffmpeg(['-v', 'error', '-y', '-i', pathIn(bid, topRel), '-i', pathIn(bid, bottomRel), '-filter_complex',
    `[0:v]scale=${REEL_W}:${REEL_H},crop=${REEL_W}:${REEL_H / 2}:0:160[t];[1:v]scale=${REEL_W}:${REEL_H},crop=${REEL_W}:${REEL_H / 2}:0:${REEL_H / 4}[b];[t][b]vstack,drawbox=y=${REEL_H / 2 - 4}:w=${REEL_W}:h=8:color=white@0.9:t=fill`,
    '-frames:v', '1', out], 30_000);
  return outRel;
}

/** A small JPEG still of a clip on this computer (absolute paths), made once: a picker's preview for a clip with no link. */
export async function clipPoster(clip: string, out: string, at = 1): Promise<string> {
  if (existsSync(out)) return out;
  mkdirSync(dirname(out), { recursive: true });
  await ffmpeg(['-v', 'error', '-y', '-ss', String(at), '-i', clip, '-frames:v', '1', '-vf', 'scale=270:-2', '-q:v', '5', out], 30_000);
  return out;
}

/** A still from the video (for its thumbnail in the dashboard), inside the business folder. */
export function posterOf(bid: number, videoRel: string, outRel: string, at = 1): Promise<string> {
  return new Promise((resolve, reject) => {
    const out = pathIn(bid, outRel);
    mkdirSync(dirname(out), { recursive: true });
    execFile(FFMPEG, ['-v', 'error', '-y', '-ss', String(at), '-i', pathIn(bid, videoRel), '-frames:v', '1', out], { timeout: 30_000 },
      (err) => (err || !existsSync(out) ? reject(new Error('Couldn’t take a still from the Reel.')) : resolve(outRel)));
  });
}

/**
 * Mix an external music file into an existing Reel MP4 without re-encoding video (`-c:v copy`), scaling
 * background clip sound by `videoVolume` (0..100) and the music track by `audioVolume` (0..100).
 */
export async function mixReelAudio(
  bid: number,
  srcRel: string,
  outRel: string,
  opts: { trackPath: string; audioVolume?: number; videoVolume?: number },
): Promise<void> {
  if (!FFMPEG) throw new Error('ffmpeg isn’t installed, so FlashForward can’t mix Reel audio.');
  const srcPath = pathIn(bid, srcRel);
  if (!existsSync(srcPath)) throw new Error('The Reel video file is missing.');
  if (!existsSync(opts.trackPath)) throw new Error('The music file is missing.');
  const info = await probe(srcPath);
  const dur = Math.max(1, info.seconds || 3);
  const aVol = Math.max(0, Math.min(1, Number(opts.audioVolume ?? 80) / 100));
  const vVol = Math.max(0, Math.min(1, Number(opts.videoVolume ?? 0) / 100));
  const fadeOutSt = Math.max(0, dur - 0.8).toFixed(3);
  const durS = dur.toFixed(3);

  const filters: string[] = [];
  if (info.audio && vVol > 0.01) {
    filters.push(`[0:a]atrim=0:${durS},asetpts=N/SR/TB,aresample=48000,aformat=channel_layouts=stereo,volume=${vVol.toFixed(2)}[va]`);
    filters.push(`[1:a]atrim=0:${durS},asetpts=N/SR/TB,aresample=48000,aformat=channel_layouts=stereo,volume=${aVol.toFixed(2)},afade=t=in:d=0.3,afade=t=out:st=${fadeOutSt}:d=0.8[ma]`);
    filters.push(`[va][ma]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[aout]`);
  } else {
    filters.push(`[1:a]atrim=0:${durS},asetpts=N/SR/TB,aresample=48000,aformat=channel_layouts=stereo,volume=${aVol.toFixed(2)},afade=t=in:d=0.3,afade=t=out:st=${fadeOutSt}:d=0.8[aout]`);
  }

  const out = pathIn(bid, outRel);
  mkdirSync(dirname(out), { recursive: true });
  const tmp = `${out}.mix.mp4`;
  try {
    await ffmpeg([
      '-hide_banner', '-loglevel', 'error', '-y',
      '-i', srcPath, '-stream_loop', '-1', '-i', opts.trackPath,
      '-filter_complex', filters.join(';'),
      '-map', '0:v:0', '-map', '[aout]',
      '-c:v', 'copy',
      '-c:a', 'aac', '-b:a', '128k', '-ar', '48000', '-ac', '2',
      '-t', durS, '-movflags', '+faststart', tmp,
    ], 120_000);
    if (!existsSync(tmp) || statSync(tmp).size < 10_000) throw new Error('ffmpeg wrote no mixed video.');
    rmSync(out, { force: true });
    renameSync(tmp, out);
  } finally {
    rmSync(tmp, { force: true });
  }
}
