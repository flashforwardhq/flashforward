// Seeing a website change before approving it (1.24.0): the before and after pictures in Ready for you, how the page
// reads in Google, whether the site still builds, and "Open the page" (the private copy, lib/preview.ts).
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Helpers } from '../../frontend/lib/modules/index.ts';
import { draftKey } from './lib/readable.ts';

const V = { opening: '', before: new Set<string>(), open: new Set<string>() };
let h: Helpers;
const esc = (x: any) => h.esc(x);

/** The pictures of exactly this draft, or null while they're still to be made. */
const fresh = (r: any) => (r.sitePreview?.key === draftKey(r) ? r.sitePreview : null);

// Only in the panel behind "See exact changes" (owner's call, 2026-12-17): the card in Ready for you stays words only. In the
// panel: one picture, close up on what changed, with a Before / After switch; then the words; the rest in closed rows; the
// whole page is in "Open the page".
const side = (r: any) => (V.before.has(r.id) ? 'before' : 'after');
const isFile = (page: string) => /\.(xml|txt|json|md)$/i.test(page);
const bare = (c: any) => String(c.S?.business?.site ?? '').replace(/^https?:\/\//, '').replace(/\/$/, '');

/** Before | After, for everything inside the same `data-pv`. */
const flip = (r: any) => `<span class="seg pv-sw" role="group" aria-label="Which version to show">${[['before', 'Before'], ['after', 'After']].map(([k, l]) => `<button class="${side(r) === k ? 'on' : ''}" data-act="seoPvSide" data-arg="${esc(r.id)}:${k}" aria-pressed="${side(r) === k}">${l}</button>`).join('')}</span>`;
/** Two versions in the same place, one showing, so nothing moves when you switch. */
const stack = (before: string, after: string) => `<div class="pv-st">${before ? `<div class="pv-v-b">${before}</div>` : ''}<div class="pv-v-a">${after}</div></div>`;
const gBox = (x: any, c: any, page: string) => `<div class="pv-g"><div class="pv-gu">${esc(bare(c))}${esc(page === '/' ? '' : page)}</div><div class="pv-gt">${esc(x.title || '(no title)')}</div><div class="pv-gd">${esc(x.desc || '(no description)')}</div></div>`;

const button = (r: any, p: any, label = 'Open the page') => (p?.mode === 'build' && p.status !== 'broken' && !isFile(String(r.page ?? ''))
  ? `<button class="btn sm" data-act="seoOpenPreview" data-arg="${esc(r.id)}"${V.opening === r.id ? ' disabled' : ''}>${h.icon('arrow', 13)} ${V.opening === r.id ? 'Opening…' : label}</button>` : '');
const again = (r: any, label: string) => `<button class="btn sm ghost" data-act="seoMakePreview" data-arg="${esc(r.id)}">${label}</button>`;

/** The panel, above the words: what the change looks like, or what to know first. */
export function previewTop(r: any, c: any): string {
  h = c.h;
  if (r.status && r.status !== 'ready') return '';
  const p = fresh(r), page = String(r.page ?? '/');
  const line = (body: string) => `<div class="pv pv-wait">${body}</div>`;
  if (!p) return line(c.data?.previewing ? `${h.icon('clock', 13)} Flash is making a picture of this change. It shows up here by itself.` : `${h.icon('clock', 13)} <span class="grow">The picture of this change isn’t made yet.</span>${again(r, 'Make it now')}`);
  if (p.status === 'broken') return `<div class="pv"><div class="warn">${h.icon('alert', 15)}<span><b>Your site doesn’t build with this change.</b> If you approve it, it won’t go live. Close this and press Ask for edits, and Flash fixes it.</span></div><details class="fx-code"><summary>What the build said</summary><pre>${esc(p.why)}</pre></details><div class="pv-a">${again(r, 'Check again')}</div></div>`;
  if (p.status === 'none') return line(`<span class="grow">${h.icon('eye', 13)} No picture for this one: ${esc(String(p.why || 'Flash couldn’t run your site on this computer').split('\n')[0])}</span>${again(r, 'Try again')}`);
  const top = (label: string, sw: boolean) => `<div class="pv-top"><span class="pv-at">${label}</span>${sw ? flip(r) : ''}</div>`;
  const wrap = (body: string) => `<div class="pv" data-pv="${esc(r.id)}" data-side="${side(r)}">${body}</div>`;
  if (p.status === 'same' && p.google) return wrap(`${top('<b>In Google results</b>', !!p.google.before)}${stack(p.google.before ? gBox(p.google.before, c, page) : '', gBox(p.google.after, c, page))}<p class="muted sm-t">The page itself looks the same to visitors.</p>`);
  if (p.status === 'same') return line(`${h.icon('check', 13)} ${esc(p.why || 'The page looks the same to visitors, and your site still builds with this change.')}`);
  const one = (k: 'before' | 'after', alt: string) => {
    const src = p.desktop?.[k], ph = p.phone?.[k];
    return src ? `<a href="${esc(p.desktop[`${k}Full`] ?? src)}" target="_blank" rel="noopener" title="See the whole page"><picture>${ph ? `<source media="(max-width: 560px)" srcset="${esc(ph)}">` : ''}<img src="${esc(src)}" alt="${alt}"></picture></a>` : '';
  };
  const bits = [p.mode === 'approx' ? '<b>Approximate:</b> your live page with the new words put in' : '', p.more ? 'More changes further down the page' : '', !p.isNew && !p.marks ? 'No words changed, so compare the two' : '', 'Not live yet'].filter(Boolean).join(' · ');
  return wrap(`${top(p.isNew ? `<span class="chip c-green">New page</span> <b>${esc(bare(c))}${esc(page)}</b>` : '<b>How it looks</b>', !!p.desktop?.before)}
    <div class="pv-near">${stack(one('before', 'The page before'), one('after', p.isNew ? 'The new page' : 'The page after the change'))}</div>
    <div class="pv-a">${button(r, p, p.isNew ? 'Read the page' : 'Open the page')}<span class="muted sm-t">${bits}</span></div>`);
}
/** The page's own words are known (a new page that was built). */
export const hasText = (r: any) => !!fresh(r)?.text;
/** One closed row of the panel. */
const row = (r: any, k: string, label: string, hint: string, body: string) => {
  const id = `${r.id}:${k}`, open = V.open.has(id);
  return `<div class="pv-row${open ? ' open' : ''}"><button data-act="seoPvRow" data-arg="${esc(id)}" aria-expanded="${open}"><b>${label}</b><span>${hint}</span>${h.icon('chevron', 13)}</button>${open ? `<div class="pv-row-b">${body}</div>` : ''}</div>`;
};
/** The panel, under the words: the phone, Google, a new page's text and `more` (the module's own rows, like the code), all closed. */
export function previewRows(r: any, c: any, more: [string, string, string, string][]): string {
  h = c.h;
  const p = !r.status || r.status === 'ready' ? fresh(r) : null, rows: string[] = [], s = p?.status === 'ready' ? p.phone : null;
  if (s?.after) {
    const one = (k: 'before' | 'after', alt: string) => (s[k] ? `<a href="${esc(s[`${k}Full`] ?? s[k])}" target="_blank" rel="noopener" title="See the whole page"><img src="${esc(s[k])}" alt="${alt}"></a>` : '');
    rows.push(row(r, 'phone', 'On a phone', '', `${s.before ? `<div class="pv-top"><span></span>${flip(r)}</div>` : ''}<div class="pv-near phone">${stack(one('before', 'The page before, on a phone'), one('after', p.isNew ? 'The new page, on a phone' : 'The page after the change, on a phone'))}</div>`));
  }
  if (p?.google && p.status === 'ready') rows.push(row(r, 'google', 'How it looks in Google', p.google.before ? 'changes' : '', `${p.google.before ? `<span class="pv-l">Before</span>${gBox(p.google.before, c, String(r.page ?? '/'))}<span class="pv-l">After</span>` : ''}${gBox(p.google.after, c, String(r.page ?? '/'))}<p class="muted sm-t">Google may pick other words.</p>`));
  if (p?.text) rows.push(row(r, 'text', 'Full text', '', `<div class="pv-text pv-plain">${esc(p.text)}</div>`));
  for (const [k, label, hint, body] of more) rows.push(row(r, k, label, hint, body));
  return rows.length ? `<div class="pv-rows" data-pv="${esc(r.id)}" data-side="${side(r)}">${rows.join('')}</div>` : '';
}

const wait = async (hh: Helpers, run: number, then: () => void | Promise<void>) => { await hh.refresh(); hh.render(); hh.watchRun(run, async () => { await hh.refresh(); hh.render(); await then(); }); };
const refocus = (act: string, arg: string) => document.querySelector<HTMLElement>(`[data-act="${act}"][data-arg="${CSS.escape(arg)}"]`)?.focus();
/** The actions, given the page's own helpers. */
export const previewActions = (get: () => Helpers): Record<string, (arg: string) => void | Promise<void>> => ({
  // Changed in place, not drawn again: the picture must not blink.
  seoPvSide: (a) => {
    const [id, k] = a.split(':');
    if (k === 'before') V.before.add(id); else V.before.delete(id);
    document.querySelectorAll<HTMLElement>(`[data-pv="${CSS.escape(id)}"]`).forEach((el) => {
      el.dataset.side = k;
      el.querySelectorAll<HTMLElement>('[data-act="seoPvSide"]').forEach((b) => { const on = b.dataset.arg === a; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    });
  },
  seoPvRow: (a) => { if (!V.open.delete(a)) V.open.add(a); get().render(); refocus('seoPvRow', a); },
  seoMakePreview: async (id) => {
    const hh = get();
    try { const { run } = await hh.call('seo', 'makePreview', { id }); hh.toast('Flash is making the pictures. They show up here.', 'clock'); await wait(hh, run, () => {}); }
    catch (e: any) { hh.toast(hh.esc(e.message), 'alert'); }
  },
  seoOpenPreview: async (id) => {
    const hh = get();
    const tab = window.open('', '_blank'); // opened now: after a wait the browser would block it
    V.opening = id; hh.render();
    const go = async () => {
      const r = await hh.call('seo', 'openPreview', { id });
      if (r.url) { if (tab) tab.location.href = r.url; else window.location.assign(r.url); }
      return r;
    };
    try {
      const r = await go();
      if (!r.url) { tab?.close(); hh.toast('Flash is making the copy again. Press Open the page when the pictures are back.', 'clock'); await wait(hh, r.run, () => {}); }
    } catch (e: any) { tab?.close(); hh.toast(hh.esc(e.message), 'alert'); }
    V.opening = ''; hh.render();
  },
});
