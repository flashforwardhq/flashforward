import { type Kit, overlaySlide, endSlide, endingOf, lines, fit, str, need, REEL_H } from '../kit.ts';

// Screen 1: transparent 1080×1920 overlay for Beat 1 (0 → ~3.5s) over the full-bleed UGC clip.
// Screen 2 (optional `payoff`): Beat 2 (~3.5s → end): the hook stays and the payoff shows up lower, like a creator
// adding a second line. Final screen (optional `ending`): the brand ending slide.
// The look is a creator's own on-screen text (native, near the top, over the head, the face left clear), not an ad.
export default function render(c: any, k: Kit): string[] {
  const hook = str(c.hook, 110);
  need(hook, '"hook"');
  if (k.overlay || c.clip !== '') need(str(c.clip, 200), '"clip" (a file name from the list of UGC clips)');
  const sub = str(c.sub, 90);
  const payoff = str(c.payoff, 95);
  // Without a clip under it (a preview drawn on its own), a dark backdrop stands in for the clip.
  const back = k.overlay ? '' : '.back{position:absolute;inset:0;background:linear-gradient(180deg,#3a3f47 0%,#1d2026 100%)}';
  const css = `
${back}
.top{position:absolute;left:96px;right:96px;top:270px;display:flex;flex-direction:column;align-items:center;gap:16px;text-align:center}
.low{position:absolute;left:96px;right:96px;top:1180px;text-align:center}
.t{color:#fff;font-weight:700;line-height:1.2;letter-spacing:-.005em;text-shadow:0 0 4px rgba(0,0,0,.6),0 2px 12px rgba(0,0,0,.5)}
.sb{font-size:40px;font-weight:600}`;
  const size = (t: string) => fit(t, [[30, 66], [60, 60], [90, 54], [130, 50]]);
  const frame = (subline: string, low = '') => {
    const body = `${k.overlay ? '' : '<div class="back"></div>'}<div class="top">
    <div class="t" style="font-size:${size(hook)}px">${lines(hook)}</div>
    ${subline ? `<div class="t sb">${lines(subline)}</div>` : ''}
  </div>${low ? `<div class="low"><div class="t" style="font-size:${size(low)}px">${lines(low)}</div></div>` : ''}`;
    return overlaySlide(k, css, body, REEL_H);
  };
  const out = [frame(sub)];
  if (payoff) out.push(frame(sub, payoff));
  const e = endingOf(c);
  if (e) out.push(endSlide(k, e, 'brand', REEL_H));
  return out;
}
