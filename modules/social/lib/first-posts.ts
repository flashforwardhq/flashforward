// A new business's first posts: once the owner has finished setting up with Flash (profile, competitors), Flash makes
// 4 different posts at once, so they see what it does straight away: a Show post as a Tweet with a picture, two
// Entertain Reels (a UGC hook, and a Green screen meme: a reaction keyed over a scene, with its sound), then a Show Reel
// as Hook + product (a hook clip, a cut to the business's pictures). Each goes on one of the
// next open calendar days, given the purpose it's made for, and is made at once (startNow: any hour, past the daily
// limit, tried once). The logo is looked for first, so the posts carry it rather than the business's name.
// The dashboard calls this from the onboarding chat (POST /api/b/<id>/onboarded → the `onboarded` route) and shows
// the 4 runs live there and in Ready for you. Done once per business: social/first-posts.json remembers the runs.
import * as store from '../../../src/store.ts';
import { readText, writeFile, exists, today } from '../../../src/files.ts';
import { collectPhotos, listPhotos } from '../../../src/media.ts';
import { planOf, addDays, ymd, type Purpose } from './plan.ts';
import * as data from './data.ts';
import { listStyles } from './styles.ts';
import { startSocial } from './shared.ts';
import { collectLogo, logoOf, ownersChoice, lastLooked } from './logo.ts';

export const FIRST_POSTS = 'social/first-posts.json';
export type FirstPost = { run: number; label: string; style: string; slot: number | null; day: string };

/** What the batch is made of, in the order they're made. A style that can't be made here (no meme clips on this
 *  computer, no ffmpeg) is replaced by the first of its fallbacks that can, never by a second UGC hook. */
export const KINDS: { label: string; style: string; purpose: Purpose; fallbacks: string[] }[] = [
  { label: 'Tweet with a picture', style: 'tweet-picture', purpose: 'show', fallbacks: ['tweet', '@post'] },
  { label: 'UGC hook Reel', style: 'ugc-hook-reel', purpose: 'entertain', fallbacks: ['slideshow-reel', '@reel'] },
  { label: 'Green screen meme Reel', style: 'green-screen-scene-reel', purpose: 'entertain', fallbacks: ['green-screen-meme-reel', 'tweet-reaction-reel', 'slideshow-reel', '@reel'] },
  { label: 'Hook + product Reel', style: 'hook-reel', purpose: 'show', fallbacks: ['slideshow-reel', '@reel'] },
];

/** How long the first posts wait for the logo: it's a few page loads, and the owner is watching the chat. */
const LOGO_WAIT_MS = 20_000;

export function firstPostsOf(bid: number): FirstPost[] | null {
  try { return exists(bid, FIRST_POSTS) ? JSON.parse(readText(bid, FIRST_POSTS)).posts ?? [] : null; } catch { return null; }
}

/** Start the first 4 posts (or return the ones already started). An empty list: nothing to start. */
export async function startFirstPosts(bid: number): Promise<{ runs: (FirstPost & { tool: string; title: string })[] }> {
  const shown = (l: FirstPost[]) => ({ runs: l.map((x) => ({ ...x, tool: 'social', title: x.label })) });
  const had = firstPostsOf(bid);
  if (had) return shown(had);
  const b = await store.getBusinessRow(bid);
  if (!b || b.settings?.tools?.social === false) return { runs: [] };
  // Only for a business that hasn't had posts yet.
  if ((await store.listItems(bid)).some((i) => i.tool === 'social')) { writeFile(bid, FIRST_POSTS, JSON.stringify({ at: today(), posts: [], why: 'Had posts already' })); return { runs: [] }; }

  // Logo and product photos first, so the first 4 posts (including Tweet with a picture and Hook + product) have real brand assets right away.
  if (b.site) {
    await Promise.all([
      !logoOf(bid) && !ownersChoice(bid) && !lastLooked(bid)
        ? collectLogo(bid, b.site, AbortSignal.timeout(LOGO_WAIT_MS)).catch(() => null)
        : null,
      !listPhotos(bid).length
        ? collectPhotos(bid, b.site, 24, AbortSignal.timeout(LOGO_WAIT_MS)).catch(() => null)
        : null,
    ]);
  }

  const p = planOf(b.settings);
  await data.ensureSlots(bid, p);
  const now = new Date();
  const open = (await data.listSlots(bid, ymd(addDays(now, 1)), ymd(addDays(now, 14)))).filter((s) => ['open', 'idea'].includes(s.state) && !s.item_id);
  const usable = new Set(listStyles().filter((s) => s.usable && !p.stylesOff.includes(s.id)).map((s) => s.id));
  const taken = new Set<number>();
  const posts: FirstPost[] = [];
  for (const k of KINDS) {
    const style = [k.style, ...k.fallbacks].find((id) => id.startsWith('@') || usable.has(id))!;
    // A day already meant for this purpose, else the next open one, given this purpose.
    const s = open.find((x) => !taken.has(x.id) && x.purpose === k.purpose) ?? open.find((x) => !taken.has(x.id)) ?? null;
    if (s) {
      taken.add(s.id);
      await data.setSlot(bid, s.id, { purpose: k.purpose, ending: '', ...(style.startsWith('@') ? {} : { style }) });
      s.purpose = k.purpose;
      s.ending = '';
    }
    const input: Record<string, unknown> = { style, first: true, ...(s ? { slot: s.id } : { noSlot: true, purpose: k.purpose }) };
    const run = await startSocial(bid, 'write_post', input, `Your first posts: ${k.label}`);
    posts.push({ run, label: k.label, style, slot: s?.id ?? null, day: s?.day ?? '' });
  }
  writeFile(bid, FIRST_POSTS, JSON.stringify({ at: today(), posts }, null, 2));
  return shown(posts);
}
