import { type Kit, overlaySlide, endSlide, endingOf, lines, fit, str, need, REEL_H } from '../kit.ts';

// Screen 1: transparent 1080×1920 overlay for Beat 1 (0 → ~3.5s) over the full-bleed UGC clip.
// Screen 2 (optional `payoff`): transparent overlay for Beat 2 (~3.5s → end) for Setup → Twist pacing.
// Final screen (optional `ending`): the brand ending slide.
export default function render(c: any, k: Kit): string[] {
  const hook = str(c.hook, 110);
  need(hook, '"hook"');
  if (k.overlay || c.clip !== '') need(str(c.clip, 200), '"clip" (a file name from the list of UGC clips)');
  const sub = str(c.sub, 90);
  const payoff = str(c.payoff, 95);
  const scrim = k.overlay ? '' : '.scrim{position:absolute;inset:0;background:linear-gradient(180deg,rgba(10,14,22,.15) 0%,rgba(10,14,22,.62) 100%)}';
  const css = `
${scrim}
.wrap{position:absolute;left:72px;right:72px;bottom:480px;display:flex;flex-direction:column;align-items:center;gap:18px;text-align:center}
.hk,.sb{color:#fff;paint-order:stroke fill;-webkit-text-stroke:3px rgba(0,0,0,.55);text-shadow:0 3px 16px rgba(0,0,0,.9),0 1px 4px rgba(0,0,0,.95)}
.hk{font-weight:850;line-height:1.14;letter-spacing:-.018em}
.sb{font-size:46px;font-weight:650;line-height:1.25;-webkit-text-stroke:2px rgba(0,0,0,.55)}`;
  const frame = (text: string, subline = '') => {
    const body = `${k.overlay ? '' : '<div class="scrim"></div>'}<div class="wrap">
    <div class="hk" style="font-size:${fit(text, [[36, 86], [60, 76], [85, 66], [110, 58]])}px">${lines(text)}</div>
    ${subline ? `<div class="sb">${lines(subline)}</div>` : ''}
  </div>`;
    return overlaySlide(k, css, body, REEL_H);
  };
  const out = [frame(hook, sub)];
  if (payoff) out.push(frame(payoff));
  const e = endingOf(c);
  if (e) out.push(endSlide(k, e, 'brand', REEL_H));
  return out;
}
