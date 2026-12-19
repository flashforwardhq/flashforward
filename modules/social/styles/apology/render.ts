import { type Kit, slide, endSlide, endingOf, lines, fit, str, need, esc, SERIF, MONO } from '../kit.ts';

const GRAIN = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='240' height='240'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='2' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/></filter><rect width='100%' height='100%' filter='url(#n)' opacity='.06'/></svg>`,
)}")`;

export default function render(c: any, k: Kit): string[] {
  const line = str(c.line, 160); const small = str(c.small, 90);
  need(line, '"line"');
  const css = `
.a{position:absolute;inset:0;background:${GRAIN} repeat,radial-gradient(95% 75% at 20% 10%,rgba(255,255,255,.14),transparent 65%),var(--accent);color:var(--on-accent);padding:116px 88px 104px;display:flex;flex-direction:column;justify-content:space-between}
.sr{font-family:${SERIF};font-size:176px;line-height:.9;letter-spacing:-.025em}
.mid{display:flex;flex-direction:column;gap:30px}
.rule{width:64px;height:5px;border-radius:3px;background:currentColor;opacity:.45}
.l{font-weight:750;line-height:1.2;letter-spacing:-.012em}
.foot{display:flex;justify-content:space-between;align-items:baseline;gap:24px;padding-top:28px;border-top:2px solid color-mix(in srgb,currentColor 22%,transparent)}
.m{font-size:34px;font-weight:650;opacity:.9}
.b{font-family:${MONO};font-size:24px;font-weight:600;letter-spacing:3px;text-transform:uppercase;opacity:.7;flex:none}`;
  const slides = [slide(k, css, `<div class="a"><div class="sr">We’re<br>sorry.</div>
    <div class="mid"><div class="rule"></div><div class="l" style="font-size:${fit(line, [[50, 72], [90, 62], [160, 52]])}px">${lines(line)}</div></div>
    <div class="foot"><div class="m">${esc(small || k.name)}</div>${small ? `<div class="b">${esc(k.name)}</div>` : ''}</div></div>`)];
  const e = endingOf(c);
  return e ? [...slides, endSlide(k, e)] : slides;
}
