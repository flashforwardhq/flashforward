'use client';
// The live card for one of Flash's runs (reading a site, searching the web, making ideas…), like Claude Code's
// activity view: one row per page read or search, Claude's notes, and Stop. The run's data is S.runs[id], which the
// dashboard keeps current while the run is live (shell.watchRun polls GET /api/b/<id>/runs/<run>).
import { useEffect, useState } from 'react';
import { Icon } from './icons.tsx';
import type { Shell } from '../lib/use-shell.ts';
import { ProblemHelp } from './ProblemHelp.tsx';

export const LIVE = ['queued', 'running'];
/** Why a waiting run is held by its business's settings (the server's `wait.kind`), and its icon, as Settings → The loop. */
const HELD: Record<string, string> = { quiet: 'moon', paused: 'pause', limit: 'chart', module: 'alert' };
const VERB: Record<string, string> = { Read: 'Read', WebSearch: 'Search', WebFetch: 'Fetch', Chrome: 'Open', Image: 'Make', Draw: 'Draw' };
const ago = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`; };
const pathOf = (u: string) => { try { return new URL(u).pathname.replace(/\/$/, '') || '/'; } catch { return u; } };
const goesUp = (at: string) => (at && new Date(at).getTime() > Date.now() + 60_000
  ? new Date(at).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** Time since a moment, ticking every second. */
function Since({ t0 }: { t0: number }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, []);
  return <span>{ago(Date.now() - t0)}</span>;
}

/** Is this run still queued or running? */
export const runLive = (shell: Shell, id: number) => LIVE.includes(shell.S.runs[id]?.status);

export function RunCard({ shell, run: id, kind, title }: { shell: Shell; run: number; kind: string; title: string }) {
  const r = shell.S.runs[id];
  useEffect(() => { if (!r) shell.watchRun(id); }, [r, id, shell]);
  if (!r) return <div className="fc run"><div className="rn-h"><Icon name="globe" size={13} /><b>{title}</b><span className="rn-by">Claude</span></div><div className="rn-body"><div className="rn-note">Loading…</div></div></div>;

  const out = r.output ?? {};
  const items: any[] = out.items ?? [];
  const facts: any[] = out.facts ?? [];
  const status = LIVE.includes(r.status) ? 'run' : r.status === 'done' ? 'ok' : r.status === 'skipped' ? 'stopped' : 'err';
  const live = status === 'run', queued = r.status === 'queued', search = kind === 'search';
  const count = search ? (out.found?.length ?? 0) : kind === 'ideas' ? (out.ideas?.length ?? 0) : kind === 'study' ? (out.posts?.length ?? 0) : facts.length;
  const t0 = r.started_at ? Date.parse(r.started_at) : Date.now();
  const rowsN = items.filter((x) => x.k === 'row').length;
  const what = search ? `${plural(rowsN, 'step')} · ${count} found` : kind === 'file' ? `1 file · ${count} facts` : kind === 'site' ? `${plural(rowsN, 'page')} · ${count} facts`
    : kind === 'ideas' ? plural(count, 'idea') : kind === 'study' ? `${plural(rowsN, 'page')} · ${count} posts read` : plural(rowsN, 'step');
  const booked = queued ? goesUp(r.run_at) : '';
  // Held by the business's settings (quiet hours, paused, today's limit used): say so, without a spinner.
  const held = queued ? HELD[r.wait?.kind] : '';

  return (
    <div className={`fc run ${live ? 'live' : ''}`}>
      <div className="rn-h"><Icon name={kind === 'file' ? 'file' : 'globe'} size={13} /><b>{title}</b><span className="rn-by">Claude</span></div>
      <div className="rn-body">
        {items.length ? items.map((it, i) => {
          if (it.k === 'note') return <div key={i} className="rn-note">{it.text}</div>;
          const n = kind === 'site' ? facts.filter((f) => pathOf(`https://x${String(f.from ?? '').startsWith('/') ? f.from : `/${f.from ?? ''}`}`) === pathOf(it.target)).length : 0;
          return (
            <div key={i} className={`rn-row st-${it.status}`}>
              {it.status === 'run' ? <i className="rn-spin" /> : it.status === 'ok' ? <span className="rn-ok"><Icon name="check" size={12} /></span> : <span className="rn-err"><Icon name="x" size={12} /></span>}
              <b>{VERB[it.tool] ?? it.tool}</b><code title={it.target}>{it.label}</code>
              {it.status === 'ok' && n ? <span className="rn-n">{plural(n, 'fact')}</span> : it.status === 'err' ? <span className="rn-n">couldn’t open</span> : null}
            </div>
          );
        }) : live ? <div className="rn-note">{search ? 'Starting the search…' : kind === 'site' ? 'Opening the site…' : 'Starting…'}</div> : null}
        {r.status === 'failed' && r.error ? <><div className="rn-note err">{r.error}</div><ProblemHelp message={String(r.error)} place={title} shell={shell} /></> : null}
      </div>
      <div className="rn-f">
        {live ? (
          <>
            <span className="rn-live">{booked ? <><Icon name="clock" size={12} /> Scheduled for {booked}</> : held ? <><Icon name={held} size={12} /> {r.wait.reason}</> : <><i className="rn-spin" />{queued ? (r.wait?.kind === 'behind' ? r.wait.reason : 'Waiting for its turn') : items.length ? (search ? `Searching · ${count} found so far` : 'Working') : 'Starting Claude'}… <Since t0={t0} /></>}</span>
            <button className="btn sm ghost" onClick={shell.on('stopRun', ['site', 'search', 'file'].includes(kind) ? `${id}:now` : id)}><Icon name="pause" size={12} /> Stop</button>
          </>
        ) : <span>{status === 'stopped' ? 'Stopped · ' : status === 'err' ? 'Failed · ' : ''}{what} · {ago(r.ms ?? 0)}</span>}
      </div>
    </div>
  );
}
