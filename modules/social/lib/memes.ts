// Meme clips for the clip styles: files you put in modules/social/memes/ (local only), and clips listed by link in
// memes/index.json (built by scripts/meme-index.ts; committed, linking GIFs made for public use). A linked clip is
// downloaded the first time a post uses it and kept in memes/cache/. Flash picks a clip by its mood and name.
import { clipLibrary } from './clips.ts';

const memes = clipLibrary('memes', 'meme clip');

export const MEMES_DIR = memes.dir;
/** Every clip Flash may pick: files in the folder, then the linked ones. */
export const memeFiles = memes.files;
/** The folder a linked clip came from is its mood ("shock", "excited happy"); a file of your own has none. */
export const moodOf = (file: string) => memes.moodOf(file);
/** The clip on disk, downloading a linked one the first time. '' when it isn't one of the clips. */
export const memePath = memes.path;
/** The list Flash reads when it writes a meme post: clips grouped by mood, with optional descriptions. */
export const memeList = memes.list;
/** Full catalog of meme clips with preview URLs and moods, for the dashboard picker. */
export const memeCatalog = memes.catalog;
/** A clip at random for a post (skipping recent ones), and what a clip shows (its mood when it has no description). */
export const memePick = memes.pick;
export const memeDescribe = (file: string) => memes.describe(file) || `a reaction clip, mood: ${memes.moodOf(file)}`;
