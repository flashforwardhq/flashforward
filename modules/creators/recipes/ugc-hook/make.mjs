#!/usr/bin/env node
// UGC hook maker (Creators recipe): a hosted 9:16 creator clip from modules/social/ugc/index.json, the hook in plain
// white text with a dark outline in the lower-middle safe zone (the Social posts "UGC hook" look), then an optional
// 3-second ending card in the brand colour. Free: the clips are pre-made, only ffmpeg runs.
//
//   node make.mjs --clip surprised/01-surprised-hook.mp4 --hook "Stop doing this" [--sub "…"] \
//     [--ending "Save this for later" --cta "Try it free" --brand "Acme" --color "#ff6a1a"] --out /path/final.mp4
//   node make.mjs --list        the clips, by mood
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const UGC = resolve(HERE, '../../../social/ugc');
const INDEX = JSON.parse(readFileSync(join(UGC, 'index.json'), 'utf8'));
const FONT = '/System/Library/Fonts/Supplemental/Arial Black.ttf';
const FONT2 = '/System/Library/Fonts/Supplemental/Arial Bold.ttf';

const a = {};
for (let i = 2; i < process.argv.length; i++) {
  const k = process.argv[i].replace(/^--/, '');
  a[k] = process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[++i] : true;
}
if (a.list) {
  for (const it of INDEX.items) console.log(`${it.mood.padEnd(10)} ${it.file}  (${it.desc})`);
  process.exit(0);
}
const fail = (m) => { console.error(m); process.exit(1); };
if (!a.clip || !a.hook || !a.out) fail('Needs --clip, --hook and --out (see the top of this file).');
const item = INDEX.items.find((x) => x.file === a.clip);
if (!item) fail(`No clip ${a.clip}. Run with --list.`);

// The clip: cached next to the Social posts cache, downloaded the first time.
const cached = join(UGC, 'cache', item.file);
if (!existsSync(cached)) {
  mkdirSync(dirname(cached), { recursive: true });
  execFileSync('curl', ['-fsSL', '-o', cached, item.url], { stdio: 'inherit' });
}

/** Wrap to lines of at most n characters (drawtext doesn't wrap). */
const wrap = (s, n) => {
  const out = []; let line = '';
  for (const w of String(s).trim().split(/\s+/)) {
    if ((line + ' ' + w).trim().length > n && line) { out.push(line); line = w; } else line = (line + ' ' + w).trim();
  }
  if (line) out.push(line);
  return out.join('\n');
};
const tmp = mkdtempSync(join(tmpdir(), 'ugc-'));
const put = (name, text) => { const p = join(tmp, name); writeFileSync(p, text); return p.replace(/:/g, '\\:'); };
const hook = String(a.hook);
const size = hook.length <= 36 ? 66 : hook.length <= 60 ? 58 : hook.length <= 85 ? 50 : 44;
const hookFile = put('hook.txt', wrap(hook, Math.round(1000 / (size * 0.62))));
const lines = wrap(hook, Math.round(1000 / (size * 0.62))).split('\n').length;
const text = (file, font, px, y) => `drawtext=fontfile='${font}':textfile='${file}':fontsize=${px}:fontcolor=white:borderw=${Math.round(px / 16)}:bordercolor=black@0.6:shadowcolor=black@0.85:shadowx=0:shadowy=3:line_spacing=${Math.round(px * 0.14)}:text_align=center:x=(w-text_w)/2:y=${y}`;
// The text block sits with its bottom 480px above the frame's bottom (above Instagram's buttons).
const subH = a.sub ? 36 * 1.25 * wrap(a.sub, 38).split("\n").length + 40 : 0;
const hookH = lines * size * 1.36;
const top = Math.round(1920 - 480 - subH - hookH);
let vf = `scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1,${text(hookFile, FONT, size, top)}`;
if (a.sub) vf += `,${text(put('sub.txt', wrap(a.sub, 38)), FONT2, 36, Math.round(top + hookH + 40))}`;

const out = resolve(String(a.out));
mkdirSync(dirname(out), { recursive: true });
const main = a.ending ? join(tmp, 'main.mp4') : out;
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', cached, '-vf', vf, '-an', '-r', '30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'medium', '-crf', '19', main], { stdio: 'inherit' });

if (a.ending) {
  // Ending card: brand colour, the line, a white pill with the call to action, the brand name small at the bottom.
  const color = /^#?[0-9a-f]{6}$/i.test(String(a.color ?? '')) ? `0x${String(a.color).replace('#', '')}` : '0x111111';
  const lineFile = put('line.txt', wrap(a.ending, 20));
  const n = wrap(a.ending, 20).split('\n').length;
  let ef = `drawtext=fontfile='${FONT}':textfile='${lineFile}':fontsize=76:fontcolor=white:line_spacing=10:text_align=center:x=(w-text_w)/2:y=${Math.round(820 - n * 45)}`;
  if (a.cta) {
    const cta = put('cta.txt', String(a.cta));
    ef += `,drawbox=x=(iw-620)/2:y=1060:w=620:h=128:color=white@1:t=fill,drawtext=fontfile='${FONT}':textfile='${cta}':fontsize=48:fontcolor=${color}:x=(w-text_w)/2:y=1060+(128-text_h)/2`;
  }
  if (a.brand) ef += `,drawtext=fontfile='${FONT2}':textfile='${put('brand.txt', String(a.brand))}':fontsize=40:fontcolor=white@0.85:x=(w-text_w)/2:y=1700`;
  const end = join(tmp, 'end.mp4');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', `color=c=${color}:s=1080x1920:d=3:r=30`, '-vf', ef, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '19', end], { stdio: 'inherit' });
  const list = join(tmp, 'list.txt');
  writeFileSync(list, `file '${main}'\nfile '${end}'\n`);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', out], { stdio: 'inherit' });
}
rmSync(tmp, { recursive: true, force: true });
console.log(out);
