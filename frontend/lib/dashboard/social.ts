/* eslint-disable @typescript-eslint/no-explicit-any */
import { logo as svcLogo } from '../logos.ts';
import { icon } from '../icons.ts';
import * as api from '../api.ts';
import { type ViewCtx } from '../modules/index.ts';
import { S, conn, needDone, render } from './store.ts';
import { helpers } from './tasks.ts';
import { esc } from './util.ts';
// ---------------------------------------------------------------- Social posts
export type PostTarget = 'instagram' | 'x';
export const POST_TARGETS: readonly { id: PostTarget; name: string }[] = [
  { id: 'instagram', name: 'Instagram' },
  { id: 'x', name: 'X' },
];
export const postTargets = (r?: any): PostTarget[] =>
  Array.isArray(r?.targets) ? [...new Set<PostTarget>(r.targets.filter((x: unknown): x is PostTarget => x === 'instagram' || x === 'x'))] : [];
/** Posting is connected for this post: Instagram, and the image host for pictures (a Reel's video goes to Instagram directly). */
export const postOn = (r?: any) => !!(conn('instagram_api')?.on && (r?.format === 'reel' || conn('imgbb')?.on));
export const igPost = (r: any) => r?.tool === 'social' && r?.kind === 'post';
export const willAutoPost = (r?: any) => postOn(r) || postTargets(r).length > 0;
export const targetNames = (targets: PostTarget[]) => targets.map((t) => (t === 'instagram' ? 'Instagram' : 'X'));
/** Instagram posting is connected but something else it needs isn't: a line that says what, with a link. */
export function postMissing(r?: any) {
  if (!conn('instagram_api')?.on || postOn(r)) return '';
  return `Posting for you also needs an image host. <a href="#" data-act="connect" data-arg="imgbb">Connect ImgBB</a> (2 minutes, free).`;
}
export const approveLabel = (r: any) => (igPost(r) && willAutoPost(r) ? (r.slot ? 'Approve and schedule' : 'Approve and post') : r.approve ?? 'Approve');
/** When an approved post goes up: its planned time, or now. */
export const goesUp = (r: any) => (r?.run_at && new Date(r.run_at).getTime() > Date.now() + 60_000 ? new Date(r.run_at).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
export async function loadDoc(id: number) {
  if (S.docLoading === id) return;
  S.docLoading = id;
  try { S.docCache[id] = await api.doc(id); } catch (e: any) { S.docCache[id] = { title: 'Couldn’t open it', body: e.message, path: '' }; }
  S.docLoading = 0;
  render();
}
/** Just enough markdown for Flash's reports: headings, lists, bold, code, links. */
export function md(src: string) {
  const inline = (s: string) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<i>$1</i>').replace(/`(.+?)`/g, '<code>$1</code>')
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  let html = ''; let list = 0;
  for (const raw of String(src ?? '').split('\n')) {
    const ind = raw.match(/^(\s*)- (.*)$/);
    if (ind) {
      const lvl = ind[1].length >= 2 ? 2 : 1;
      while (list < lvl) { html += '<ul>'; list++; }
      while (list > lvl) { html += '</ul>'; list--; }
      html += `<li>${inline(ind[2])}</li>`; continue;
    }
    while (list) { html += '</ul>'; list--; }
    const h = raw.match(/^(#{1,3}) (.*)$/);
    if (h) html += `<h${h[1].length + 2}>${inline(h[2])}</h${h[1].length + 2}>`;
    else if (raw.trim()) html += `<p>${inline(raw)}</p>`;
  }
  while (list) { html += '</ul>'; list--; }
  return html;
}
// ---------------------------------------------------------------- tool pages
/** What a module's pages get: the dashboard state, its own data, and the helpers (see modules/index.ts). */
export function modCtx(t: any, tab: string): ViewCtx {
  // Ready-made HTML a module's view may use: the tool's "What it needs" rows and "How it works" steps.
  const steps = `<ol class="steps">${t.steps.map((x: string, i: number) => `<li><span class="n">${i + 1}</span><span>${esc(x)}</span></li>`).join('')}</ol>`;
  const needs = t.needs.map((n: any) => { const done = needDone(n); return `<div class="li-row">${done ? `<span class="ok">${icon('check', 14)}</span>` : `<span class="todo"></span>`}
      <div class="grow"><b>${esc(n.label)}${n.optional ? ' <span class="muted">· optional</span>' : ''}</b><span>${esc(done ? 'Connected' : n.detail)}</span></div>
      ${done ? '' : `<button class="btn sm ${n.optional ? '' : 'primary'}" data-act="connect" data-arg="${esc(n.conn)}">Connect</button>`}</div>`; }).join('');
  return { S, tool: t, tab, data: S.mods[t.id], needs, steps, h: helpers() };
}
// ---------------------------------------------------------------- connectors (the logo, for the connect task in Flash)
export const cAv = (c: any, size = 30) => svcLogo(c.id, size) || `<span class="rv-av">${esc(c.name[0])}</span>`;
