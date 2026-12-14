// The agent sessions on this computer a creator can turn into a style: Claude Code (~/.claude/projects/<folder>/*.jsonl)
// and Codex (~/.codex/sessions/YYYY/MM/DD/*.jsonl). Read here, on this computer only: nothing is sent anywhere until the
// creator picks one and Flash reads it (the onboard step).
import { existsSync, readdirSync, statSync, openSync, readSync, closeSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, basename, isAbsolute, resolve } from 'node:path';

export type Session = { path: string; agent: 'claude' | 'codex'; folder: string; title: string; at: string; kb: number };

const HOME = homedir();
const CLAUDE = join(HOME, '.claude', 'projects');
const CODEX = join(HOME, '.codex', 'sessions');
const MEDIA = /\.(mp4|mov|webm|m4v|gif|png|jpe?g|webp|mp3|wav|m4a)$/i;

/** Only files inside the two session folders can be read (the path comes from the dashboard). */
export function isSessionPath(p: string) {
  if (!isAbsolute(p) || !p.endsWith('.jsonl')) return false;
  const r = resolve(p);
  return r.startsWith(CLAUDE + '/') || r.startsWith(CODEX + '/');
}

function head(p: string, bytes = 96_000) {
  const fd = openSync(p, 'r');
  try { const b = Buffer.alloc(bytes); const n = readSync(fd, b, 0, bytes, 0); return b.subarray(0, n).toString('utf8'); }
  finally { closeSync(fd); }
}
const lines = (s: string) => s.split('\n').flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
/** Text the person typed, without the wrappers agents add (<command-name>, <environment_context>, system reminders). */
const typed = (s: string) => /^\s*</.test(s) || s.startsWith('Caveat:') ? '' : s.trim();

function textOf(content: any): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.filter((c) => c?.type === 'text' || c?.type === 'input_text' || c?.type === 'output_text').map((c) => c.text).join('\n');
  return '';
}

function walk(dir: string, depth: number, out: string[]) {
  if (!existsSync(dir)) return;
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    let st; try { st = statSync(p); } catch { continue; }
    if (st.isDirectory() && depth > 0) walk(p, depth - 1, out);
    else if (n.endsWith('.jsonl') && st.size > 8_000) out.push(p);
  }
}

/** The newest sessions, with the folder they ran in and the first thing the person asked. */
export function listSessions(limit = 30): Session[] {
  const files: string[] = [];
  walk(CLAUDE, 1, files);
  walk(CODEX, 3, files);
  const newest = files.map((p) => ({ p, st: statSync(p) })).sort((a, b) => b.st.mtimeMs - a.st.mtimeMs).slice(0, limit);
  return newest.map(({ p, st }) => {
    const agent = p.startsWith(CODEX) ? 'codex' as const : 'claude' as const;
    let folder = '', title = '';
    for (const d of lines(head(p))) {
      if (agent === 'claude') {
        folder ||= d.cwd ?? '';
        if (!title && d.type === 'user' && !d.isMeta) title = typed(textOf(d.message?.content));
      } else {
        folder ||= d.payload?.cwd ?? '';
        if (!title && d.type === 'response_item' && d.payload?.type === 'message' && d.payload.role === 'user') title = typed(textOf(d.payload.content));
      }
      if (folder && title) break;
    }
    return { path: p, agent, folder, title: title.replace(/\s+/g, ' ').slice(0, 140) || '(no message)', at: st.mtime.toISOString(), kb: Math.round(st.size / 1024) };
  });
}

/**
 * The session as a readable transcript for Flash: what the person asked, what the agent said, and every tool call with
 * a short version of its input. Tool outputs and thinking are left out (they're long and rarely needed to see the
 * workflow). Long sessions keep their start and their end. Also lists the media files the session mentions that still
 * exist, newest first: one of them is usually the finished video or asset.
 */
export function condense(p: string, max = 70_000): { text: string; media: string[]; folder: string } {
  const out: string[] = [];
  const seen = new Set<string>();
  let folder = '';
  const short = (v: unknown) => { const s = typeof v === 'string' ? v : JSON.stringify(v ?? ''); return s.length > 400 ? `${s.slice(0, 400)}…` : s; };
  // Absolute paths, and relative ones like `out/final.mp4` (resolved against the session's folder and its subfolders below).
  const note = (s: string) => { for (const m of s.replace(/\\n/g, ' ').matchAll(/(?:^|[\s"'`=(:])((?:\.{0,2}\/)?[\w.@~-]+(?:\/[\w.@ -]*?[\w.@-])*\.(?:mp4|mov|webm|m4v|gif|png|jpe?g|webp|mp3|wav|m4a))\b/gi)) seen.add(m[1]); };
  for (const d of lines(readFileSync(p, 'utf8'))) {
    if (d.type === 'user' && !d.isMeta) {
      folder ||= d.cwd ?? '';
      const c = d.message?.content;
      const t = typed(textOf(c));
      if (t) out.push(`\n## PERSON\n${t}`);
      if (Array.isArray(c)) for (const r of c) if (r?.type === 'tool_result') note(textOf(r.content) || String(r.content ?? ''));
    } else if (d.type === 'assistant') {
      for (const c of d.message?.content ?? []) {
        if (c?.type === 'text' && c.text.trim()) out.push(`AGENT: ${c.text.trim()}`);
        if (c?.type === 'tool_use') { const s = short(c.input); note(s); out.push(`TOOL ${c.name}: ${s}`); }
      }
    } else if (d.type === 'session_meta') folder ||= d.payload?.cwd ?? '';
    else if (d.type === 'response_item') {
      const pl = d.payload ?? {};
      if (pl.type === 'message' && pl.role === 'user') { const t = typed(textOf(pl.content)); if (t) out.push(`\n## PERSON\n${t}`); }
      else if (pl.type === 'message' && pl.role === 'assistant') { const t = textOf(pl.content).trim(); if (t) out.push(`AGENT: ${t}`); }
      else if (pl.type === 'function_call' || pl.type === 'custom_tool_call') { const s = short(pl.arguments ?? pl.input); note(s); out.push(`TOOL ${pl.name}: ${s}`); }
      else if (pl.type === 'function_call_output' || pl.type === 'custom_tool_call_output') note(JSON.stringify(pl.output ?? ''));
    }
  }
  let text = out.join('\n');
  if (text.length > max) text = `${text.slice(0, max * 0.4)}\n\n[… the middle of the session is left out …]\n\n${text.slice(-max * 0.6)}`;
  // Where a relative path could be: the session's folder, or one folder down (`cd launch-video && … out/x.mp4`).
  const bases = folder && existsSync(folder) ? [folder, ...readdirSync(folder).filter((n) => !n.startsWith('.') && n !== 'node_modules').map((n) => join(folder, n)).filter((d) => { try { return statSync(d).isDirectory(); } catch { return false; } })] : [];
  const found = new Set<string>();
  for (const f of seen) {
    if (!MEDIA.test(f)) continue;
    const tries = isAbsolute(f) ? [f] : bases.map((b) => resolve(b, f));
    for (const t of tries) { try { if (statSync(t).isFile()) { found.add(t); break; } } catch { /* not there */ } }
  }
  // Videos first (the usual final output), then pictures; newest first; scratch files in /tmp last.
  const rank = (f: string) => (f.startsWith('/tmp/') || f.startsWith('/private/tmp/') ? 2 : /\.(mp4|mov|webm|m4v)$/i.test(f) ? 0 : 1);
  const media = [...found].map((f) => ({ f, r: rank(f), t: statSync(f).mtimeMs })).sort((a, b) => a.r - b.r || b.t - a.t).map((x) => x.f).slice(0, 20);
  return { text, media, folder };
}

export const fileName = (p: string) => basename(p);
