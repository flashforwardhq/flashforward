// Social posts: what every step shares: the skills, the brief Flash gets about the business, small constants.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../../../src/config.ts';
import { relay } from '../../../src/flash.ts';
import { startNow } from '../../../src/heartbeat.ts';
import * as store from '../../../src/store.ts';
import { readText, listDocs } from '../../../src/files.ts';
import { type StepContext } from '../../../src/tools/types.ts';
import { PURPOSE, dateOf, type Purpose, type Ending } from './plan.ts';
import * as data from './data.ts';

export const skill = (name: string) => readFileSync(join(ROOT, 'modules', 'social', 'skills', name), 'utf8');
export const LESSONS = 'social/lessons.md';
export const MAX_WAITING = 6; // don't pile up posts you haven't looked at
export const READ_ONLY_CHROME = ['tabs_context_mcp', 'tabs_create_mcp', 'navigate', 'get_page_text', 'find', 'read_page', 'tabs_close_mcp'];
export const DAY = (d: string) => dateOf(d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

export const startSocial = (bid: number, step: string, input: Record<string, unknown>, why: string) => startNow(bid, 'social', step, input, why);

// ---------------------------------------------------------------- what Flash knows, for every prompt
export async function brief(bid: number, skip = '') {
  const [b, facts, rivals, items] = await Promise.all([store.getBusinessRow(bid), store.factsText(bid), store.listCompetitors(bid), store.listItems(bid)]);
  const mine = rivals.filter((r) => r.status === 'kept' || r.status === 'added');
  const study = await latestDoc(bid, 'social', 'research', 'Instagram study');
  // A post being made again in another style isn't a "recent post" to avoid repeating.
  const recent = items.filter((i) => i.tool === 'social' && i.kind === 'post' && i.id !== skip && i.status !== 'discarded').slice(-12);
  return {
    b: b!,
    text: `The business: ${b!.name}${b!.site ? ` (${b!.site})` : ''}.

What FlashForward knows about it ("Your business"):
${facts.slice(0, 10000) || '(very little yet)'}

Competitors: ${mine.map((r) => r.name).join(', ') || '(none confirmed yet)'}.

${study ? `The latest study of competitors' Instagram posts:\n${study.slice(0, 4000)}\n` : 'No study of competitors\' posts yet.\n'}
Lessons so far (social/lessons.md):
${readText(bid, LESSONS).slice(0, 3500) || '(none yet)'}

Recent posts (don't repeat them): ${recent.map((i) => `"${i.title}"${i.purpose ? ` (${i.purpose}${i.styleName ? `, ${i.styleName}` : ''})` : ''} ${i.status}`).join('; ') || 'none'}.`,
  };
}
export async function latestDoc(bid: number, module: string, kind: string, titleStart: string) {
  const docs = await listDocs(bid, module, 30);
  const d = docs.find((x: any) => x.kind === kind && String(x.title).startsWith(titleStart));
  return d ? readText(bid, d.path) : '';
}

/** Run Claude with the line protocol; `on` gets each `WORD {json}` line; notes and page visits become progress. */
export async function work(ctx: StepContext, o: { prompt: string; tools?: string; chrome?: string[]; files?: Record<string, Buffer | string> }, on: (k: string, o: any) => void, out: any) {
  out.items ??= [];
  const send = (e: any) => {
    if (e.t === 'note') out.items.push({ k: 'note', text: e.text });
    if (e.t === 'row') {
      const r = out.items.find((x: any) => x.id === e.id);
      if (r) r.status = e.status; else out.items.push({ k: 'row', id: e.id, label: e.label, target: e.target, tool: e.tool, status: e.status });
    }
    if (e.t === 'line') on(e.k, e.o);
    ctx.progress(out);
  };
  const r = await ctx.think({ prompt: o.prompt, tools: o.tools ?? '', chrome: o.chrome, files: o.files, onEvent: relay(send) });
  ctx.progress(out);
  return r;
}
export const trail = (items: any[]) => items.map((i) => (i.k === 'note' ? `- ${i.text}` : `  - ${i.tool === 'WebSearch' ? `Searched “${i.label}”` : `Opened ${i.label}`}${i.status === 'err' ? ' (failed)' : ''}`)).join('\n');
export function lastJson(text: string): any {
  const blocks = [...text.matchAll(/```(?:json)?\s*([\s\S]*?)```/g)].map((m) => m[1]);
  for (const b of [...blocks.reverse(), text]) {
    const s = b.indexOf('{'); const e = b.lastIndexOf('}');
    if (s < 0 || e <= s) continue;
    try { return JSON.parse(b.slice(s, e + 1)); } catch { /* next */ }
  }
  return null;
}
export const purposeLine = (p: Purpose, e: Ending) => `${PURPOSE[p].name} (${PURPOSE[p].does.toLowerCase()})${e ? `, ending with ${PURPOSE[e].name}: ${PURPOSE[e].ending}` : ', no ending'}`;
export const notesList = (notes: data.Note[]) => notes.map((n) => `- [${n.id}] ${n.kind}${n.day ? ` on ${n.day}` : ''}${n.purpose ? ` (for ${n.purpose})` : ''}: ${n.text}${n.evidence ? ` (${n.evidence.slice(0, 120)})` : ''}`).join('\n');
