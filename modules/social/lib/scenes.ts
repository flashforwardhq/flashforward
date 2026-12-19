// Scene photos for the Green screen meme style: full-screen places (a cafe, a Mumbai local, a classroom at night…)
// that a reaction is keyed over. 1080×1920 JPEGs, described in modules/social/scenes/index.json with their credit.
// A scene with a `url` (hosted, so every install has it) is downloaded the first time a post uses it and kept in
// scenes/cache/; one without is a file in the folder itself. Flash picks one by name, as text; the post gets a copy.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../../../src/config.ts';

export const SCENES_DIR = join(ROOT, 'modules', 'social', 'scenes');
const CACHE = join(SCENES_DIR, 'cache');
const NAME = /^[\w.-]+\.(jpe?g|png|webp)$/i;
const MAX_BYTES = 8_000_000;

export type SceneEntry = { file: string; setting: string; desc: string; url?: string; credit?: { by?: string; source?: string; license?: string; page?: string } };

/** Every scene in index.json that this computer has or can download. */
export function sceneList(): SceneEntry[] {
  try {
    const j = JSON.parse(readFileSync(join(SCENES_DIR, 'index.json'), 'utf8'));
    return (Array.isArray(j.items) ? j.items : []).filter((x: any) =>
      typeof x?.file === 'string' && NAME.test(x.file) && (/^https:\/\//.test(String(x.url)) || existsSync(join(SCENES_DIR, x.file))))
      .map((x: any) => ({ file: x.file, setting: String(x.setting ?? 'other'), desc: String(x.desc ?? ''), ...(/^https:\/\//.test(String(x.url)) ? { url: String(x.url) } : {}), credit: x.credit }));
  } catch { return []; }
}

/** The scenes as text, grouped by setting: what Flash reads to pick one. Shuffled every time, so the same scenes
 *  aren't picked for every business. */
export function sceneMenu(rand = Math.random): string {
  const by = new Map<string, string[]>();
  const all = sceneList();
  for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
  for (const s of all) {
    if (!by.has(s.setting)) by.set(s.setting, []);
    by.get(s.setting)!.push(`\`${s.file}\` (${s.desc})`);
  }
  return [...by].map(([k, v]) => `- ${k}: ${v.join(', ')}`).join('\n') || '(none)';
}

/** The full path of a scene named in a post (downloading it the first time), or '' when it isn't one. */
export async function scenePath(name: unknown, signal?: AbortSignal): Promise<string> {
  const n = String(name ?? '').trim();
  const s = sceneList().find((x) => x.file === n);
  if (!s) return '';
  const local = join(SCENES_DIR, s.file);
  if (existsSync(local)) return local;
  const cached = join(CACHE, s.file);
  if (existsSync(cached)) return cached;
  if (!s.url) return '';
  const res = await fetch(s.url, { signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(60_000)]) : AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`Couldn’t download the scene “${s.file}” (${res.status}).`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_BYTES) throw new Error(`The scene “${s.file}” is too big.`);
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(cached, buf);
  return cached;
}
