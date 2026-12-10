'use client';
// Home: what needs the owner, what's been approved so far, each tool's state, competitors and the Marketplace.
// Turn on and Add go through the dashboard's actions (shell.on → lib/dashboard/actions.ts).
import { Icon, Mark } from '../../components/icons.tsx';
import { RivalAv, ToolBadge, ToolIcon } from '../../components/ui.tsx';
import type { Shell } from '../../lib/use-shell.ts';

const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };

function Nudge({ href, title, children }: { href: string; title: React.ReactNode; children: React.ReactNode }) {
  return <a className="card nudge go-first" href={href}><Mark size={22} /><div className="grow"><b>{title}</b><span>{children}</span></div><Icon name="chevron" size={15} /></a>;
}

/** What to do first: create the profile, then find competitors. */
function Start({ shell }: { shell: Shell }) {
  const prof = shell.profTask();
  if (prof && prof.status !== 'done') {
    return <Nudge href={`#/task/${prof.id}`} title={`Start here: create the profile for ${shell.bizName()}`}>
      Flash reads {shell.S.business?.site || 'your website'} if you have one, then asks you about the rest. About 5 minutes. Every tool writes from it.</Nudge>;
  }
  const t = shell.rivalTask();
  return t && t.status !== 'done' ? <Nudge href={`#/task/${t.id}`} title={`Next: ${t.title}`}>{t.sub ?? ''}</Nudge> : null;
}

function Brief({ shell }: { shell: Shell }) {
  const n = shell.needsYou();
  const approve = shell.toApprove();
  const tasks = shell.openTasks();
  const parts = [approve ? `${approve} to approve` : '', tasks.length ? `${tasks.length} to do together, starting with “${tasks[0].title}”` : ''].filter(Boolean);
  return (
    <section className="card flash-brief"><Mark size={32} /><div className="grow"><div className="m-meta">Flash</div>
      <p>{n ? <><b>{n} thing{n > 1 ? 's' : ''} need{n > 1 ? '' : 's'} you:</b> {parts.join(' and ')}.</> : <><b>You’re all caught up.</b> Nothing needs you right now.</>}</p>
      <div className="row">{n ? <a className="btn primary sm" href="#/ready">Review them</a> : null}<a className="btn sm" href="#/flash">Talk to Flash</a></div></div></section>
  );
}

function ToolCard({ shell, t }: { shell: Shell; t: any }) {
  const s = shell.toolState(t);
  const need = t.needs.find((x: any) => !x.optional && !shell.needDone(x));
  const waiting = shell.S.ready.filter((r: any) => r.tool === t.id).length;
  const pausedTasks = !t.on ? shell.S.tasks.filter((x: any) => shell.taskTool(x) === t.id && x.status !== 'done').length : 0;
  const paused = !t.on ? waiting + pausedTasks : 0;
  return (
    <a className={`card tool-card ${s === 'building' ? 'off' : s}`} href={`#/tool/${t.id}`}>
      <div className="tc-h"><ToolIcon shell={shell} id={t.id} size={18} /><ToolBadge shell={shell} t={t} /></div>
      <h3>{t.name}</h3><p>{t.line}</p>
      <div className="tc-o"><b>{t.on ? waiting : 0}</b><span>{paused ? `waiting for you (${paused} paused)` : 'waiting for you'}</span></div>
      <div className="tc-f">
        {!t.on ? <button className="btn sm" onClick={shell.on('toggleTool', t.id)}>Turn on</button>
          : <>{s === 'building' ? <span className="muted">How it will work</span>
            : need ? <span className="foot-step"><Icon name="alert" size={14} /> {need.label} needed</span>
            : <span className="muted">Open</span>}<Icon name="arrow" size={15} /></>}
      </div>
    </a>
  );
}

export function Home({ shell }: { shell: Shell }) {
  const { S, D } = shell;
  const name = shell.bizName();
  const facts = S.biz.reduce((n: number, s: any) => n + s.facts.length, 0);
  // The competitors you kept or added, else Flash's suggestions.
  const mine = S.rivals.filter((r: any) => r.status === 'kept' || r.status === 'added');
  const rivals = mine.length ? mine : S.rivals.filter((r: any) => r.status === 'found');

  return (
    <main className="content">
      <div className="page">
        <div className="hello"><div className="muted">{new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</div><h1>{greeting()}</h1></div>
        <Start shell={shell} />
        <Brief shell={shell} />
        <section className="card month"><div className="month-h">So far for {name}</div>
          <div className="stats">
            <a className="stat" href="#/business"><span className="stat-v">{facts}</span><span className="stat-l">facts in Your business</span><span className="stat-t"><Icon name="book" size={13} /> Your business</span></a>
            {S.tools.map((t: any) => (
              <a key={t.id} className="stat" href={`#/tool/${t.id}`}>
                <span className={`stat-v t-${t.color}`}>{S.approved.filter((r: any) => r.tool === t.id).length}</span>
                <span className="stat-l">{t.makes} approved</span>
                <span className="stat-t"><ToolIcon shell={shell} id={t.id} size={13} />{t.name}</span></a>
            ))}
          </div></section>
        <section><div className="sec-h"><h2>Work</h2><span className="muted sm-t">All of it writes from <a href="#/business">Your business</a>.</span></div>
          <div className="tools">{S.tools.map((t: any) => <ToolCard key={t.id} shell={shell} t={t} />)}</div></section>
        {rivals.length ? (
          <section><div className="sec-h"><h2>Competitors</h2><a className="btn sm" href="#/competitors">See all</a></div>
            <div className="card list">{rivals.slice(0, 3).map((r: any) => (
              <a key={r.id} className="row-link" href="#/competitors"><RivalAv name={r.name} />
                <div className="grow"><div className="rl-t wrap">{r.name}</div>{r.why ? <div className="muted sm-t">{r.why}</div> : null}</div>
                {r.status === 'found' ? <span className="chip c-yellow">Suggested</span> : null}<Icon name="chevron" size={15} className="muted" /></a>
            ))}</div></section>
        ) : null}
        <section id="soon"><div className="sec-h"><h2>From the Marketplace</h2><a className="btn sm" href="#/marketplace">See all {D.SOON.length}</a></div>
          <div className="soon">{D.SOON.slice(0, 4).map((t: any) => (
            <a key={t.id} className="card soon-card" href={`#/tool/${t.id}`}><ToolIcon shell={shell} id={t.id} size={15} />
              <div className="grow"><b>{t.name}</b><span>{t.line}</span></div>
              <span className="chip c-gray">Coming soon</span></a>
          ))}</div></section>
      </div>
    </main>
  );
}
