import { type Kit, backdrop, slide, endSlide, endingOf, esc, lines, fit, str, need, picture } from '../kit.ts';

// A post from the business's Facebook Page: the Page's name, the text, the ad picture, Like · Comment · Share.
// The ad picture is made by the image model (content.picture.file, set by FlashForward). Without one, the ad is
// drawn here instead: the headline in the brand's colours, beside the reference photo if there is one.
const ICON = {
  globe: '<svg viewBox="0 0 16 16" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.4"><circle cx="8" cy="8" r="6.5"/><path d="M1.5 8h13M8 1.5c2 2.2 2 10.8 0 13M8 1.5c-2 2.2-2 10.8 0 13"/></svg>',
  like: '<svg viewBox="0 0 24 24" width="44" height="44" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M7 10v11H3V10h4zm0 0l4-7c1.7 0 2.6 1.2 2.2 2.8L12.5 9H19a2 2 0 0 1 2 2.3l-1.3 7.6A2.5 2.5 0 0 1 17.2 21H7"/></svg>',
  comment: '<svg viewBox="0 0 24 24" width="44" height="44" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M4 5h16v11H9l-5 4V5z"/></svg>',
  share: '<svg viewBox="0 0 24 24" width="44" height="44" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M14 4l7 7-7 7v-4c-5 0-8 1.5-11 5 1-6 4-10 11-11V4z"/></svg>',
};

export default function render(c: any, k: Kit): string[] {
  const text = str(c.text, 400);
  const pic = c.picture && typeof c.picture === 'object' ? c.picture : {};
  const headline = str(pic.headline, 80);
  const subline = str(pic.subline, 90);
  need(text, '"text"');
  need(headline, '"picture.headline"');
  const serif = k.display.includes('Serif') || k.display.includes('Instrument');
  const css = `
.w{position:absolute;inset:0;background:#fff;color:#050505;display:flex;flex-direction:column;justify-content:center;padding:0 52px;gap:34px}
.who{display:flex;gap:22px;align-items:center}
.av{width:96px;height:96px;border-radius:50%;background:var(--accent);color:var(--on-accent);display:grid;place-items:center;font-weight:800;font-size:46px;flex:none;overflow:hidden}
.av img{width:100%;height:100%;object-fit:cover;display:block}
.av.lg{background:transparent}
.av.lg img{object-fit:contain}
.who b{display:block;font-size:36px;font-weight:720}
.who span{display:flex;align-items:center;gap:8px;font-size:28px;color:#65676B;margin-top:2px}
.dots{margin-left:auto;font-size:42px;color:#65676B;letter-spacing:2px}
.tx{line-height:1.34;font-weight:450;color:#111315}
.ad{position:relative;width:100%;aspect-ratio:16/9;overflow:hidden;border-radius:16px;background:var(--bg);box-shadow:0 12px 34px rgba(0,0,0,.1),0 0 0 1px rgba(0,0,0,.06)}
.ad img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.drawn{position:absolute;inset:0;display:flex;align-items:center;padding:40px 52px;gap:36px;background:${backdrop(k)}}
.drawn .h{flex:1.15;color:var(--ink);font-family:var(--display);font-weight:${serif ? 400 : 800};line-height:1.06;letter-spacing:-.015em;display:flex;flex-direction:column;gap:18px}
.drawn .bar{width:56px;height:5px;border-radius:3px;background:var(--accent)}
.drawn .h small{display:block;font-family:Inter,sans-serif;font-size:26px;font-weight:500;opacity:.82;letter-spacing:0;line-height:1.3}
.drawn .p{position:relative;flex:.85;height:100%;border-radius:16px;overflow:hidden;background:rgba(255,255,255,.06)}
.drawn .p img{object-fit:contain}
.act{display:flex;justify-content:space-around;border-top:2px solid #E4E6EB;padding-top:26px;color:#65676B;font-size:32px;font-weight:600}
.act span{display:flex;align-items:center;gap:14px}`;
  const initial = esc([...k.name.trim()][0]?.toUpperCase() ?? '•');
  const avatar = k.logo ? `<div class="av${k.logoSolid ? '' : ' lg'}"><img src="${esc(k.logo)}" alt=""></div>` : `<div class="av">${initial}</div>`;
  const made = picture(k, pic.file);
  const ref = picture(k, pic.ref, 'object-fit:contain');
  const ad = made || `<div class="drawn"><div class="h" style="font-size:${fit(headline, [[20, 72], [35, 60], [55, 50], [80, 42]])}px"><span class="bar"></span><span>${lines(headline)}</span>${subline ? `<small>${esc(subline)}</small>` : ''}</div>${ref ? `<div class="p">${ref}</div>` : ''}</div>`;
  const post = slide(k, css, `<div class="w">
    <div class="who">${avatar}<div><b>${esc(k.name)}</b><span>Just now · ${ICON.globe}</span></div><div class="dots">···</div></div>
    <div class="tx" style="font-size:${fit(text, [[90, 46], [160, 40], [230, 36], [400, 32]])}px">${lines(text)}</div>
    <div class="ad">${ad}</div>
    <div class="act"><span>${ICON.like}Like</span><span>${ICON.comment}Comment</span><span>${ICON.share}Share</span></div>
  </div>`);
  const e = endingOf(c);
  return e ? [post, endSlide(k, e, 'light')] : [post];
}
