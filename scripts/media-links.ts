// Host Social posts' clip and scene libraries so every install has them (like the UGC clips): uploads the files in
// modules/social/{hooks,reactions,scenes}/ to R2 with rclone, checks each one opens at its public address, then writes
// its `url` and `size` into that folder's index.json (committed; the files themselves stay out of git).
//
//   node scripts/media-links.ts [--remote r2:flashforward-media] [--base https://pub-….r2.dev] [--only hooks,scenes] [--dry]
//
// Needs rclone with a remote that may write to the bucket. --dry shows what it would do and changes nothing.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const arg = (k: string, d: string) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const ugc = JSON.parse(readFileSync(join(ROOT, 'modules/social/ugc/index.json'), 'utf8'));
const REMOTE = arg('--remote', String(ugc.source ?? 'r2://flashforward-media').replace(/^r2:\/\/([^/]+).*/, 'r2:$1'));
const BASE = arg('--base', String(ugc.publicBase ?? '').replace(/\/[^/]+$/, ''));
const ONLY = arg('--only', 'hooks,reactions,scenes').split(',');
const DRY = process.argv.includes('--dry');
if (!/^https:\/\//.test(BASE)) throw new Error('No public address: pass --base https://….r2.dev');

for (const lib of ONLY) {
  const dir = join(ROOT, 'modules/social', lib);
  const p = join(dir, 'index.json');
  const j = JSON.parse(readFileSync(p, 'utf8'));
  let done = 0, missing = 0;
  for (const it of j.items) {
    const file = join(dir, ...String(it.file).split('/'));
    if (!existsSync(file)) { if (!it.url) missing++; continue; }
    const url = `${BASE}/${lib}/${it.file}`;
    const size = statSync(file).size;
    if (it.url === url && it.size === size) continue;
    if (DRY) { console.log(`would upload ${lib}/${it.file} → ${url}`); continue; }
    execFileSync('rclone', ['copyto', '--s3-no-check-bucket', file, `${REMOTE}/${lib}/${it.file}`], { stdio: 'inherit' });
    const res = await fetch(url, { method: 'HEAD' });
    if (!res.ok) throw new Error(`${url} doesn’t open (${res.status}): is the bucket public?`);
    it.url = url; it.size = size; done++;
  }
  if (!DRY) {
    j.source = `${REMOTE.replace(/^r2:/, 'r2://')}/${lib}`; j.publicBase = `${BASE}/${lib}`;
    writeFileSync(p, JSON.stringify(j, null, 1) + '\n');
  }
  console.log(`${lib}: ${done} uploaded${missing ? `, ${missing} listed but not on this computer` : ''}`);
}
