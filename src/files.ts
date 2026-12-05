// Each business's folder: what Flash writes and makes, as plain files you (and your own agent) can open.
//
//   data/businesses/<id>/
//     business/      what Claude read on the website
//     competitors/   how Flash found them; a weekly study of each
//     social/        research/, lessons.md, posts/<id>/ (images, caption, the prompts that made them)
//     library/       product photos found on the website
//
// Files hold the content; the `documents` table indexes them so the dashboard can list them and Flash can
// find them. Images and video stay out of Postgres.
import { mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, statSync } from 'node:fs';
import { dirname, join, normalize, resolve } from 'node:path';
import { ROOT } from './config.ts';
import { q } from './db.ts';

export const BUSINESSES = join(ROOT, 'data', 'businesses');

/** Absolute path inside a business's folder. Refuses paths that climb out of it. */
export function pathIn(bid: number, rel: string) {
  const base = join(BUSINESSES, String(bid));
  const p = resolve(base, normalize(rel).replace(/^(\.\.[/\\])+/, ''));
  if (p !== base && !p.startsWith(base + '/') && !p.startsWith(base + '\\')) throw new Error(`Not inside business ${bid}: ${rel}`);
  return p;
}

export function writeFile(bid: number, rel: string, data: string | Buffer) {
  const p = pathIn(bid, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, data);
  return p;
}
export function readText(bid: number, rel: string): string {
  const p = pathIn(bid, rel);
  return existsSync(p) ? readFileSync(p, 'utf8') : '';
}
export const exists = (bid: number, rel: string) => existsSync(pathIn(bid, rel));
export const ageDays = (bid: number, rel: string) => { const p = pathIn(bid, rel); return existsSync(p) ? (Date.now() - statSync(p).mtimeMs) / 864e5 : Infinity; };
/** The URL the dashboard loads a file from. */
export const mediaUrl = (bid: number, rel: string) => `/media/${bid}/${rel.split('/').map(encodeURIComponent).join('/')}`;

/** Write a markdown document and index it. */
export async function writeDoc(bid: number, d: { module: string; kind?: string; path: string; title: string; summary?: string; run?: number | null; body: string }) {
  writeFile(bid, d.path, d.body.endsWith('\n') ? d.body : `${d.body}\n`);
  const [r] = await q(`INSERT INTO documents (business_id, module, kind, path, title, summary, run_id) VALUES ($1, $2, $3, $4, $5, $6, $7)
                       ON CONFLICT (business_id, path) DO UPDATE SET title = EXCLUDED.title, summary = EXCLUDED.summary, kind = EXCLUDED.kind,
                         run_id = coalesce(EXCLUDED.run_id, documents.run_id), updated_at = now()
                       RETURNING id`, [bid, d.module, d.kind ?? 'research', d.path, d.title.slice(0, 200), (d.summary ?? '').slice(0, 500), d.run ?? null]);
  return r.id as number;
}

export async function listDocs(bid: number, module?: string, limit = 60) {
  return q(`SELECT id, module, kind, path, title, summary, run_id, created_at, updated_at FROM documents
            WHERE business_id = $1 AND ($2::text IS NULL OR module = $2) ORDER BY updated_at DESC LIMIT $3`, [bid, module ?? null, limit]);
}
export async function getDoc(bid: number, id: number) {
  const [d] = await q('SELECT id, module, kind, path, title, summary, updated_at FROM documents WHERE business_id = $1 AND id = $2', [bid, id]);
  return d ? { ...d, body: readText(bid, d.path) } : null;
}

/** Delete a business's folder (its rows go with the business in Postgres). */
export function removeFolder(bid: number) {
  rmSync(join(BUSINESSES, String(bid)), { recursive: true, force: true });
}

/** Today in local time, and the ISO week, for file names. */
export const today = () => new Date().toLocaleDateString('en-CA');
export function isoWeek(d = new Date()) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y = t.getUTCFullYear();
  const w = Math.ceil(((t.getTime() - Date.UTC(y, 0, 1)) / 864e5 + 1) / 7);
  return `${y}-W${String(w).padStart(2, '0')}`;
}
export const slug = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'x';
