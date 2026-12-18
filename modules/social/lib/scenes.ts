// Scene photos for the Green screen meme style: full-screen places (a cafe, a Mumbai local, a classroom at night…)
// that a reaction is keyed over. 1080×1920 JPEGs in modules/social/scenes/, described in scenes/index.json with
// their credit. They stay on this computer. Flash picks one by name, as text; the post gets a copy (sceneInto).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../../../src/config.ts';

export const SCENES_DIR = join(ROOT, 'modules', 'social', 'scenes');

export type SceneEntry = { file: string; setting: string; desc: string; credit?: { by?: string; source?: string; license?: string; page?: string } };

/** Every scene listed in index.json whose picture is on this computer. */
export function sceneList(): SceneEntry[] {
  try {
    const j = JSON.parse(readFileSync(join(SCENES_DIR, 'index.json'), 'utf8'));
    return (Array.isArray(j.items) ? j.items : []).filter((x: any) =>
      typeof x?.file === 'string' && /^[\w.-]+\.(jpe?g|png|webp)$/i.test(x.file) && existsSync(join(SCENES_DIR, x.file)))
      .map((x: any) => ({ file: x.file, setting: String(x.setting ?? 'other'), desc: String(x.desc ?? ''), credit: x.credit }));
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

/** The full path of a scene named in a post, or '' when it isn't one. */
export function scenePath(name: unknown): string {
  const n = String(name ?? '').trim();
  return sceneList().some((s) => s.file === n) ? join(SCENES_DIR, n) : '';
}
