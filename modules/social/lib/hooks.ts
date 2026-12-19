// Hook clips for the hook-clip styles (Hook + product): files in modules/social/hooks/ (by mood), described in
// hooks/index.json. They stay on this computer; nothing is downloaded.
import { clipLibrary } from './clips.ts';

const hooks = clipLibrary('hooks', 'hook clip');

/** Words already burned into a hook (so nothing is written over them), '' when it has none. */
export const hookCaption = (file: string) => String(hooks.entry(file)?.caption ?? '').trim();
/** What a hook shows, how long it is, and any words already on it: what Flash reads when it picks one. */
const full = (file: string, desc: string) => {
  const e = hooks.entry(file);
  const cap = hookCaption(file);
  return [desc, e?.seconds ? `${e.seconds} s.` : '', cap ? `Already has words on screen (“${cap}”): write no hook words over it.` : ''].filter(Boolean).join(' ');
};

export const hookFiles = hooks.files;
export const hookPath = hooks.path;
export const hookCatalog = () => hooks.catalog().map((c) => ({ ...c, desc: full(c.file, c.desc) }));
export const hookPick = hooks.pick;
export const hookDescribe = (file: string) => full(file, hooks.describe(file));
