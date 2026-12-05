// Versions. FlashForward has one app version (package.json) and every module has its own.
//
// The app's major version is a promise to modules: within 1.x the core only adds to what a module can use
// (src/tools/types.ts and the helpers modules import), never removes or changes it. So a module versioned 1.y.z
// works on any app 1.x at or above its `requires`, and a module can ship a new version without an app release.
// A module that doesn't fit (another major, or it needs a newer app) is skipped with the reason, never loaded.
// The rules for bumping each number: AGENTS.md → Versions.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './config.ts';

export const APP_VERSION: string = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;

/** [major, minor, patch] of "1.2.3" (anything after the patch, like "-beta.1", is ignored); null if it isn't one. */
export function parse(v: string | undefined): [number, number, number] | null {
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec(String(v ?? '').trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** -1, 0 or 1, like a sort comparator. */
export function compare(a: [number, number, number], b: [number, number, number]): number {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  return 0;
}

/** Why a module can't run on this app, or '' when it fits. */
export function misfit(m: { id: string; version: string; requires?: string }, app = APP_VERSION): string {
  const a = parse(app), v = parse(m.version);
  if (!a) return `The app's version “${app}” isn't a version.`;
  if (!v) return `Module ${m.id} has no version (it says “${m.version ?? ''}”).`;
  if (v[0] !== a[0]) return `Module ${m.id} ${m.version} is for FlashForward ${v[0]}.x, and this is ${app}.`;
  const r = parse(m.requires ?? `${a[0]}.0.0`);
  if (!r) return `Module ${m.id} asks for app “${m.requires}”, which isn't a version.`;
  if (r[0] !== a[0]) return `Module ${m.id} needs FlashForward ${m.requires}, and this is ${app}.`;
  if (compare(r, a) > 0) return `Module ${m.id} ${m.version} needs FlashForward ${m.requires} or newer, and this is ${app}. Update FlashForward.`;
  return '';
}

/** Every module the app knows, loaded or skipped. Filled in by src/tools/index.ts. */
export type ModuleInfo = { id: string; name: string; version: string; requires: string; core: boolean; loaded: boolean; why: string };
export const MODULES: ModuleInfo[] = [];

/** The version of the module with this id ('' if unknown), for recording on runs and items. */
export const moduleVersion = (id: string) => MODULES.find((m) => m.id === id)?.version ?? '';
