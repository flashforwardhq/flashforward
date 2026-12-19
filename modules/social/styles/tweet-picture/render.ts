import { type Kit, backdrop, slide, endSlide, endingOf, esc, lines, fit, str, need, picture, hashSeed } from '../kit.ts';

// A post on X from the business's account, as a screenshot (dark or light): the name and logo, the text (optionally
// cut with "Show more"), and one picture, always shown whole (except the website screenshot). The picture is a photo as it is (one of the owner's, or site.png), or one
// the image model made (content.picture.file, set by FlashForward). Without either, a picture with a headline is
// drawn here in the brand's colours.
const ICON = {
  reply: '<svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 12a8 7 0 1 1 3.6 5.9L4 19.5l1.2-3.6A6.8 6.8 0 0 1 4 12z"/></svg>',
  repost: '<svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4L4 7l3 3M4 7h11a4 4 0 0 1 4 4v1M17 20l3-3-3-3M20 17H9a4 4 0 0 1-4-4v-1"/></svg>',
  like: '<svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>',
  views: '<svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 20V10M10 20V4M15 20v-8M20 20v-5"/></svg>',
  share: '<svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 8l5-5 5 5M4 14v6h16v-6"/></svg>',
  save: '<svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M6 3h12v18l-6-4-6 4V3z"/></svg>',
  tick: '<svg viewBox="0 0 24 24" width="34" height="34"><path fill="#1D9BF0" d="M22.3 12l-2.1-2.4.3-3.2-3.1-.7-1.6-2.8L12.8 4 12 3.7l-.8.3-3 1.1L6.6 7.9l-3.1.7.3 3.2L1.7 12l2.1 2.4-.3 3.2 3.1.7 1.6 2.8 3-1.3.8-.3.8.3 3 1.3 1.6-2.8 3.1-.7-.3-3.2z"/><path fill="#fff" d="M10.6 15.6L7.4 12.4l1.4-1.4 1.8 1.8 4.6-4.6 1.4 1.4z"/></svg>',
};

export default function render(c: any, k: Kit): string[] {
  const text = str(c.text, 400);
  const pic = c.picture && typeof c.picture === 'object' ? c.picture : {};
  const headline = str(pic.headline, 80);
  const subline = str(pic.subline, 90);
  need(text, '"text"');
  need(pic.photo || pic.scene || headline || pic.file, '"picture": a photo, or a scene for the image model');
  const dark = str(c.mode, 10) !== 'light';
  const t = dark ? { bg: '#000', ink: '#E7E9EA', dim: '#71767B', line: '#2F3336', link: '#1D9BF0' } : { bg: '#fff', ink: '#0F1419', dim: '#536471', line: '#EFF3F4', link: '#1D9BF0' };
  const css = `
.w{position:absolute;inset:0;background:${t.bg};color:${t.ink};display:flex;flex-direction:column;justify-content:center;padding:64px 56px 48px;gap:28px}
.w>*{flex:none}
.who{display:flex;gap:22px;align-items:center}
.av{width:96px;height:96px;border-radius:50%;background:var(--accent);color:var(--on-accent);display:grid;place-items:center;font-weight:800;font-size:46px;flex:none;overflow:hidden}
.av img{width:100%;height:100%;object-fit:cover;display:block}
.av.lg{background:transparent}
.av.lg img{object-fit:contain}
.nm{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;font-size:34px;line-height:1.2}
.nm b{font-weight:760}
.nm span{color:${t.dim}}
.dots{margin-left:auto;flex:none;white-space:nowrap;font-size:40px;color:${t.dim};letter-spacing:2px;align-self:flex-start}
.tx{line-height:1.32;font-weight:420;white-space:normal}
.tx .more{color:${t.link};font-weight:500}
/* The picture's box takes the picture's own shape (the hidden .size copy sets its height), so the post hugs it like
   a real one; a picture too tall for the space left makes the box shrink to fit, never past 360 px. */
.w>.pic{position:relative;flex:0 1 auto;min-height:360px;border-radius:30px;overflow:hidden;border:2px solid ${t.line};background:${t.line}}
.w>.pic.draw{flex:1 1 auto;min-height:420px}
.pic img{object-fit:cover}
.pic img.size{position:static;display:block;width:100%;height:auto;visibility:hidden}
.pic.fit .blur,.pic.site .blur{filter:blur(48px) brightness(.55) saturate(1.2);transform:scale(1.25)}
.pic.fit .front,.pic.site .front{object-fit:contain}
.drawn{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:center;gap:22px;padding:56px 64px;background:${backdrop(k)};color:var(--ink)}
.drawn .bar{width:60px;height:6px;border-radius:3px;background:var(--accent)}
.drawn .h{font-family:var(--display);font-weight:800;line-height:1.05;letter-spacing:-.015em}
.drawn small{font-size:30px;font-weight:500;opacity:.82}
.drawn .ph{position:absolute;right:48px;top:48px;bottom:48px;width:42%;border-radius:20px;overflow:hidden}
.drawn .ph img{object-fit:cover}
.act{display:flex;align-items:center;gap:0;color:${t.dim};padding:4px 4px 0;font-size:30px}
.act span{display:flex;align-items:center;gap:10px;flex:1}
.act .end{flex:none;display:flex;gap:34px}`;
  const initial = esc([...k.name.trim()][0]?.toUpperCase() ?? '•');
  const avatar = k.logo ? `<div class="av${k.logoSolid ? '' : ' lg'}"><img src="${esc(k.logo)}" alt=""></div>` : `<div class="av">${initial}</div>`;
  const handle = k.handle ? `@${esc(k.handle)} · ` : '';

  // The hidden copy that gives the box the picture's own shape.
  const size = (f: string) => `<img class="size" src="${esc(f)}" alt="">`;
  // The picture: a made one (shown whole, words and all), a photo as it is, else the headline drawn in the brand.
  let inner = '';
  let cls = ' draw';
  const made = str(pic.file, 80);
  const photo = str(pic.photo, 80) || str(pic.ref, 80);
  if (made && picture(k, made)) {
    cls = ' fit';
    inner = `${size(made)}${picture(k, made).replace('<img ', '<img class="blur" ')}${picture(k, made, 'object-fit:contain').replace('<img ', '<img class="front" ')}`;
  } else if (photo && picture(k, photo)) {
    // A photo or screenshot is shown whole (never cropped through a face or headline), a blurred copy filling any extra space.
    if (/^site/.test(photo)) { cls = ' site'; inner = `${size(photo)}${picture(k, photo).replace('<img ', '<img class="blur" ')}${picture(k, photo, 'object-fit:contain;object-position:center').replace('<img ', '<img class="front" ')}`; }
    else { cls = ' fit'; inner = `${size(photo)}${picture(k, photo).replace('<img ', '<img class="blur" ')}${picture(k, photo, 'object-fit:contain').replace('<img ', '<img class="front" ')}`; }
  } else {
    need(headline, '"picture": a photo from the folder (none of the names matched), or a headline');
    inner = `<div class="drawn"><span class="bar"></span><div class="h" style="font-size:${fit(headline, [[20, 84], [35, 70], [55, 58], [80, 48]])}px;max-width:${photo ? '52%' : '100%'}">${lines(headline)}</div>${subline ? `<small style="max-width:52%">${esc(subline)}</small>` : ''}</div>`;
  }

  const n = counts(text);
  const more = c.more === true ? ' <span class="more">Show more</span>' : '';
  const post = slide(k, css, `<div class="w">
    <div class="who">${avatar}<div class="nm"><b>${esc(k.name)}</b>${ICON.tick}<span>${handle}${esc(k.date)}</span></div><div class="dots">···</div></div>
    <div class="tx" style="font-size:${fit(text, [[60, 56], [120, 48], [200, 42], [280, 38], [400, 33]])}px">${lines(text)}${more}</div>
    <div class="pic${cls}">${inner}</div>
    <div class="act"><span>${ICON.reply}${n.replies}</span><span>${ICON.repost}${n.reposts}</span><span>${ICON.like}${n.likes}</span><span>${ICON.views}${n.views}</span><div class="end">${ICON.save}${ICON.share}</div></div>
  </div>`);
  const e = endingOf(c);
  return e ? [post, endSlide(k, e, dark ? 'brand' : 'light')] : [post];
}

/** The reply, repost, like and view counts on the post (the owner's choice, 2026-12-18: they make it persuasive).
 *  Drawn here, never written by the model: modest, believable for a small account, and the same for the same text. */
export function counts(text: string) {
  const h = hashSeed(text);
  const likes = 180 + (h % 1100);
  const fmt = (x: number) => (x >= 10_000 ? `${Math.round(x / 1000)}K` : x >= 1000 ? `${(x / 1000).toFixed(1).replace(/\.0$/, '')}K` : String(x));
  return {
    replies: fmt(Math.round(likes * (0.08 + ((h >>> 4) % 20) / 100))),
    reposts: fmt(Math.round(likes * (0.05 + ((h >>> 9) % 10) / 100))),
    likes: fmt(likes),
    views: fmt(likes * (25 + ((h >>> 13) % 35))),
  };
}
