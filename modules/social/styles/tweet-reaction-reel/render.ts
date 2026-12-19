import { type Kit, slide, endSlide, endingOf, lines, fit, str, need, esc, REEL_H } from '../kit.ts';

// Screen 1: the tweet card, its bottom edge right above the clip (the clip maker puts the clip at the top of the box
// from style.json, y 830 to 1480). Screen 2 (when the post has an ending): the ending.
export default function render(c: any, k: Kit): string[] {
  const tweet = str(c.tweet, 200);
  need(tweet, '"tweet"');
  need(str(c.clip, 200), '"clip" (a file name from the list of meme clips)');
  const css = `
.card{position:absolute;left:56px;right:56px;bottom:${REEL_H - 800}px;max-height:540px;overflow:hidden;background:#fff;color:#0F1419;
  border-radius:36px;padding:42px 50px;display:flex;flex-direction:column;gap:24px;box-shadow:0 20px 60px rgba(0,0,0,.3),0 0 0 1px rgba(15,20,25,.06)}
.who{display:flex;gap:20px;align-items:center}
.av{width:84px;height:84px;border-radius:50%;background:var(--accent);color:var(--on-accent);display:grid;place-items:center;font-weight:800;font-size:42px;flex:none;overflow:hidden}
.av img{width:100%;height:100%;object-fit:cover;display:block}
.av.lg{background:transparent}
.av.lg img{object-fit:contain}
.who b{display:block;font-size:34px;font-weight:750;line-height:1.15}
.who span{display:block;font-size:28px;color:#536471;margin-top:2px}
.tx{font-weight:560;letter-spacing:-.01em;line-height:1.26}`;
  const initial = esc([...k.name.trim()][0]?.toUpperCase() ?? '•');
  const avatar = k.logo ? `<div class="av${k.logoSolid ? '' : ' lg'}"><img src="${esc(k.logo)}" alt=""></div>` : `<div class="av">${initial}</div>`;
  const out = [slide(k, css, `<div class="card">
    <div class="who">${avatar}<div><b>${esc(k.name)}</b>${k.handle ? `<span>@${esc(k.handle)}</span>` : ''}</div></div>
    <div class="tx" style="font-size:${fit(tweet, [[50, 58], [90, 50], [130, 44], [200, 38]])}px">${lines(tweet)}</div></div>`, REEL_H)];
  const e = endingOf(c);
  if (e) out.push(endSlide(k, e, 'brand', REEL_H));
  return out;
}
