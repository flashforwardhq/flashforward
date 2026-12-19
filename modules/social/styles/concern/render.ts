import { type Kit, slide, endSlide, endingOf, esc, lines, fit, str, need, paperBackdrop, paletteFor, paletteOf, MONO } from '../kit.ts';

export default function render(c: any, k: Kit): string[] {
  const worry = str(c.worry, 120); const answer = str(c.answer, 90); const facts = str(c.facts, 240);
  need(worry, '"worry"');
  need(answer, '"answer"');
  const p = paletteFor(k);
  const lightAccent = paletteOf(p.paper, p.paperInk, k.accent).accentOnBg;
  const css = `
.c{position:absolute;inset:0;background:${paperBackdrop(k)};color:var(--paper-ink);padding:108px 88px;display:flex;flex-direction:column;justify-content:center;gap:56px}
.q{align-self:flex-start;background:rgba(0,0,0,.055);border:2px solid rgba(0,0,0,.06);border-radius:52px 52px 52px 12px;padding:38px 50px;font-weight:600;max-width:94%;line-height:1.3}
.q small{display:block;font-family:${MONO};font-size:24px;font-weight:600;opacity:.55;margin-bottom:10px;letter-spacing:.08em}
.a{font-family:var(--display);line-height:1.03;letter-spacing:-.02em}
.f{font-size:40px;line-height:1.45;opacity:.78}
.w{font-size:30px;font-weight:800;letter-spacing:6px;color:${lightAccent};text-transform:uppercase}`;
  const serif = k.display.includes('Serif') || k.display.includes('Instrument');
  const slides = [slide(k, css, `<div class="c">
    <div class="q" style="font-size:${fit(worry, [[40, 54], [80, 46], [120, 40]])}px"><small>THE WORRY</small>“${esc(worry)}”</div>
    <div class="a" style="font-size:${fit(answer, [[20, serif ? 136 : 112], [40, serif ? 112 : 92], [90, serif ? 88 : 72]])}px;font-weight:${serif ? 400 : 800}">${lines(answer)}</div>
    ${facts ? `<div class="f">${lines(facts)}</div>` : ''}
    <div class="w">${esc(k.name)}</div></div>`)];
  const e = endingOf(c);
  return e ? [...slides, endSlide(k, e, 'light')] : slides;
}
