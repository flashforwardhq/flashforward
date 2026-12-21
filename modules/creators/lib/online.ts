// Creators online: a style on flashforward.site, and its orders coming to this computer.
//
//   publish()   the style's public side goes up: name, line, what buyers fill in, the sample (and a still of it for the
//               link's preview card), and how people get it (which shares, all or any, the creator's post, free a day).
//               The recipe, prompts, tools, keys and the creator's files never do.
//   the poll    every 10 s (src/online.ts), new orders come down: each becomes a request in Creators → Sell and a task
//               in Ready for you. The creator accepts or declines each one; nothing starts before that.
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { promisify } from 'node:util';
import { q } from '../../../src/db.ts';
import { pathIn } from '../../../src/files.ts';
import * as store from '../../../src/store.ts';
import { siteCall, siteUpload, onlinePoll } from '../../../src/online.ts';

export const orderTask = (order: number) => `creators-order-${order}`;
const WAYS = ['quote', 'reply', 'post', 'repost', 'follow'];
const clean = (v: unknown, n = 400) => String(v ?? '').trim().slice(0, n);
const slugify = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-').slice(0, 50) || 'style';

export async function publish(bid: number, s: any, b: any) {
  const slug = slugify(clean(b.slug, 60) || s.slug || s.title);
  const ways = (Array.isArray(b.ways) ? b.ways : []).filter((w: string) => WAYS.includes(w));
  if (!ways.length) throw new Error('Turn on at least one way to get it.');
  const options = { ways, match: b.match === 'all' ? 'all' : 'any', post: clean(b.post, 200), word: clean(b.word, 30),
    free_per_day: Math.max(1, Math.min(500, Math.round(Number(b.free_per_day) || 5))) };
  // The sample, once per change: it goes up again only when the style's sample is new since it was last published.
  let sample = '';
  let poster = '';
  if (s.sample && (!s.online || b.resample !== false)) {
    const file = pathIn(bid, s.sample);
    if (existsSync(file)) {
      sample = (await siteUpload(bid, file)).url;
      if (/\.(mp4|mov|webm|m4v)$/i.test(file)) {
        const still = pathIn(bid, `${s.folder}/poster.jpg`);
        try {
          await promisify(execFile)('ffmpeg', ['-y', '-loglevel', 'error', '-ss', '1', '-i', file, '-frames:v', '1', '-vf', 'scale=720:-2', still], { timeout: 30_000 });
          poster = (await siteUpload(bid, still)).url;
        } catch { /* no still: the card shows without a picture */ }
      }
    }
  }
  const inputs = (s.inputs ?? []).map((i: any) => ({ name: clean(i.name, 80), why: clean(i.why, 200), required: !!i.required }));
  const r = await siteCall(bid, 'publish', { slug, title: clean(b.title, 80) || s.title, line: clean(b.line, 300) || s.line, makes: s.makes,
    inputs, options, sample, poster });
  await q(`UPDATE creator_styles SET slug = $2, online = true, online_url = $3, options = $4, updated_at = now() WHERE id = $1`,
    [s.id, slug, r.url, JSON.stringify(options)]);
  return { url: r.url };
}

/** What the buyer asked for, as the brief the job reads (their words, as data). */
function brief(o: any) {
  const lines = Object.entries(o.inputs ?? {}).map(([k, v]) => `- **${k}**: ${String(v)}`);
  return `${lines.join('\n')}${o.note ? `\n\n${o.note}` : ''}`.trim();
}

/** New orders from flashforward.site, for each connected business. */
onlinePoll('creators', async (bids) => {
  for (const bid of bids) {
    const { orders } = await siteCall(bid, 'inbox');
    for (const o of orders ?? []) {
      const [style] = await q(`SELECT id, title FROM creator_styles WHERE business_id = $1 AND slug = $2 ORDER BY id LIMIT 1`, [bid, String(o.slug)]);
      if (!style) continue; // a style published from another computer: that one picks it up
      const [row] = await q(`INSERT INTO creator_orders (style_id, buyer_id, brief, remote_id, buyer_name, inputs, files, way, shares)
        VALUES ($1, NULL, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (remote_id) DO NOTHING RETURNING id`,
      [style.id, brief(o), Number(o.id), clean(o.buyer, 40), JSON.stringify(o.inputs ?? {}), JSON.stringify(o.files ?? []), String(o.way || 'share'), JSON.stringify(o.shares ?? [])]);
      await siteCall(bid, 'state', { id: Number(o.id), state: 'seen' });
      if (!row) continue;
      await store.putTask(bid, { id: orderTask(Number(row.id)), kind: 'decide', tool: 'creators', flow: 'creators_order', order: Number(row.id),
        title: `New order for “${style.title}” from ${o.buyer ? `@${o.buyer}` : 'someone on X'}: accept or decline` });
    }
  }
});
