import { type Kit, slide, endSlide, endingOf, esc, lines, fit, str, need, pageNo, paletteFor } from '../kit.ts';

type Msg = { me: boolean; text: string; time: string };

/** Estimate vertical line units for a chat bubble so slides never overflow. */
function msgWeight(m: Msg): number {
  const breaks = Math.max(0, m.text.split('\n').length - 1);
  const chars = [...m.text].length;
  return 1 + Math.ceil(chars / 32) + breaks;
}

function paginate(msgs: Msg[], hasTop: boolean): Msg[][] {
  const pages: Msg[][] = [];
  let cur: Msg[] = [];
  let used = 0;
  for (const m of msgs) {
    const w = msgWeight(m);
    const maxWeight = pages.length === 0 && hasTop ? 10.5 : 15.5;
    const maxCount = pages.length === 0 && hasTop ? 4 : 6;
    if (cur.length >= 2 && (cur.length >= maxCount || used + w > maxWeight)) {
      pages.push(cur);
      cur = [m];
      used = w;
    } else {
      cur.push(m);
      used += w;
    }
  }
  if (cur.length) pages.push(cur);
  return pages;
}

export default function render(c: any, k: Kit): string[] {
  const contact = str(c.contact, 40) || k.name;
  const top = str(c.top, 110);
  const msgs: Msg[] = (Array.isArray(c.messages) ? c.messages : []).slice(0, 14)
    .map((m: any) => ({ me: m?.from === 'me', text: str(m?.text, 220), time: str(m?.time, 20) })).filter((m: Msg) => m.text);
  need(msgs.length >= 2, '"messages": at least 2');

  const p = paletteFor(k);
  const cardBg = p.dark ? 'rgba(12, 16, 32, .86)' : '#FFFFFF';
  const cardInk = p.dark ? '#F2F4FA' : '#111827';
  const theirBg = p.dark ? '#232A42' : '#ECEEF3';
  const borderCol = p.dark ? 'rgba(255,255,255,.12)' : 'rgba(15,20,25,.08)';
  const pillBg = p.dark ? 'rgba(255,255,255,.10)' : 'rgba(15,20,25,.06)';

  const css = `
.wrap{position:absolute;inset:0;padding:72px 64px 88px;display:flex;flex-direction:column;justify-content:center;gap:36px}
.top{font-family:var(--display);font-weight:${k.display.includes('Serif') || k.display.includes('Instrument') ? 400 : 800};line-height:1.1;letter-spacing:-.015em;text-align:left}
.phone{background:${cardBg};color:${cardInk};border:2px solid ${borderCol};border-radius:44px;padding:42px 44px 48px;display:flex;flex-direction:column;gap:22px;box-shadow:0 32px 84px rgba(0,0,0,.28)}
.hd{display:flex;align-items:center;gap:20px;padding-bottom:22px;border-bottom:2px solid ${borderCol}}
.av{width:84px;height:84px;border-radius:50%;background:var(--accent);display:grid;place-items:center;font-size:38px;font-weight:800;color:var(--on-accent);flex:none}
.hd-info{flex:1;min-width:0}
.hd b{display:block;font-size:38px;font-weight:750;line-height:1.15}
.hd small{display:flex;align-items:center;gap:10px;font-size:28px;opacity:.68;margin-top:2px}
.dot{width:12px;height:12px;border-radius:50%;background:#34C759;display:inline-block}
.ex{font-size:24px;font-weight:650;background:${pillBg};padding:10px 20px;border-radius:999px;letter-spacing:.02em;opacity:.85;white-space:nowrap}
.tm{align-self:center;font-size:26px;opacity:.55;margin:4px 0}
.b{max-width:84%;padding:22px 32px;border-radius:34px;line-height:1.3}
.th{background:${theirBg};align-self:flex-start;border-bottom-left-radius:10px}
.me{background:var(--accent);color:var(--on-accent);align-self:flex-end;border-bottom-right-radius:10px}`;

  const pages = paginate(msgs, !!top);
  const initial = esc([...contact][0]?.toUpperCase() ?? '•');
  const slides = pages.map((page, pi) => {
    const totalChars = page.reduce((acc, m) => acc + [...m.text].length, 0);
    const scaleDown = totalChars > 340 || page.length >= 6 ? -4 : 0;
    return slide(k, css, `<div class="wrap">
      ${pi === 0 && top ? `<div class="top" style="font-size:${fit(top, [[35, 64], [65, 54], [110, 46]])}px">${lines(top)}</div>` : ''}
      <div class="phone">
        <div class="hd"><div class="av">${initial}</div><div class="hd-info"><b>${esc(contact)}</b><small><i class="dot"></i>online</small></div><span class="ex">Example chat</span></div>
        ${pi === 0 && msgs[0].time ? `<div class="tm">${esc(msgs[0].time)}</div>` : ''}
        ${page.map((m) => `<div class="b ${m.me ? 'me' : 'th'}" style="font-size:${fit(m.text, [[40, 46 + scaleDown], [100, 41 + scaleDown], [220, 36 + scaleDown]])}px">${lines(m.text)}</div>`).join('')}
      </div>
    </div>${pageNo(pi, pages.length)}`);
  });
  const e = endingOf(c);
  return e ? [...slides, endSlide(k, e)] : slides;
}
