import { type Kit, slide, endSlide, endingOf, lines, fit, str, need, esc, paperBackdrop, paletteFor, paletteOf, MONO } from '../kit.ts';

export default function render(c: any, k: Kit): string[] {
  const text = str(c.text, 650);
  need(text, '"text"');
  const p = paletteFor(k);
  const lightAccent = paletteOf(p.paper, p.paperInk, k.accent).accentOnBg;
  const serif = k.display.includes('Serif') || k.display.includes('Instrument');
  const paras = text.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean);
  const css = `
.w{position:absolute;inset:0;background:${paperBackdrop(k)};color:var(--paper-ink);padding:110px 92px 128px;display:flex;flex-direction:column;justify-content:center;gap:34px}
.rule{width:76px;height:6px;border-radius:3px;background:${lightAccent}}
.ps{display:flex;flex-direction:column;gap:30px}
.t{font-family:var(--display);font-weight:${serif ? 400 : 730};line-height:${serif ? 1.2 : 1.34};letter-spacing:${serif ? '-.015em' : '-.012em'};margin:0}
.k{position:absolute;left:92px;bottom:72px;font-family:${MONO};font-size:26px;font-weight:600;letter-spacing:4px;text-transform:uppercase;color:var(--paper-ink);opacity:.55}`;
  const sz = fit(text, serif ? [[160, 74], [260, 64], [380, 56], [500, 48], [650, 42]] : [[160, 64], [260, 56], [380, 48], [500, 42], [650, 38]]);
  const body = paras.map((para) => `<p class="t" style="font-size:${sz}px">${lines(para)}</p>`).join('');
  const slides = [slide(k, css, `<div class="w"><div class="rule"></div><div class="ps">${body}</div>
    <div class="k">${esc(k.handle ? `@${k.handle}` : k.name)}</div></div>`)];
  const e = endingOf(c);
  return e ? [...slides, endSlide(k, e, 'light')] : slides;
}
