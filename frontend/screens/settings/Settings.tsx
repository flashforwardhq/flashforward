'use client';
// Settings, the first screen in React (Phase 5, step 2). Everything is for the open business except Engine and
// Appearance, which apply to every business.
//
// The loop (The loop now, Engine, Claude runs used today) is React's own: it loads GET /api/b/<id>/loop every 10 s
// while the page is open and saves POST /api/engine. The business's settings (level, quiet hours, time zone, pause,
// tools…) still change through the dashboard's actions (`shell.on`, `data-change` → lib/dashboard/actions.ts), which save
// them with the rest of the business (api.sync). They move here when the dashboard's state moves to React.
import { useEffect, useState } from 'react';
import { Icon } from '../../components/icons.tsx';
import { Switch, ToolBadge, ToolIcon } from '../../components/ui.tsx';
import type { Shell } from '../../lib/use-shell.ts';
import { stamp } from '../../lib/format.ts';
import { LoopNow, Engine, useLoop } from './Loop.tsx';
import { AgentCard } from '../agent/AgentSetup.tsx';
import { HelpCard } from '../../components/ProblemHelp.tsx';
import { TelemetryCard } from '../../components/Telemetry.tsx';

const ZONES = (() => { try { return (Intl as any).supportedValuesOf('timeZone') as string[]; } catch { return ['Asia/Kolkata', 'UTC']; } })();
const LIMITS: Record<string, number> = { light: 4, normal: 10, busy: 25 };
const runText = (r: any) => r.status === 'done' ? r.summary : r.status === 'failed' ? `${r.summary || 'Failed'}: ${r.error}`
  : r.status === 'running' ? `Running: ${r.step.replace(/_/g, ' ')}` : `Queued: ${r.step.replace(/_/g, ' ')} · ${r.why}`;

export function Settings({ shell }: { shell: Shell }) {
  const { S, D } = shell;
  const b = S.business;
  const name = shell.bizName();
  const loop = useLoop(b.id);
  const [now] = useState(() => S.params[0]);
  // #/settings/activity, #/settings/loop: open at that card.
  useEffect(() => { if (now) document.getElementById(now)?.scrollIntoView({ block: 'start' }); }, [now]);

  const lvl = D.LEVELS.find((l: any) => l.id === S.level) ?? D.LEVELS[1];
  const limit = S.level === 'custom' ? S.dailyLimit : LIMITS[S.level] ?? 10;
  const dark = shell.isDark();
  const mods = S.modules.filter((m: any) => !m.core);

  return (
    <main className="content">
      <div className="page narrow">
        <div className="page-h"><h1>Settings</h1><p>For {name}, except Engine and Appearance, which apply to every business.</p></div>

        <section className="card"><h3>Business</h3>
          <form className="biz-f" onSubmit={shell.onForm('details')} key={`${b.id}:${b.name}:${b.site}`}>
            <label htmlFor="bd-name">Name</label><input className="in" id="bd-name" name="name" defaultValue={b.name} autoComplete="off" />
            <label htmlFor="bd-site">Website</label><input className="in" id="bd-site" name="site" defaultValue={b.site} autoComplete="off" />
            <div className="row"><button className="btn sm primary" type="submit">Save</button></div>
          </form>
        </section>

        <section className="card" id="work"><h3>How much work</h3>
          <div className="seg" role="radiogroup">
            {D.LEVELS.map((l: any) => <button key={l.id} className={l.id === S.level ? 'on' : ''} role="radio" aria-checked={l.id === S.level} onClick={shell.on('level', l.id)}>{l.name}</button>)}
          </div>
          <p className="sm-t">{lvl.desc}</p>
          {S.level === 'custom' ? (
            <div className="row"><label htmlFor="st-limit">Claude runs a day</label>
              <input className="in" id="st-limit" type="number" min={0} max={200} defaultValue={S.dailyLimit} key={S.dailyLimit} data-change="dailyLimit" style={{ maxWidth: '7em' }} /></div>
          ) : null}
          {loop.data ? <p className="sm-t"><b>{loop.data.used} of {limit}</b> agent runs used today.{loop.data.used >= limit ? <span className="c-red"> All used: background work waits until tomorrow{S.dailyCap ? ` (${S.dailyCap.waiting} job${S.dailyCap.waiting === 1 ? '' : 's'} now)` : ''}. Choose a bigger level to run it today.</span> : null}</p> : null}
          <p className="muted sm-t">Runs on your agent CLI’s plan (Settings → Agent and Chrome). A thinking run is one piece of work by your agent, like writing a post. Work you start yourself always runs.</p>
        </section>

        <section className="card"><h3>Before anything goes out</h3>
          {[['always', 'Always ask me', 'Every post and fix waits in Ready for you.'], ['new', 'Only ask about new kinds of work', 'Once you’ve approved 10 of a kind, similar ones go out on their own.']].map(([id, label, d]) => (
            <label key={id} className="radio"><input type="radio" name="ask" checked={S.ask === id} readOnly onClick={shell.on('ask', id)} /><div><b>{label}</b><span>{d}</span></div></label>
          ))}
        </section>

        <section className="card"><h3>Work</h3>
          {S.tools.map((t: any) => (
            <div key={t.id} className="li-row"><ToolIcon shell={shell} id={t.id} /><div className="grow"><b>{t.name}</b></div>
              <ToolBadge shell={shell} t={t} />
              <Switch on={t.on} onClick={shell.on('toggleTool', t.id)} label={`Turn ${t.name} ${t.on ? 'off' : 'on'}`} /></div>
          ))}
        </section>

        <section className="card">
          <div className="sec-h"><h3>Quiet hours</h3><Switch on={S.quiet.on} onClick={shell.on('quietOn')} label={`Quiet hours ${S.quiet.on ? 'off' : 'on'}`} /></div>
          {S.quiet.on ? (
            <>
              <div className="row" key={`${S.quiet.from}-${S.quiet.to}`}>
                <label htmlFor="st-qfrom">From</label><input className="in" id="st-qfrom" type="time" defaultValue={S.quiet.from} data-change="quietFrom" style={{ maxWidth: '10em' }} />
                <label htmlFor="st-qto">to</label><input className="in" id="st-qto" type="time" defaultValue={S.quiet.to} data-change="quietTo" style={{ maxWidth: '10em' }} />
              </div>
              <p className="sm-t">Claude doesn’t work for {name} in these hours. Scheduled posts and other quick “anytime” jobs still go out on time.</p>
            </>
          ) : <p className="sm-t">Off: work for {name} runs at any hour.</p>}
          <div className="row"><label htmlFor="st-tz">Time zone</label>
            <select className="in" id="st-tz" data-change="tz" defaultValue={S.tz} key={S.tz}>
              {[S.tz, ...ZONES.filter((z) => z !== S.tz)].map((z) => <option key={z}>{z}</option>)}
            </select></div>
          <p className="muted sm-t">Quiet hours and the daily limit follow this clock.</p>
        </section>

        <LoopNow loop={loop} shell={shell} />

        <AgentCard toast={shell.toast} />

        <HelpCard toast={shell.toast} />

        <section className="card"><h3><Icon name="code" size={16} /> Your own agents</h3>
          <p className="sm-t">Claude Code, Codex or any agent can use FlashForward from a terminal in the <code>flashforward-platform</code> folder. It works on the business that’s open here. Only you can approve what goes out.</p>
          <div className="cmd"><code>npm run ff -- help</code><button className="btn sm" onClick={shell.on('copyCmd')}><Icon name="copy" size={13} /> Copy</button></div>
        </section>

        <section className="card" id="activity">
          <div className="sec-h"><h3>Activity</h3><button className="btn sm" onClick={shell.on('pause')}><Icon name={S.paused ? 'play' : 'pause'} size={13} /> {S.paused ? 'Resume' : 'Pause this business'}</button></div>
          {S.activity.length ? S.activity.map((r: any) => (
            <div key={r.id} className="act-r"><span className="mono">{stamp(r.ended_at ?? r.started_at ?? r.run_at)}</span>
              <ToolIcon shell={shell} id={r.tool} size={12} fallback={r.status === 'failed' ? 'alert' : 'clock'} /><span>{runText(r)}</span></div>
          )) : <p className="muted sm-t">Nothing has run yet.</p>}
          <a className="btn sm" href="#/activity"><Icon name="arrow" size={13} /> All activity and problems</a>
        </section>

        <Engine loop={loop} toast={shell.toast} />

        {S.version ? (
          <section className="card"><h3>Versions</h3>
            <div className="li-row"><div className="grow"><b>FlashForward</b><span>The app: the loop, approvals, connectors and this dashboard</span></div><span className="mono sm-t">{S.version}</span></div>
            {mods.map((m: any) => (
              <div key={m.id} className="li-row">{shell.tool(m.id) ? <ToolIcon shell={shell} id={m.id} /> : null}
                <div className="grow"><b>{m.name}</b>{m.loaded ? null : <span className="c-red">Not loaded: {m.why}</span>}</div><span className="mono sm-t">{m.version}</span></div>
            ))}
            <p className="muted sm-t">Each module has its own version and updates on its own. Every post and fix keeps the versions that made it.</p>
          </section>
        ) : null}

        <TelemetryCard toast={shell.toast} />

        <section className="card"><h3>Appearance</h3><button className="btn sm" onClick={shell.on('theme')}><Icon name={dark ? 'sun' : 'moon'} size={14} /> {dark ? 'Light' : 'Dark'} mode</button></section>

        <section className="card danger-zone"><h3>Remove this business</h3>
          <p className="sm-t">Deletes {name} with its facts, approvals, Flash tasks, chats and activity. It can’t be undone.</p>
          <div className="row">{S.removeArm
            ? <><button className="btn sm danger" onClick={shell.on('removeBiz')}>Yes, remove {name}</button><button className="btn sm ghost" onClick={shell.on('removeCancel')}>Cancel</button></>
            : <button className="btn sm ghost danger" onClick={shell.on('removeArm')}>Remove business…</button>}</div>
        </section>
      </div>
    </main>
  );
}
