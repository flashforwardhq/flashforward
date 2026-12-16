// Build the meme index (modules/social/memes/index.json) from folders of a public GitHub repo. Nothing is downloaded
// here: the index holds links, and a clip is fetched (and kept in memes/cache/) only when a post uses it. The
// committed index links swayam1998/animated-gifs-1 (GIFs made by its owner for public use); for any other repo,
// whether a clip may be posted is up to you: check its licence.
//
//   node scripts/meme-index.ts <owner/repo> <folder,folder,…> [--branch master] [--skip "<regex>"]
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../src/config.ts';

const [repo, folders = ''] = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && !all[i - 1]?.startsWith('--'));
const opt = (k: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : ''; };
if (!/^[\w.-]+\/[\w.-]+$/.test(repo ?? '') || !folders) {
  console.error('Usage: node scripts/meme-index.ts <owner/repo> <folder,folder,…> [--branch master] [--skip "<regex>"]');
  process.exit(1);
}
const branch = opt('branch') || 'master';
// Names that don't belong on a business's account, skipped by default (add your own with --skip).
const SKIP = new RegExp([
  'porn', 'lemon.?party', 'sex', 'nsfw', 'nude', 'naked', 'boob', 'dick', 'penis', 'fuck', 'shit', 'bitch', 'drug', 'weed',
  'cocaine', 'drunk', 'beer', 'nazi', 'hitler', 'trump', 'obama', 'hillary', 'clinton', 'biden', 'putin', 'gun', 'shoot', 'kill', 'blood',
  opt('skip'),
].filter(Boolean).join('|'), 'i');
const want = new Set(folders.split(',').map((f) => f.trim()).filter(Boolean));

const res = await fetch(`https://api.github.com/repos/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`, { headers: { 'User-Agent': 'FlashForward', Accept: 'application/vnd.github+json' } });
if (!res.ok) { console.error(`GitHub: ${res.status} ${await res.text()}`); process.exit(1); }
const tree: any = await res.json();
const items: { file: string; url: string; size: number }[] = [];
let skipped = 0;
for (const t of tree.tree ?? []) {
  if (t.type !== 'blob' || !/\.(gif|mp4|webm)$/i.test(t.path)) continue;
  const folder = t.path.split('/')[0];
  if (!want.has(folder) || t.path.split('/').length !== 2) continue;
  if (SKIP.test(t.path) || t.size > 30_000_000) { skipped++; continue; }
  items.push({ file: t.path, url: `https://raw.githubusercontent.com/${repo}/${encodeURIComponent(branch)}/${t.path.split('/').map(encodeURIComponent).join('/')}`, size: t.size });
}
const out = join(ROOT, 'modules', 'social', 'memes', 'index.json');
writeFileSync(out, `${JSON.stringify({ source: `https://github.com/${repo}`, branch, built: new Date().toISOString(), folders: [...want], items }, null, 2)}\n`);
console.log(`${items.length} clips from ${want.size} folders indexed (${skipped} skipped by name or size) → modules/social/memes/index.json`);
