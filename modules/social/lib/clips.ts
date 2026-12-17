// Shared clip-library loader for clip Reel styles (memes/ and ugc/). Local files in the folder and linked
// clips in index.json are indexed by mood/category; linked clips are fetched on first use into cache/.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { ROOT } from '../../../src/config.ts';

const VIDEO = /\.(mp4|mov|webm|m4v|gif)$/i;
const MAX_CLIP_BYTES = 30_000_000;

export type LinkedClip = { file: string; url: string; size?: number; desc?: string; mood?: string };

/** Create a clip library backed by `modules/social/<folder>/` (local files + optional `index.json` + `cache/`). */
export function clipLibrary(folder: string, label: string) {
  const dir = join(ROOT, 'modules', 'social', folder);
  const cache = join(dir, 'cache');

  const index = (): LinkedClip[] => {
    try {
      const j = JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8'));
      return (Array.isArray(j.items) ? j.items : []).filter(
        (x: any) => typeof x?.file === 'string' && /^https:\/\//.test(String(x?.url)) && VIDEO.test(x.file) && !x.file.includes('..'),
      );
    } catch { return []; }
  };

  const local = (): string[] => {
    try { return readdirSync(dir).filter((f) => VIDEO.test(f) && !f.startsWith('.')).sort(); } catch { return []; }
  };

  const files = (): string[] => [...local(), ...index().map((x) => x.file)];

  const moodOf = (file: string, explicit?: string) =>
    (explicit?.trim() || (file.includes('/') ? file.split('/')[0].replace(/[-_]+/g, ' ').toLowerCase() : 'your clips'));

  async function path(file: string, signal?: AbortSignal): Promise<string> {
    if (local().includes(file)) return join(dir, file);
    const link = index().find((x) => x.file === file);
    if (!link) return '';
    const p = join(cache, ...link.file.split('/'));
    if (existsSync(p)) return p;
    const res = await fetch(link.url, { signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(60_000)]) : AbortSignal.timeout(60_000) });
    if (!res.ok) throw new Error(`Couldn’t download the ${label} “${file}” (${res.status}).`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_CLIP_BYTES) throw new Error(`The ${label} “${file}” is too big.`);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, buf);
    return p;
  }

  function list(opts: { exclude?: string[]; seed?: string } = {}): string {
    const meta = new Map(index().map((x) => [x.file, x]));
    const skip = new Set((opts.exclude ?? []).map((x) => String(x).trim()).filter(Boolean));
    const seedStr = String(opts.seed ?? '');
    const rank = (s: string) => {
      let h = 2166136261;
      for (const ch of `${seedStr}|${s}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
      return h >>> 0;
    };
    const by = new Map<string, string[]>();
    for (const f of files()) {
      const x = meta.get(f);
      const m = moodOf(f, x?.mood);
      if (!by.has(m)) by.set(m, []);
      by.get(m)!.push(f);
    }
    const out: string[] = [];
    for (const [m, all] of by) {
      const fresh = all.filter((f) => !skip.has(f));
      const pool = fresh.length ? fresh : all;
      const ordered = seedStr ? [...pool].sort((a, b) => rank(a) - rank(b)) : pool;
      const fmt = ordered.map((f) => {
        const d = meta.get(f)?.desc ? String(meta.get(f)!.desc).trim() : '';
        const used = !fresh.length && skip.has(f) ? 'used recently' : '';
        const note = [d, used].filter(Boolean).join('; ');
        return note ? `\`${f}\` (${note})` : `\`${f}\``;
      });
      out.push(`- ${m}: ${fmt.join(', ')}`);
    }
    return out.join('\n') || '(none)';
  }

  function catalog(): Array<{ file: string; url: string; mood: string; desc: string }> {
    const meta = new Map(index().map((x) => [x.file, x]));
    return files().map((f) => {
      const x = meta.get(f);
      return { file: f, url: x?.url ?? '', mood: moodOf(f, x?.mood), desc: String(x?.desc ?? '').trim() };
    });
  }

  /** A clip at random, skipping `avoid` (recently used, or already turned down) while any other is left. */
  function pick(avoid: string[] = [], rand = Math.random): string {
    const all = files();
    const skip = new Set(avoid);
    const pool = all.filter((f) => !skip.has(f));
    const from = pool.length ? pool : all;
    return from.length ? from[Math.floor(rand() * from.length)] : '';
  }

  /** What a clip shows, from index.json (empty when it has no description). */
  const describe = (file: string) => String(index().find((x) => x.file === file)?.desc ?? '').trim();

  return { dir, files, moodOf, path, list, catalog, pick, describe };
}
