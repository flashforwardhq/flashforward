// Green-screen reaction clips for the Green screen meme style (maker `scene-clip`): short reactions with their own
// sound, in modules/social/reactions/, described in reactions/index.json (what happens and what's said). They stay
// on this computer; nothing is downloaded.
import { clipLibrary } from './clips.ts';

const reactions = clipLibrary('reactions', 'reaction clip');

/** What a reaction shows and says, how long it is, and any words already on it: what Flash reads when it picks one. */
const full = (file: string, desc: string) => {
  const e = reactions.entry(file);
  const cap = String(e?.caption ?? '').trim();
  return [desc, e?.seconds ? `${e.seconds} s.` : '', cap ? `Already has words on it (“${cap}”).` : ''].filter(Boolean).join(' ');
};

export const reactionFiles = reactions.files;
export const reactionPath = reactions.path;
export const reactionCatalog = () => reactions.catalog().map((c) => ({ ...c, desc: full(c.file, c.desc) }));
export const reactionPick = reactions.pick;
export const reactionDescribe = (file: string) => full(file, reactions.describe(file));
