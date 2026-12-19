// Host Social posts' clip and scene libraries so every install has them (like the UGC clips): uploads the files in
// modules/social/{hooks,reactions,scenes}/ to R2 (Cloudflare API or rclone), checks each one opens at its public address, then writes
// its `url` and `size` into that folder's index.json (committed; the files themselves stay out of git).
//
//   node scripts/media-links.ts [--remote r2:flashforward-media] [--base https://pub-….r2.dev] [--only hooks,scenes] [--dry]
//
// Uploads with Cloudflare's API when CF_API_TOKEN (an API token with R2 write access) and CF_ACCOUNT_ID are set,
// else with rclone and a remote that may write to the bucket. --dry shows what it would do and changes nothing.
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
const TOKEN = process.env.CF_API_TOKEN ?? '', ACCOUNT = process.env.CF_ACCOUNT_ID ?? '';
const TYPES: Record<string, string> = { mp4: 'video/mp4', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' };

/** Put one file in the bucket, at `key`. */
async function put(file: string, key: string) {
  if (!TOKEN) { execFileSync('rclone', ['copyto', '--s3-no-check-bucket', file, `${REMOTE}/${key}`], { stdio: 'inherit' }); return; }
  const bucket = REMOTE.replace(/^r2:/, '');
  const url = `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/r2/buckets/${bucket}/objects/${key.split('/').map(encodeURIComponent).join('/')}`;
  const type = TYPES[key.split('.').pop()!.toLowerCase()] ?? 'application/octet-stream';
  const res = await fetch(url, { method: 'PUT', headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': type }, body: readFileSync(file) });
  if (!res.ok) throw new Error(`Uploading ${key} failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
}
if (!/^https:\/\//.test(BASE)) throw new Error('No public address: pass --base https://….r2.dev');

for (const lib of ONLY) {
  const dir = join(ROOT, 'modules/social', lib);
  const p = join(dir, 'index.json');
  const text = readFileSync(p, 'utf8'), indent = text.match(/\n( +)"/)?.[1].length ?? 2;   // keep the file's own indent
  const j = JSON.parse(text);
  let done = 0, missing = 0;
  for (const it of j.items) {
    const file = join(dir, ...String(it.file).split('/'));
    if (!existsSync(file)) { if (!it.url) missing++; continue; }
    const url = `${BASE}/${lib}/${it.file}`;
    const size = statSync(file).size;
    if (it.url === url && it.size === size) continue;
    if (DRY) { console.log(`would upload ${lib}/${it.file} → ${url}`); continue; }
    await put(file, `${lib}/${it.file}`);
    const res = await fetch(url, { method: 'HEAD' });
    if (!res.ok) throw new Error(`${url} doesn’t open (${res.status}): is the bucket public?`);
    it.url = url; it.size = size; done++;
  }
  if (!DRY) {
    j.source = `${REMOTE.replace(/^r2:/, 'r2://')}/${lib}`; j.publicBase = `${BASE}/${lib}`;
    writeFileSync(p, JSON.stringify(j, null, indent) + '\n');
  }
  console.log(`${lib}: ${done} uploaded${missing ? `, ${missing} listed but not on this computer` : ''}`);
}
