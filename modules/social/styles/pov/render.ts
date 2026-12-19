import { type Kit, slide, endSlide, endingOf, lines, fit, str, need, picture, pageNo, MEME } from '../kit.ts';

export default function render(c: any, k: Kit): string[] {
  const items = (Array.isArray(c.slides) ? c.slides : []).slice(0, 4).map((s: any) => ({ top: str(s?.top, 110), bottom: str(s?.bottom, 140), picture: s?.picture }))
    .filter((s: any) => s.top);
  need(items.length, '"slides": at least one with "top"');
  const css = `
.top-scrim{position:absolute;left:0;right:0;top:0;height:440px;background:linear-gradient(rgba(5,6,14,.6),transparent)}
.t{position:absolute;left:64px;right:64px;top:84px;text-align:center;color:#fff;font-family:${MEME};font-weight:900;text-transform:uppercase;line-height:1.05;letter-spacing:.01em;
  -webkit-text-stroke:3px #000;paint-order:stroke fill;text-shadow:0 6px 24px rgba(0,0,0,.5)}
.b{position:absolute;left:0;right:0;bottom:0;padding:190px 76px 104px;background:linear-gradient(transparent,rgba(5,6,14,.9) 48%);color:#fff;font-weight:620;line-height:1.32;text-shadow:0 2px 12px rgba(0,0,0,.4)}
.ph-hint{position:absolute;left:50%;top:54%;transform:translate(-50%,-50%);width:620px;height:460px;border-radius:36px;border:3px dashed rgba(255,255,255,.22);display:grid;place-items:center;color:rgba(255,255,255,.42);font-size:32px;font-weight:600;text-align:center;padding:40px}`;
  const slides = items.map((s: any, i: number) => {
    const pic = picture(k, s.picture);
    return slide(k, css, `${pic || '<div class="ph-hint">Product photo or scene sits here</div>'}<div class="top-scrim"></div>
      <div class="t" style="font-size:${fit(s.top, [[24, 108], [40, 92], [60, 78], [110, 64]])}px">${lines(s.top)}</div>
      ${s.bottom ? `<div class="b" style="font-size:${fit(s.bottom, [[50, 48], [90, 42], [140, 36]])}px">${lines(s.bottom)}</div>` : ''}${pageNo(i, items.length)}`);
  });
  const e = endingOf(c);
  return e ? [...slides, endSlide(k, e)] : slides;
}
