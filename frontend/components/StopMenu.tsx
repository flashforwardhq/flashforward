// Stop on any job (app 1.3.0): just stop it, or stop it and run it again later. Opened by the `stopRun` action next to
// the Stop button that was pressed (shell.S.stopAsk); "run it again" is the same as Settings → The loop's
// "Stop and run again at…": the same step with the same input, run then like work the owner started, tried once.
import { useState } from 'react';
import { Icon } from './icons.tsx';
import type { Shell } from '../lib/use-shell.ts';

/** A Date as a datetime-local value on this computer's clock. */
const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
function at(h: number, m = 0, plusDays = 0) { const d = new Date(); d.setDate(d.getDate() + plusDays); d.setHours(h, m, 0, 0); return d; }

export function StopMenu({ shell }: { shell: Shell }) {
  const a = shell.S.stopAsk as null | { run: number; x: number; top: number; bottom: number };
  const [pick, setPick] = useState('');
  if (!a) return null;
  const now = new Date();
  const hour = new Date(Math.ceil((now.getTime() + 3600_000) / 300_000) * 300_000); // in an hour, on a 5-minute mark
  const opts: [string, Date][] = [['In an hour', hour]];
  if (now < at(19, 30)) opts.push(['Tonight, 20:00', at(20)]);
  opts.push(['Tomorrow, 09:00', at(9, 0, 1)]);
  // Next to the button, kept on screen: below it, or above it near the bottom of the window.
  const W = 260, H = 250;
  const left = Math.max(8, Math.min(a.x, window.innerWidth - W - 8));
  const style = a.bottom + H > window.innerHeight ? { left, bottom: window.innerHeight - a.top + 6 } : { left, top: a.bottom + 6 };
  const iso = (d: Date) => `${a.run}|${d.toISOString()}`;
  return (
    <>
      <div className="stop-back" onClick={shell.on('stopClose')} />
      <div className="stop-menu" style={style} role="menu" aria-label="Stop this job">
        <p className="stop-h">Stop this job? <span>It keeps what it found so far.</span></p>
        <button role="menuitem" onClick={shell.on('stopNow', a.run)}><Icon name="pause" size={13} /> Just stop</button>
        <p className="stop-l">Stop, and run it again</p>
        {opts.map(([label, d]) => <button key={label} role="menuitem" onClick={shell.on('stopAt', iso(d))}><Icon name="clock" size={13} /> {label}</button>)}
        <div className="stop-pick">
          <input type="datetime-local" aria-label="Run it again at" value={pick || local(at(9, 0, 1))} min={local(now)} onChange={(e) => setPick(e.currentTarget.value)} />
          <button className="btn sm" onClick={(e) => { const d = new Date(pick || local(at(9, 0, 1))); setPick(''); shell.on('stopAt', `${a.run}|${Number.isNaN(+d) ? '' : d.toISOString()}`)(e); }}>Run then</button>
        </div>
      </div>
    </>
  );
}
