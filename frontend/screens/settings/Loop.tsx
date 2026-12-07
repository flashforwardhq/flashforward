'use client';
// Settings → The loop now and Engine. Data: GET /api/b/<id>/loop (loopState in src/heartbeat.ts), POST /api/engine.
import { useCallback, useEffect, useState } from 'react';
import * as api from '../../lib/api.ts';
import { Icon } from '../../components/icons.tsx';
import type { Shell } from '../../lib/use-shell.ts';

export type Loop = { data: any; error: string; refresh: () => Promise<void> };

/** The open business's loop, loaded now and every 10 s while the page is open and visible. */
export function useLoop(bid: number): Loop {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    try { const d = await api.loadLoop(); if (api.businessId() === bid) { setData(d); setError(''); } } catch (e: any) { setError(e.message); }
  }, [bid]);
  useEffect(() => {
    setData(null);
    void refresh();
    const t = setInterval(() => { if (!document.hidden) void refresh(); }, 10_000);
    return () => clearInterval(t);
  }, [refresh]);
  return { data, error, refresh };
}

const KIND_ICON: Record<string, string> = { scheduled: 'clock', retry: 'refresh', paused: 'pause', quiet: 'moon', limit: 'chart', behind: 'clock', woke: 'clock', next: 'play', module: 'alert' };
const laneName = (l: string | null) => (l === 'quick' ? 'Quick' : l === 'long' ? 'Long' : '');
const since = (t: string) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** What's running on this computer (every business) and this business's waiting jobs, each with why. */
export function LoopNow({ loop, shell }: { loop: Loop; shell: Shell }) {
  const d = loop.data;
  if (!d) return <section className="card" id="loop"><h3>The loop now</h3><p className="muted sm-t">{loop.error ? `Couldn’t load: ${loop.error}` : 'Loading…'}</p></section>;
  return (
    <section className="card" id="loop">
      <div className="sec-h"><h3>The loop now</h3><button className="btn sm ghost" onClick={() => void loop.refresh()}><Icon name="refresh" size={13} /> Refresh</button></div>
      <p className="muted sm-t">One loop does the work for every business: {plural(d.engine.quick, 'quick job')} and {plural(d.engine.long, 'long job')} at a time, at most one of each per business. Quick: posting, reading results. Long: Claude, research, Reels.</p>
      <h4>Running on this computer</h4>
      {d.running.length ? d.running.map((r: any) => (
        <div key={r.id} className="li-row"><span className="chip">{laneName(r.lane)}</span><div className="grow"><b>{r.label}</b><span>{r.mine ? 'This business' : r.business} · since {since(r.started_at)}</span></div>{r.mine ? <button className="btn sm ghost" onClick={shell.on('stopRun', r.id)}><Icon name="pause" size={12} /> Stop</button> : null}</div>
      )) : <p className="muted sm-t">Nothing is running.</p>}
      <h4>Waiting for {d.business.name}</h4>
      {d.waiting.length ? d.waiting.map((w: any) => (
        <div key={w.id} className="li-row"><Icon name={KIND_ICON[w.kind] ?? 'clock'} size={14} /><div className="grow"><b>{w.label}</b><span>{w.reason}</span></div>{w.lane ? <span className="chip">{laneName(w.lane)}</span> : null}<Move id={w.id} loop={loop} /></div>
      )) : <p className="muted sm-t">Nothing is waiting.</p>}
    </section>
  );
}

/** In an hour, rounded to the minute, as a datetime-local value on this computer's clock. */
function inAnHour() {
  const d = new Date(Date.now() + 3600_000);
  d.setSeconds(0, 0);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

/** Run a waiting job at a time the owner picks (POST /runs/<id>/stop with runAt; heartbeat.stopRun). A running job's Stop
 *  opens the Stop menu instead (components/StopMenu.tsx): just stop, or stop and run it again later. */
function Move({ id, running, loop }: { id: number; running?: boolean; loop: Loop }) {
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState('');
  if (!open) return <button className="btn sm ghost" onClick={() => { setMsg(''); setOpen(true); }}><Icon name="clock" size={12} /> {running ? 'Stop and run at…' : 'Run at…'}</button>;
  async function save(ev: React.FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const v = String(new FormData(ev.currentTarget).get('at') ?? '');
    const at = new Date(v);
    if (!v || Number.isNaN(+at) || +at <= Date.now()) { setMsg('Choose a future date and time.'); return; }
    try {
      const r = await api.moveRun(id, at.toISOString());
      if (!r.ok) { setMsg('It already finished.'); return; }
      setOpen(false);
      await loop.refresh();
    } catch (e: any) { setMsg(e.message); }
  }
  return (
    <form className="row" onSubmit={save}>
      <input className="in" type="datetime-local" name="at" defaultValue={inAnHour()} aria-label="Run it at" />
      <button className="btn sm primary" type="submit">{running ? 'Stop and move' : 'Move'}</button>
      <button className="btn sm ghost" type="button" onClick={() => setOpen(false)}>Cancel</button>
      {msg ? <span className="muted sm-t">{msg}</span> : null}
    </form>
  );
}

const FIELDS: [key: string, label: string, min: number, max: number, about: string][] = [
  ['quick', 'Quick jobs at once', 1, 5, 'Posting, reading results, refreshing tokens: seconds each.'],
  ['long', 'Long jobs at once', 1, 5, 'Each one starts its own agent CLI, so more at once uses your agent plan faster and slows the computer.'],
  ['tickSeconds', 'Check for due jobs every (seconds)', 10, 300, 'A finished job starts the next one straight away either way.'],
  ['planMinutes', 'Ask the tools what’s due every (minutes)', 5, 120, 'Plain code, no Claude.'],
];

/** What this computer does at once, shared by every business. */
export function Engine({ loop, toast }: { loop: Loop; toast: (msg: string, icon?: string) => void }) {
  const [saving, setSaving] = useState(false);
  const e = loop.data?.engine;
  if (!e) return null;
  async function save(ev: React.FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    const f = new FormData(ev.currentTarget);
    const patch: Record<string, number> = {};
    for (const [k] of FIELDS) { const v = String(f.get(k) ?? ''); if (v) patch[k] = Number(v); }
    setSaving(true);
    try { await api.saveEngine(patch); toast('Saved. The loop uses it at its next check, for every business.', 'check'); await loop.refresh(); }
    catch (err: any) { toast(`Couldn’t save: ${err.message}`, 'alert'); }
    setSaving(false);
  }
  return (
    <section className="card"><h3>Engine</h3><p className="sm-t">For <b>every business</b>: how much this computer does at once.</p>
      <form className="biz-f" onSubmit={save} key={FIELDS.map(([k]) => e[k]).join()}>
        {FIELDS.map(([k, label, min, max, about]) => (
          <div key={k} style={{ display: 'contents' }}>
            <label htmlFor={`en-${k}`}>{label}</label>
            <input className="in" id={`en-${k}`} name={k} type="number" min={min} max={max} defaultValue={e[k]} />
            <span className="muted sm-t">{about}</span>
          </div>
        ))}
        <div className="row"><button className="btn sm primary" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button></div>
      </form>
    </section>
  );
}
