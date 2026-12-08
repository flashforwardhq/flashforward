// Instagram Audio API: searches commercially-usable tracks for Reels, picks a mood-matched track
// automatically, and formats `audio_configuration` for `publishReel`.
import { existsSync, mkdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../../../src/config.ts';
import * as conn from '../../../src/connectors.ts';
import { ig, igToken } from './posting.ts';
import { mixReelAudio } from './reel.ts';

export type IgAudioTrack = {
  audio_id: string;
  title: string;
  display_artist: string;
  duration_in_ms: number;
  download_url: string;
  cover_artwork_thumbnail_uri?: string;
  mood?: string;
  audio_volume?: number;
  video_volume?: number;
  baked?: boolean;
  source: 'ig_audio';
};

export const AUDIO_MOODS = ['upbeat', 'chill', 'warm', 'energetic', 'festive', 'acoustic'] as const;

export function parseIgAudio(raw: any, mood?: string): IgAudioTrack | null {
  const id = String(raw?.audio_id ?? '').trim();
  const dl = String(raw?.download_url ?? '').trim();
  if (!id || !dl) return null;
  return {
    audio_id: id,
    title: String(raw?.title ?? 'Untitled track').trim(),
    display_artist: String(raw?.display_artist ?? raw?.ig_username ?? '').trim(),
    duration_in_ms: Math.max(0, Number(raw?.duration_in_ms) || 0),
    download_url: dl,
    ...(raw?.cover_artwork_thumbnail_uri ? { cover_artwork_thumbnail_uri: String(raw.cover_artwork_thumbnail_uri) } : {}),
    ...(mood ? { mood } : {}),
    source: 'ig_audio',
  };
}

/** Whether this business can use Instagram's Audio API (requires Unified / Facebook login). */
export async function canIgAudio(bid: number): Promise<boolean> {
  const t = await igToken(bid);
  return !!t && t.token.base === conn.FB;
}

/** Search Meta's commercial-cleared music catalog (returns only tracks with `download_url` for preview). */
export async function searchIgAudio(bid: number, query: string, limit = 12, signal?: AbortSignal): Promise<IgAudioTrack[]> {
  const t = await igToken(bid);
  if (!t || t.token.base !== conn.FB) return [];
  const q = query.trim() || 'upbeat';
  const res = await ig('GET', 'ig_audio', t.token, { audio_type: 'music', user_id: t.user, search_query: q }, signal);
  const list: any[] = Array.isArray(res?.audio) ? res.audio : [];
  const out: IgAudioTrack[] = [];
  for (const raw of list) {
    const parsed = parseIgAudio(raw, q);
    if (parsed) out.push(parsed);
    if (out.length >= limit) break;
  }
  return out;
}

/** Pick a mood-matched track deterministically from `/ig_audio` (falls back to upbeat / chill if narrow query). */
export async function pickIgAudio(bid: number, mood: string, seed: string, signal?: AbortSignal): Promise<IgAudioTrack | null> {
  const tries = [...new Set([mood.trim(), 'upbeat', 'chill'].filter(Boolean))];
  for (const q of tries) {
    const tracks = await searchIgAudio(bid, q, 12, signal);
    if (!tracks.length) continue;
    let h = 0;
    for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return tracks[h % tracks.length];
  }
  return null;
}

/** JSON string for `POST /{user}/media`'s `audio_configuration` parameter, or undefined when none is set. */
export function audioConfigFor(audio: any): string | undefined {
  const id = String(audio?.audio_id ?? '').trim();
  if (!id) return undefined;
  const audio_volume = Math.max(0, Math.min(100, Math.round(Number(audio?.audio_volume ?? 80))));
  const video_volume = Math.max(0, Math.min(100, Math.round(Number(audio?.video_volume ?? 0))));
  return JSON.stringify({ audio_id: id, audio_volume, video_volume });
}

const MUSIC_CACHE = join(ROOT, 'data', 'music-cache');

/** Download (and cache locally) an Instagram `/ig_audio` track so it can be muxed straight into the MP4. */
export async function ensureAudioFile(audio: IgAudioTrack, bid?: number, signal?: AbortSignal): Promise<string> {
  const id = String(audio.audio_id ?? '').replace(/[^\w-]/g, '');
  if (!id) throw new Error('Audio track is missing an id.');
  const dest = join(MUSIC_CACHE, `${id}.mp4`);
  if (existsSync(dest) && statSync(dest).size > 1024) return dest;

  const dl = async (url: string) => {
    const res = await fetch(url, { signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(60_000)]) : AbortSignal.timeout(60_000) });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    return buf.length > 1024 ? buf : null;
  };

  let buf = audio.download_url ? await dl(audio.download_url).catch(() => null) : null;
  if (!buf && bid) {
    const freshList = await searchIgAudio(bid, audio.title || audio.mood || 'upbeat', 15, signal).catch(() => []);
    const match = freshList.find((x) => x.audio_id === audio.audio_id) ?? freshList[0];
    if (match?.download_url) buf = await dl(match.download_url).catch(() => null);
  }
  if (!buf) throw new Error('Couldn’t download that Instagram music track.');

  mkdirSync(MUSIC_CACHE, { recursive: true });
  const tmp = `${dest}.${Date.now()}.part`;
  try {
    writeFileSync(tmp, buf);
    renameSync(tmp, dest);
  } finally {
    rmSync(tmp, { force: true });
  }
  return dest;
}

/** Bake an `IgAudioTrack` directly into the Reel MP4 so Instagram publishes the exact mixed audio reliably. */
export async function bakeReelAudio(
  bid: number,
  dryRel: string,
  outRel: string,
  audio: IgAudioTrack,
  signal?: AbortSignal,
): Promise<{ video: string; audio: IgAudioTrack }> {
  const trackPath = await ensureAudioFile(audio, bid, signal);
  await mixReelAudio(bid, dryRel, outRel, {
    trackPath,
    audioVolume: audio.audio_volume,
    videoVolume: audio.video_volume,
  });
  return { video: outRel, audio: { ...audio, baked: true } };
}
