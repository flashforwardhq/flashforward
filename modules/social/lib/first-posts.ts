// A new business's first posts: once the owner has finished setting up with Flash (profile, competitors), Flash makes
// 3 different posts at once, so they see what it does straight away: a picture post (with a real photo when the
// library has one), a UGC hook Reel and a GIF Reel. Each goes on one of the next open calendar days, with a purpose
// its style fits, and is made at once (startNow: any hour, past the daily limit, tried once).
// The dashboard calls this from the onboarding chat (POST /api/b/<id>/onboarded → the `onboarded` route) and shows
// the 3 runs live there and in Ready for you. Done once per business: social/first-posts.json remembers the runs.
import * as store from '../../../src/store.ts';
import { readText, writeFile, exists, today } from '../../../src/files.ts';
import { planOf, addDays, ymd, type Purpose } from './plan.ts';
import * as data from './data.ts';
import { listStyles } from './styles.ts';
import { startSocial } from './shared.ts';

export const FIRST_POSTS = 'social/first-posts.json';
export type FirstPost = { run: number; label: string; style: string; slot: number | null; day: string };

/** What the batch is made of, in the order they're made (quickest first). */
const KINDS = [
  { label: 'Picture post', style: '@post', fallback: '@post' },
  { label: 'UGC hook Reel', style: 'ugc-hook-reel', fallback: '@reel' },
  { label: 'GIF Reel', style: 'green-screen-meme-reel', fallback: '@reel' },
] as const;

export function firstPostsOf(bid: number): FirstPost[] | null {
  try { return exists(bid, FIRST_POSTS) ? JSON.parse(readText(bid, FIRST_POSTS)).posts ?? [] : null; } catch { return null; }
}

/** Start the first 3 posts (or return the ones already started). An empty list: nothing to start. */
export async function startFirstPosts(bid: number): Promise<{ runs: (FirstPost & { tool: string; title: string })[] }> {
  const shown = (l: FirstPost[]) => ({ runs: l.map((x) => ({ ...x, tool: 'social', title: x.label })) });
  const had = firstPostsOf(bid);
  if (had) return shown(had);
  const b = await store.getBusinessRow(bid);
  if (!b || b.settings?.tools?.social === false) return { runs: [] };
  // Only for a business that hasn't had posts yet.
  if ((await store.listItems(bid)).some((i) => i.tool === 'social')) { writeFile(bid, FIRST_POSTS, JSON.stringify({ at: today(), posts: [], why: 'Had posts already' })); return { runs: [] }; }

  const p = planOf(b.settings);
  await data.ensureSlots(bid, p);
  const now = new Date();
  const open = (await data.listSlots(bid, ymd(addDays(now, 1)), ymd(addDays(now, 14)))).filter((s) => ['open', 'idea'].includes(s.state) && !s.item_id);
  const usable = listStyles().filter((s) => s.usable && !p.stylesOff.includes(s.id));
  const taken = new Set<number>();
  const posts: FirstPost[] = [];
  // The pickiest styles choose their day first (the GIF Reel only fits some purposes), then they're made in order.
  const plan = KINDS.map((k) => {
    const st = usable.find((s) => s.id === k.style);
    return { ...k, style: k.style.startsWith('@') || st ? k.style : k.fallback, purposes: (st?.purposes ?? []) as Purpose[] };
  });
  const picks = new Map<string, data.Slot | null>();
  for (const k of [...plan].sort((a, b) => (a.purposes.length || 99) - (b.purposes.length || 99))) {
    const fits = (s: data.Slot) => !taken.has(s.id) && (!k.purposes.length || k.purposes.includes(s.purpose));
    const s = open.find(fits) ?? open.find((x) => !taken.has(x.id)) ?? null;
    if (s) {
      taken.add(s.id);
      // No day with a purpose this style fits: give the day one it does.
      if (k.purposes.length && !k.purposes.includes(s.purpose)) { await data.setSlot(bid, s.id, { purpose: k.purposes[0] }); s.purpose = k.purposes[0]; }
      await data.setSlot(bid, s.id, { style: k.style });
    }
    picks.set(k.label, s);
  }
  for (const k of plan) {
    const s = picks.get(k.label) ?? null;
    const input: Record<string, unknown> = { style: k.style, first: true, ...(s ? { slot: s.id } : { noSlot: true }), ...(k.label === 'Picture post' ? { photo: true } : {}) };
    const run = await startSocial(bid, 'write_post', input, `Your first posts: ${k.label}`);
    posts.push({ run, label: k.label, style: k.style, slot: s?.id ?? null, day: s?.day ?? '' });
  }
  writeFile(bid, FIRST_POSTS, JSON.stringify({ at: today(), posts }, null, 2));
  return shown(posts);
}
