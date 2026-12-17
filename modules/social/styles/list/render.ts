import { type Kit, slide, endSlide, endingOf, esc, lines, fit, list, str, need, picture, pageNo, MONO } from '../kit.ts';

export default function render(c: any, k: Kit): string[] {
  const hook = str(c.hook, 120);
  const points = list(c.points, 7, 200);
  need(hook, '"hook"');
  need(points.length >= 2, '"points": at least 2');
  const pics = Array.isArray(c.pictures) ? c.pictures : [];
  const serif = k.display.includes('Serif') || k.display.includes('Instrument');
  const css = `
.shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(6,8,20,.25) 0%,rgba(6,8,20,.58) 45%,rgba(6,8,20,.82) 100%)}
.in{position:absolute;inset:0;padding:88px 84px 96px;display:flex;flex-direction:column;justify-content:space-between}
.eyebrow{font-size:28px;font-weight:750;letter-spacing:5px;text-transform:uppercase;color:var(--accent-text);opacity:.95}
.pic .eyebrow,.pic .t,.pic .go{color:#fff;text-shadow:0 4px 28px rgba(0,0,0,.55)}
.pic .eyebrow{color:rgba(255,255,255,.85)}
.mid{display:flex;flex-direction:column;gap:28px;align-items:center;text-align:center}
.t{color:var(--ink);font-weight:760;line-height:1.15;letter-spacing:-.015em}
.t.cover{font-family:var(--display);font-weight:${serif ? 400 : 850};line-height:1.08}
.badge{display:inline-flex;align-items:center;gap:10px;background:var(--accent);color:var(--on-accent);font-family:${MONO};font-size:30px;font-weight:600;letter-spacing:2px;padding:12px 28px;border-radius:999px;box-shadow:0 8px 24px rgba(0,0,0,.18)}
.foot{display:flex;justify-content:center;align-items:center}
.go{display:inline-flex;align-items:center;gap:10px;padding:16px 34px;border-radius:999px;border:2px solid currentColor;font-size:32px;font-weight:700;color:var(--ink);opacity:.9}
.pic .go{background:rgba(0,0,0,.28);border-color:rgba(255,255,255,.55)}
.brand-f{font-size:28px;font-weight:650;opacity:.65}`;
  const bg = (i: number, inner: string) => {
    const p = picture(k, pics[i]);
    return p ? `${p}<div class="shade"></div><div class="pic">${inner}</div>` : inner;
  };
  const total = points.length + 1;
  const slides = [
    slide(k, css, bg(0, `<div class="in"><div class="eyebrow">${esc(k.name)}</div><div class="mid"><div class="t cover" style="font-size:${fit(hook, [[30, 102], [50, 88], [80, 74], [120, 62]])}px">${lines(hook)}</div></div><div class="foot"><span class="go">Swipe →</span></div></div>`)),
    ...points.map((p, i) => slide(k, css, bg(i + 1, `<div class="in"><div class="eyebrow">${esc(k.name)}</div><div class="mid"><span class="badge">${String(i + 1).padStart(2, '0')} / ${String(points.length).padStart(2, '0')}</span><div class="t" style="font-size:${fit(p, [[50, 70], [90, 60], [140, 52], [200, 44]])}px">${lines(p)}</div></div><div class="foot">${k.handle ? `<span class="brand-f">@${esc(k.handle)}</span>` : '<span></span>'}</div></div>${pageNo(i + 1, total)}`))),
  ];
  const e = endingOf(c);
  return e ? [...slides, endSlide(k, e)] : slides;
}
