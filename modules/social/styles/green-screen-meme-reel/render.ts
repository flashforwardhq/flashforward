import { type Kit, slide, endSlide, endingOf, lines, fit, str, need, picture, REEL_H } from '../kit.ts';

// Screen 1: the caption, sitting right on top of the clip (the clip maker puts the clip at the top of the box from
// style.json, y 780 to 1480). Screen 2 (when the post has an ending): the ending.
export default function render(c: any, k: Kit): string[] {
  const top = str(c.top, 120);
  need(top, '"top"');
  need(str(c.clip, 200), '"clip" (a file name from the list of meme clips)');
  const css = `
.cap{position:absolute;left:60px;right:60px;bottom:${REEL_H - 750}px;max-height:490px;overflow:hidden;text-align:center;
  background:#fff;color:#111;border-radius:32px;padding:38px 46px;font-weight:800;line-height:1.18;letter-spacing:-.015em;
  box-shadow:0 16px 44px rgba(0,0,0,.28),0 0 0 1px rgba(0,0,0,.06)}`;
  const bg = picture(k, c.picture);
  const out = [slide(k, css, `${bg}<div class="cap" style="font-size:${fit(top, [[30, 78], [55, 68], [90, 58], [120, 48]])}px">${lines(top)}</div>`, REEL_H)];
  const e = endingOf(c);
  if (e) out.push(endSlide(k, e, 'brand', REEL_H));
  return out;
}
