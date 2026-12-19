import { type Kit, slide, endSlide, endingOf, esc, lines, fit, list, need, pageNo } from '../kit.ts';

export default function render(c: any, k: Kit): string[] {
  const tweets = list(c.tweets, 5, 280);
  need(tweets.length, '"tweets": at least one card');
  const css = `
.w{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:84px}
.card{background:#fff;color:#0F1419;border-radius:44px;padding:64px;width:100%;display:flex;flex-direction:column;gap:38px;box-shadow:0 30px 80px rgba(0,0,0,.25),0 0 0 1px rgba(15,20,25,.06)}
.who{display:flex;gap:24px;align-items:center}
.av{width:100px;height:100px;border-radius:50%;background:var(--accent);color:var(--on-accent);display:grid;place-items:center;font-weight:800;font-size:48px;flex:none;overflow:hidden}
.av img{width:100%;height:100%;object-fit:cover;display:block}
.av.lg{background:transparent}
.av.lg img{object-fit:contain}
.who b{display:block;font-size:38px;font-weight:750;line-height:1.15}
.who span{display:block;font-size:32px;color:#536471;margin-top:2px}
.tx{font-weight:600;letter-spacing:-.015em;line-height:1.24}
.foot{display:flex;justify-content:space-between;align-items:center;padding-top:24px;border-top:2px solid #EFF3F4;font-size:28px;color:#536471}
.sw{font-weight:650;color:#0F1419;opacity:.75}`;
  const initial = esc([...k.name.trim()][0]?.toUpperCase() ?? '•');
  const avatar = k.logo ? `<div class="av${k.logoSolid ? '' : ' lg'}"><img src="${esc(k.logo)}" alt=""></div>` : `<div class="av">${initial}</div>`;
  const slides = tweets.map((t, i) => slide(k, css, `<div class="w"><div class="card">
      <div class="who">${avatar}<div><b>${esc(k.name)}</b>${k.handle ? `<span>@${esc(k.handle)}</span>` : ''}</div></div>
      <div class="tx" style="font-size:${fit(t, [[60, 74], [110, 64], [170, 54], [280, 44]])}px">${lines(t)}</div>
      <div class="foot"><span>${esc(k.date)}</span>${i === 0 && tweets.length > 1 ? '<span class="sw">Swipe ›</span>' : ''}</div></div></div>${pageNo(i, tweets.length)}`));
  const e = endingOf(c);
  return e ? [...slides, endSlide(k, e, 'card')] : slides;
}
