// Read reports in the dedicated Chrome download folder or the owner's connected Chrome Downloads.
// Only consider recent files matching the expected report. ZIPs are read with the system's `unzip`.
import { readdirSync, statSync, readFileSync, renameSync, existsSync, unlinkSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { join, basename, extname } from 'node:path';
import { homedir } from 'node:os';

const run = promisify(execFile);
import { claudeProfiles, downloadPrefs, saveAsMessage } from '../../../src/chrome-doctor.ts';
/** Where the owner's own Chrome saves downloads (Claude in Chrome): its own folder when the owner chose one (app
 *  1.14.0; before, Flash only looked in ~/Downloads and never found the export), else ~/Downloads. */
export const downloadsDir = () => process.env.FF_DOWNLOADS || claudeProfiles().map((d) => downloadPrefs(d).folder).find(Boolean) || join(homedir(), 'Downloads');
/** Claude in Chrome's profiles that ask where to save each file (the "Save as" window), open ones first. */
export const askingProfiles = () => claudeProfiles().filter((d) => downloadPrefs(d).ask);
/** What to do when an export didn't arrive (1.14.0). FlashForward's own Chrome (`dir` given) saves where Flash reads;
 *  the owner's Chrome may ask where to save ("Save as"), or save somewhere Flash can't read. */
export function noDownloadHelp(dir?: string) {
  if (dir) return 'Try again in FlashForward Chrome.';
  const asking = askingProfiles();
  if (asking.length) return saveAsMessage(asking);
  return `Flash looks for it in ${downloadsDir().replace(homedir(), '~')}: check Chrome saves downloads there (Settings → Downloads) and that macOS lets FlashForward read that folder.`;
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function downloadReadError(error: NodeJS.ErrnoException, dir: string) {
  if (error.code !== 'EACCES' && error.code !== 'EPERM') return;
  if (dir !== downloadsDir()) throw new Error('FlashForward couldn’t read its Chrome download folder. Check access to the FlashForward installation and retry.');
  const help = process.platform === 'darwin'
    ? 'In System Settings → Privacy & Security → Files and Folders, allow Downloads access for the app running FlashForward, then retry.'
    : 'Allow FlashForward to read the folder where Chrome saves downloads, then retry.';
  throw new Error(`FlashForward was denied access to Chrome’s Downloads folder. ${help}`);
}

/** The newest finished download since `since` whose name matches, not in `used`; waits up to `waitMs` for it. */
export async function newDownload(since: number, name: RegExp, used: Set<string>, waitMs = 30_000, dir = downloadsDir()): Promise<string | null> {
  const t0 = Date.now();
  while (Date.now() - t0 < waitMs) {
    let found: { p: string; t: number } | null = null;
    try {
      for (const f of readdirSync(dir)) {
        if (!name.test(f) || /\.(crdownload|part|download)$/i.test(f)) continue;
        const p = join(dir, f);
        if (used.has(p)) continue;
        const t = statSync(p).mtimeMs;
        if (t >= since - 2000 && (!found || t > found.t)) found = { p, t };
      }
    } catch (error) { downloadReadError(error as NodeJS.ErrnoException, dir); return null; }
    if (found) { used.add(found.p); await sleep(500); return found.p; }
    await sleep(1000);
  }
  return null;
}

/** Text of a file, whatever its encoding (Keyword Planner writes UTF-16). */
export function textOf(buf: Buffer): string {
  if (buf[0] === 0xff && buf[1] === 0xfe) return buf.subarray(2).toString('utf16le');
  if (buf[0] === 0xfe && buf[1] === 0xff) return Buffer.from(buf.subarray(2)).swap16().toString('utf16le');
  return buf.toString('utf8').replace(/^﻿/, '');
}
export const readText = (path: string) => textOf(readFileSync(path));

/** The files inside a zip, and one of them as text. */
export async function zipList(zip: string): Promise<string[]> {
  const { stdout } = await run('unzip', ['-Z1', zip], { maxBuffer: 1 << 20 });
  return stdout.split('\n').map((s) => s.trim()).filter(Boolean);
}
export async function zipText(zip: string, file: string): Promise<string> {
  const { stdout } = await run('unzip', ['-p', zip, file], { encoding: 'buffer', maxBuffer: 64 << 20 });
  return textOf(stdout as unknown as Buffer);
}

/** CSV or TSV rows (quoted fields, doubled quotes). */
export function parseCsv(text: string, sep = ','): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}
/** Rows as objects, from the first row that has all the wanted headers (Planner puts two title lines first). */
export function table(rows: string[][], want: RegExp[]): Record<string, string>[] {
  const h = rows.findIndex((r) => want.every((w) => r.some((c) => w.test(c.trim()))));
  if (h < 0) return [];
  const head = rows[h].map((c) => c.trim());
  return rows.slice(h + 1).map((r) => Object.fromEntries(head.map((k, i) => [k, (r[i] ?? '').trim()])));
}
export const num = (s: string | undefined) => { const n = Number(String(s ?? '').replace(/[%,\s]/g, '')); return Number.isFinite(n) ? n : 0; };

/** After a run has read and saved an export, its files go to the Trash (2026-11-29), so a nightly read doesn't pile
 *  up zips in Downloads; they can still be put back. Only files inside Downloads that this run downloaded are ever
 *  passed here, and only after the save. A file that can't be moved (another disk, no Trash folder) stays put.
 *  Returns how many were moved. */
export function toTrash(files: string[]): number {
  const trash = process.platform === 'darwin' ? join(homedir(), '.Trash') : join(homedir(), '.local/share/Trash/files');
  if (!existsSync(trash)) return 0;
  let n = 0;
  for (const f of new Set(files)) {
    if (!f || !f.startsWith(downloadsDir() + '/') || !existsSync(f)) continue;
    let to = join(trash, basename(f));
    if (existsSync(to)) to = join(trash, `${basename(f, extname(f))} ${Date.now()}${extname(f)}`);
    try { renameSync(f, to); n++; } catch { /* stays in Downloads */ }
  }
  return n;
}

/** Every finished download since `since` whose name matches, oldest first (for a run that exports several files). */
export function downloadsSince(since: number, name: RegExp, dir = downloadsDir()): string[] {
  try {
    return readdirSync(dir).filter((f) => name.test(f) && !/\.(crdownload|part|download)$/i.test(f))
      .map((f) => ({ p: join(dir, f), t: statSync(join(dir, f)).mtimeMs })).filter((x) => x.t >= since - 2000)
      .sort((a, b) => a.t - b.t).map((x) => x.p);
  } catch (error) { downloadReadError(error as NodeJS.ErrnoException, dir); return []; }
}

/** Discard imported copies from FlashForward's own downloads, or use Trash for the connected Chrome profile. */
export function cleanExports(files: string[], appDir?: string) {
  if (!appDir) return toTrash(files);
  for (const file of files) {
    if (join(appDir, basename(file)) !== file) continue;
    try { unlinkSync(file); } catch { /* leave the copy if it can't be removed */ }
  }
}
