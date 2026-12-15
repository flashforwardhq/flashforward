'use client';
// Activity (#/activity, app 1.16.2): everything FlashForward ran for this business, newest first, with what went wrong
// in full, and the problems met elsewhere (Chrome checks, a task's check). The top bar's pill opens it. Its own data:
// GET /api/b/<id>/activity?page=1 (src/store.ts → activityPage), 50 runs at a time, loaded again every 15 s.
import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../../components/icons.tsx';
import { ToolIcon } from '../../components/ui.tsx';
import type { Shell } from '../../lib/use-shell.ts';
import * as api from '../../lib/api.ts';
import { when } from '../../lib/format.ts';

const hm = (d: string) => new Date(d).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const secs = (ms: number) => (ms < 60_000 ? `${Math.max(1, Math.round(ms / 1000))} s` : `${(ms / 60_000).toFixed(1)} min`);
const stepName = (s: string) => s.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
const STATUS: Record<string, [string, string]> = {
  done: ['Done', 'done'], failed: ['Failed', 'failed'], running: ['Running', 'running'], queued: ['Waiting', 'queued'], skipped: ['Stopped', 'queued'],
};

export function Activity({ shell }: { shell: Shell }) {
  const { S } = shell;
  const [only, setOnly] = useState<'' | 'problems'>('');
  const [runs, setRuns] = useState<any[]>([]);
  const [problems, setProblems] = useState<any[]>([]);
  const [more, setMore] = useState(false);
  const [open, setOpen] = useState<Set<number>>(new Set());
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  // The newest page, again every 15 s (older pages the owner loaded stay below it).
  const load = useCallback(async () => {
    try {
      const r = await api.activityPage(undefined, only);
      setRuns((was) => { const ids = new Set(r.runs.map((x: any) => x.id)); return [...r.runs, ...was.filter((x) => !ids.has(x.id) && x.id < (r.runs.at(-1)?.id ?? 0))]; });
      setProblems(r.problems); setMore((m) => m || r.more); setError('');
    } catch (e: any) { setError(e.message); }
    finally { setLoading(false); }
  }, [only]);
  useEffect(() => { setRuns([]); setMore(false); setLoading(true); void load(); const t = setInterval(load, 15_000); return () => clearInterval(t); }, [load, S.business?.id]);
  const older = async () => {
    const r = await api.activityPage(runs.at(-1)?.id, only).catch((e) => { setError(e.message); return null; });
    if (r) { setRuns((was) => [...was, ...r.runs]); setMore(r.more); }
  };
  const toggle = (id: number) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const limit = S.agentLimit;
  const cap = S.dailyCap;
  const failed = runs.filter((r) => r.status === 'failed').length;
  return (
    <main className="content">
      <div className="page narrow">
        <div className="page-h"><h1>Activity</h1><p>Everything Flash ran for {shell.bizName()}, newest first, and what went wrong.</p></div>

        {limit ? (
          <section className="card act-limit">
            <h3><Icon name="alert" size={16} /> {limit.agent} hit its usage limit</h3>
            <p>Since {hm(limit.at)}, {limit.jobs === 1 ? 'one job' : `${limit.jobs} jobs`} stopped because {limit.agent} said its plan’s limit was used up. It resets at <b>{hm(limit.until)}</b>. Flash carries on by itself then; nothing for you to do.</p>
            <p className="muted sm-t">You can also wait less by changing your {limit.agent} plan, or run less: Settings → The loop. What {limit.agent} said: “{limit.said}”</p>
          </section>
        ) : null}

        {cap && !limit ? (
          <section className="card act-limit">
            <h3><Icon name="alert" size={16} /> Today’s agent runs are used</h3>
            <p>{shell.bizName()} may use <b>{cap.limit} agent runs a day</b> (Settings → How much work), and {cap.used} ran today. So {cap.waiting === 1 ? 'one job waits' : `${cap.waiting} jobs wait`} until tomorrow{cap.from !== '00:00' ? `, from ${cap.from}` : ''}: {cap.steps.join(', ')}.</p>
            <div className="row act-cap">
              {cap.level !== 'busy' && cap.limit < 25 ? <button className="btn sm primary" onClick={shell.on('level', 'busy')}>Raise to 25 a day and run them now</button> : null}
              <a className="btn sm" href="#/settings/work">Choose the limit</a>
            </div>
            <p className="muted sm-t">Each run uses your agent’s plan (Claude Code, Codex…). Work you start yourself always runs.</p>
          </section>
        ) : null}

        <div className="act-tabs">
          <button className={`sugg${only === '' ? ' on' : ''}`} onClick={() => setOnly('')}>Everything</button>
          <button className={`sugg${only === 'problems' ? ' on' : ''}`} onClick={() => setOnly('problems')}>Problems only</button>
          <a className="sugg" href="#/settings/loop">What’s waiting and why</a>
        </div>

        {error ? <p className="c-red sm-t">{error}</p> : null}
        <section className="card act-list">
          {loading && !runs.length ? <p className="muted sm-t">Loading…</p>
            : !runs.length ? <p className="muted sm-t">{only ? 'Nothing has gone wrong.' : 'Nothing has run yet.'}</p>
            : runs.map((r) => {
              const [label, cls] = STATUS[r.status] ?? [r.status, 'queued'];
              const t = shell.tool(r.tool);
              const title = r.status === 'done' ? r.summary || r.why : r.why || stepName(r.step);
              const long = !!r.error && r.error.length > 160;
              return (
                <div key={r.id} className={`act-i ${cls}`}>
                  <ToolIcon shell={shell} id={r.tool} size={12} fallback={r.status === 'failed' ? 'alert' : 'clock'} />
                  <div className="grow">
                    <b>{title || stepName(r.step)}</b>
                    <span className="muted sm-t">{t?.name ?? (r.tool === 'business' ? 'Setup' : r.tool === 'core' ? 'Checks' : r.tool)} · {stepName(r.step)} · {when(r.ended_at ?? r.started_at ?? r.run_at)}{r.ms ? ` · ${secs(r.ms)}` : ''}{r.attempts > 1 ? ` · tried ${r.attempts} times` : ''}</span>
                    {r.error ? <p className={`act-err${long && !open.has(r.id) ? ' cut' : ''}`}>{r.error}</p> : null}
                    {long ? <button className="linkish sm-t" onClick={() => toggle(r.id)}>{open.has(r.id) ? 'Show less' : 'Show all'}</button> : null}
                  </div>
                  <span className={`act-s ${cls}`}>{label}</span>
                </div>
              );
            })}
          {more ? <button className="btn sm" onClick={older}>Show older</button> : null}
          {only === 'problems' && failed ? <p className="muted sm-t">{failed} failed run{failed === 1 ? '' : 's'} shown. A failed job is tried again by itself; Ready for you asks you when it needs you.</p> : null}
        </section>

        {problems.length ? (
          <section className="card act-list">
            <h3>Other problems</h3>
            <p className="muted sm-t">Errors you met outside these runs: Chrome checks, a task’s check, start-up.</p>
            {problems.map((p) => (
              <div key={p.id} className="act-i failed">
                <span className="mi c-gray"><Icon name="alert" size={12} /></span>
                <div className="grow"><b>{p.place || 'Problem'}</b>
                  <span className="muted sm-t">{when(p.last_at)}{p.times > 1 ? ` · ${p.times} times since ${when(p.first_at)}` : ''}</span>
                  <p className="act-err">{p.message}</p></div>
              </div>
            ))}
          </section>
        ) : null}
      </div>
    </main>
  );
}
