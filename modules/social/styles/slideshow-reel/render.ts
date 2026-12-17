import { type Kit, slide, endingOf, lines, fit, str, need, esc, picture, REEL_H, MONO } from '../kit.ts';

type Beat = { text: string; picture: unknown };
function read(c: any) {
  const hook = str(c.hook, 100);
  const beats: Beat[] = (Array.isArray(c.beats) ? c.beats : []).slice(0, 8)
    .map((b: any) => ({ text: str(typeof b === 'string' ? b : b?.text, 140), picture: b?.picture })).filter((b: Beat) => b.text);
  return { hook, beats, ending: endingOf(c) };
}
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

/** How long each screen shows: the hook 2.5 s, a beat long enough to read twice, the ending 3 s. */
export function seconds(c: any): number[] {
  const { beats, ending } = read(c);
  return [2.6, ...beats.map((b) => Math.max(2.4, Math.min(5, 1.4 + words(b.text) * 0.3))), ...(ending ? [3.2] : [])];
}

export default function render(c: any, k: Kit): string[] {
  const { hook, beats, ending } = read(c);
  need(hook, '"hook"');
  need(beats.length >= 2, '"beats": at least 2, each with "text"');
  const n = beats.length + 1 + (ending ? 1 : 0);
  const serif = k.display.includes('Instrument') || k.display.includes('Serif');
  // Words stay between y 330 and 1480: Instagram's own buttons and caption cover the top and bottom of a Reel.
  const css = `
.shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(6,8,20,.32) 0%,rgba(6,8,20,.68) 42%,rgba(6,8,20,.72) 72%,rgba(6,8,20,.38) 100%)}
.bar{position:absolute;left:90px;right:90px;top:245px;display:flex;gap:10px}
.bar i{flex:1;height:8px;border-radius:4px;background:currentColor;opacity:.26}.bar i.on{opacity:.95}
.t{position:absolute;left:96px;right:96px;top:330px;bottom:440px;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:34px;text-align:center;line-height:1.14;letter-spacing:-.015em}
.on-pic{color:#fff;text-shadow:0 4px 28px rgba(0,0,0,.55)}
.eb{font-size:28px;font-weight:750;letter-spacing:5px;text-transform:uppercase;color:var(--accent-text);text-shadow:none}
.on-pic .eb{color:rgba(255,255,255,.85)}
.hook{font-family:var(--display);font-weight:${serif ? 400 : 850};line-height:1.08}
.beat{font-weight:760}
.num{display:inline-block;background:var(--accent);color:var(--on-accent);font-family:${MONO};font-size:30px;font-weight:600;letter-spacing:2px;padding:12px 28px;border-radius:999px;text-shadow:none;box-shadow:0 8px 24px rgba(0,0,0,.22)}
.cta{align-self:center;background:var(--accent);color:var(--on-accent);font-size:44px;font-weight:760;padding:24px 44px;border-radius:999px;text-shadow:none;box-shadow:0 12px 30px rgba(0,0,0,.22)}
.h{font-size:36px;font-weight:600;opacity:.75}`;
  const bar = (i: number) => `<div class="bar">${Array.from({ length: n }, (_, j) => `<i class="${j <= i ? 'on' : ''}"></i>`).join('')}</div>`;
  const screen = (i: number, pic: unknown, inner: string) => {
    const p = picture(k, pic);
    return slide(k, css, `${p ? `${p}<div class="shade"></div>` : ''}<div class="${p ? 'on-pic' : ''}" style="position:absolute;inset:0">${bar(i)}${inner}</div>`, REEL_H);
  };
  const out = [
    screen(0, c.picture, `<div class="t"><div class="eb">${esc(k.name)}</div><div class="hook" style="font-size:${fit(hook, [[24, 122], [40, 106], [60, 90], [100, 74]])}px">${lines(hook)}</div></div>`),
    ...beats.map((b, i) => screen(i + 1, b.picture, `<div class="t"><div class="num">${String(i + 1).padStart(2, '0')} / ${String(beats.length).padStart(2, '0')}</div><div class="beat" style="font-size:${fit(b.text, [[40, 82], [70, 72], [100, 62], [140, 54]])}px">${lines(b.text)}</div></div>`)),
  ];
  if (ending) out.push(screen(n - 1, null, `<div class="t"><div class="eb">${esc(k.name)}</div><div class="hook" style="font-size:${fit(ending.line, [[40, 100], [70, 84], [110, 70], [160, 58]])}px">${lines(ending.line)}</div>${ending.cta ? `<div class="cta">${esc(ending.cta)}</div>` : ''}${k.handle ? `<div class="h">@${esc(k.handle)}</div>` : ''}</div>`));
  return out;
}
