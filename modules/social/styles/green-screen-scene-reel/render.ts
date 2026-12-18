import { type Kit, slide, endSlide, endingOf, lines, fit, str, need, picture, REEL_H } from '../kit.ts';

// Screen 1: the scene photo full-screen and the caption near the top, in a creator's own on-screen text. The clip
// maker keys the reaction's green out and stands it on the bottom of the box in style.json (y 660 to 1920), so the
// person fills the lower two thirds. Screen 2 (when the post has an ending): the ending.
export default function render(c: any, k: Kit): string[] {
  const top = str(c.top, 120);
  need(top, '"top"');
  need(str(c.clip, 200), '"clip" (a file name from the list of reaction clips)');
  // The scene: a library scene, one of the owner's photos or an AI picture. Without one, a dark backdrop.
  const bg = picture(k, c.scene) || picture(k, c.picture);
  const css = `
.back{position:absolute;inset:0;background:linear-gradient(180deg,#3a3f47 0%,#1d2026 100%)}
.shade{position:absolute;left:0;right:0;top:0;height:760px;background:linear-gradient(180deg,rgba(0,0,0,.42) 0%,rgba(0,0,0,.18) 60%,rgba(0,0,0,0) 100%)}
.top{position:absolute;left:84px;right:84px;top:250px;text-align:center}
.t{color:#fff;font-weight:800;line-height:1.18;letter-spacing:-.01em;text-shadow:0 0 5px rgba(0,0,0,.7),0 2px 14px rgba(0,0,0,.55)}`;
  const body = `${bg || '<div class="back"></div>'}<div class="shade"></div>
<div class="top"><div class="t" style="font-size:${fit(top, [[30, 72], [60, 64], [90, 58], [120, 52]])}px">${lines(top)}</div></div>`;
  const out = [slide(k, css, body, REEL_H)];
  const e = endingOf(c);
  if (e) out.push(endSlide(k, e, 'brand', REEL_H));
  return out;
}
