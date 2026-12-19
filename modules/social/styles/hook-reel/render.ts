import { type Kit, slide, overlaySlide, endSlide, endingOf, esc, lines, fit, str, need, picture, REEL_H } from '../kit.ts';

// Hook + product. Screen 1: see-through words over the hook clip (empty when the hook already has words on it).
// Screens 2…: the business's shots after the cut, one each (a picture shown whole over a blurred copy of itself, so
// nothing is cut off, with a word or two; or the words alone on the brand backdrop). Last: the ending, with the logo.
type Shot = { picture: string; words: string };

const shotsOf = (c: any, k: Kit): Shot[] =>
  (Array.isArray(c?.shots) ? c.shots : []).slice(0, 8).map((s: any) => {
    const name = str(s?.picture, 80);
    return { picture: k.pictures.includes(name) ? name : '', words: str(s?.words, 40) };
  }).filter((s: Shot) => s.picture || s.words);

export default function render(c: any, k: Kit): string[] {
  if (k.overlay || c.clip !== '') need(str(c.clip, 200), '"clip" (a file name from the list of hook clips)');
  const shots = shotsOf(c, k);
  need(shots.length >= 2, '"shots" (2 to 8, each a picture from your folder and/or a few words)');
  const e = endingOf(c);
  need(e, '"ending" (the last screen, with the logo: a short line and a call to action)');
  const hook = str(c.hook, 90);

  // Screen 1: the words over the hook, in a creator's own style near the top (nothing when there are none).
  const back = k.overlay ? '' : '.back{position:absolute;inset:0;background:linear-gradient(180deg,#3a3f47 0%,#1d2026 100%)}';
  const first = overlaySlide(k, `${back}
.top{position:absolute;left:96px;right:96px;top:270px;text-align:center}
.t{color:#fff;font-weight:700;line-height:1.2;text-shadow:0 0 4px rgba(0,0,0,.6),0 2px 12px rgba(0,0,0,.5)}`,
  `${k.overlay ? '' : '<div class="back"></div>'}${hook ? `<div class="top"><div class="t" style="font-size:${fit(hook, [[30, 66], [60, 60], [90, 54]])}px">${lines(hook)}</div></div>` : ''}`, REEL_H);

  const css = `
.bg{position:absolute;inset:0;overflow:hidden}
.bg img{filter:blur(48px) brightness(.5) saturate(1.2);transform:scale(1.25)}
.w{position:absolute;left:80px;right:80px;top:1120px;text-align:center;font-family:var(--display);font-weight:850;letter-spacing:-.01em;line-height:1.05;color:#fff;text-transform:uppercase;text-shadow:0 0 6px rgba(0,0,0,.7),0 4px 24px rgba(0,0,0,.6)}
.solo{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:300px 90px 440px;text-align:center;font-family:var(--display);font-weight:850;letter-spacing:-.02em;line-height:1.05;color:var(--ink)}`;
  const shot = (s: Shot) => s.picture
    ? slide(k, css, `<div class="bg">${picture(k, s.picture)}</div>${picture(k, s.picture, 'object-fit:contain')}${s.words ? `<div class="w" style="font-size:${fit(s.words, [[10, 120], [18, 96], [40, 76]])}px">${esc(s.words)}</div>` : ''}`, REEL_H)
    : slide(k, css, `<div class="solo" style="font-size:${fit(s.words, [[10, 150], [18, 120], [40, 92]])}px">${esc(s.words)}</div>`, REEL_H);

  return [first, ...shots.map(shot), endSlide(k, e, 'brand', REEL_H)];
}

/** How long each shot shows (the hook plays whole, the ending 2.5 s): quick cuts, a little longer when there are words to read. */
export function seconds(c: any): number[] {
  const all = (Array.isArray(c?.shots) ? c.shots : []).slice(0, 8).filter((s: any) => str(s?.picture, 80) || str(s?.words, 40));
  return all.map((s: any) => (!str(s?.picture, 80) ? 1.6 : str(s?.words, 40) ? 1.3 : 0.9));
}
