import { type Kit, slide, endSlide, endingOf, esc, lines, fit, list, str, need, hashSeed } from '../kit.ts';

const TIMES = ['11:42 PM', '12:18 AM', '1:12 AM', '1:47 AM', '2:09 AM'];
const GRAIN = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='240' height='240'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='2' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/></filter><rect width='100%' height='100%' filter='url(#n)' opacity='.04'/></svg>`,
)}")`;

export default function render(c: any, k: Kit): string[] {
  const title = str(c.title, 120);
  const pages = list(c.pages, 4, 400);
  need(title || pages.length, '"title" and "pages"');
  const all = pages.length ? pages : [''];
  const at = TIMES[hashSeed(`${title}|${all.join('|')}`) % TIMES.length];
  const css = `
.n{position:absolute;inset:0;background:${GRAIN} repeat,radial-gradient(90% 70% at 30% 8%,#FFFFFF,#FBF9F2 72%);color:#1C1C1E;padding:72px 84px 96px;display:flex;flex-direction:column;gap:38px}
.bar{display:flex;justify-content:space-between;align-items:center;color:#D49B00;font-size:38px;font-weight:550}
.dt{text-align:center;font-size:28px;color:#8E8E93;margin-top:-10px}
.h{font-size:74px;font-weight:760;line-height:1.12;letter-spacing:-.015em}
.p{line-height:1.45;color:#2C2C2E;white-space:normal}
.pg{position:absolute;right:84px;bottom:64px;font-size:28px;font-weight:600;color:#8E8E93}`;
  const slides = all.map((p, i) => slide(k, css, `<div class="n">
      <div class="bar"><span>‹ Notes</span><span>Done</span></div>
      <div class="dt">${esc(k.date)} at ${at}</div>
      ${i === 0 && title ? `<div class="h">${esc(title)}</div>` : ''}
      ${p ? `<div class="p" style="font-size:${fit(p, [[120, 62], [220, 54], [320, 48], [400, 42]])}px">${lines(p)}</div>` : ''}
      ${all.length > 1 ? `<div class="pg">${i + 1} / ${all.length}</div>` : ''}</div>`));
  const e = endingOf(c);
  return e ? [...slides, endSlide(k, e, 'light')] : slides;
}
