'use client';
// A tool's page (#/tool/<id>/<tab>): its header (state, on/off), its tabs, and the tab itself. A module draws its tabs
// itself: as a React component (`ui`) or as HTML (`view`), both registered in modules/<id>/page.ts
// (lib/modules/index.ts). A tool from the Marketplace that isn't built yet gets its "How it will work" page.
import { Icon } from '../../components/icons.tsx';
import { Html, ToolBadge, ToolIcon } from '../../components/ui.tsx';
import type { Shell } from '../../lib/use-shell.ts';

const BUILDING: Record<string, string> = {
  seo: 'SEO & AEO is being built. It comes after Social posts.',
};

const Steps = ({ steps }: { steps: string[] }) => <ol className="steps">{steps.map((x, i) => <li key={i}><span className="n">{i + 1}</span><span>{x}</span></li>)}</ol>;

/** What a tool needs, each with Connect when it's missing. */
function Needs({ shell, t }: { shell: Shell; t: any }) {
  return <>{t.needs.map((n: any) => {
    const done = shell.needDone(n);
    return (
      <div key={n.id ?? n.conn} className="li-row">{done ? <span className="ok"><Icon name="check" size={14} /></span> : <span className="todo" />}
        <div className="grow"><b>{n.label}{n.optional ? <> <span className="muted">· optional</span></> : null}</b><span>{done ? 'Connected' : n.detail}</span></div>
        {done ? null : <button className={`btn sm ${n.optional ? '' : 'primary'}`} onClick={shell.on('connect', n.conn)}>Connect</button>}</div>
    );
  })}</>;
}

/** A Marketplace tool that isn't here yet: how it will work, what it needs, and its Coming soon status. */
function Soon({ shell, t }: { shell: Shell; t: any }) {
  return (
    <main className="content"><div className="page">
      <a className="back" href="#/marketplace"><Icon name="chevron" size={14} className="flip" /> Marketplace</a>
      <div className="tool-h"><ToolIcon shell={shell} id={t.id} size={22} /><div className="grow"><h1>{t.name}</h1><p>{t.line}</p></div><span className="chip c-gray">Coming soon</span></div>
      <section className="card"><h3>How it will work</h3><Steps steps={t.steps} /></section>
      <section className="card"><h3>What it needs</h3><div className="mk-meta"><span><Icon name="link" size={13} /> {t.needs.join(', ')}</span><span><Icon name="bolt" size={13} /> {t.cost}</span><span><Icon name="user" size={13} /> By {t.by}</span></div></section>
      <section className="card soon-cta"><div className="grow"><b>Flash already knows your business.</b><span>When this module launches, it will use your profile automatically. No new setup.</span></div>
        <a className="btn" href="#/marketplace">Back to Marketplace</a></section>
    </div></main>
  );
}

/** The tab: the module's own page, or (for a tool without one) its overview, what it needs and what it made so far. */
function Tab({ shell, t, tab }: { shell: Shell; t: any; tab: string }) {
  const { S, D } = shell;
  const page = shell.modPage(t, tab);
  if (tab === 'setup' && !page) {
    return <>
      <section className="card"><h3>What it needs</h3><Needs shell={shell} t={t} /></section>
      <section className="card"><h3>How often</h3><p className="sm-t">Set by <a href="#/settings">How much work</a> in Settings: {D.LEVELS.find((l: any) => l.id === S.level)?.desc}</p></section>
    </>;
  }
  if (!t.on && tab !== 'setup') return <section className="card empty"><Icon name="pause" size={18} /><div><b>{t.name} is off.</b> Turn it on and it picks up where it left off.</div></section>;
  if (page) { const Ui = page.ui as any; return Ui ? <Ui c={page.ctx} /> : <Html html={page.html!} />; }

  const mine = [...S.ready, ...S.approved].filter((r: any) => r.tool === t.id);
  if (tab === 'overview') {
    return <>
      <div className="two">
        <section className="card"><h3>How it works</h3><Steps steps={t.steps} /></section>
        <section className="card outcome"><div className={`out-v t-${t.color}`}>{S.approved.filter((r: any) => r.tool === t.id).length}</div><div className="out-l">{t.makes} approved so far</div>
          <div className="muted sm-t">{S.ready.filter((r: any) => r.tool === t.id).length} waiting in <a href="#/ready">Ready for you</a></div></section>
      </div>
      <section className="card"><h3>What it needs</h3><Needs shell={shell} t={t} /></section>
    </>;
  }
  if (mine.length && ['published', 'fixes', 'calendar'].includes(tab)) {
    return <section className="card"><h3>So far</h3>{mine.map((r: any) => (
      <div key={r.id} className="li-row"><div className="grow"><b>{r.title}</b><span>{r.label ?? r.kind} · {r.status === 'ready' ? 'waiting for you' : r.status}</span></div>
        {r.status === 'ready' ? <a className="btn sm primary" href={`#/ready/${r.id}`}>Review</a> : null}</div>
    ))}</section>;
  }
  return <section className="card empty"><Icon name="clock" size={18} /><div><b>Nothing here yet.</b> {D.TAB_EMPTY[tab] ?? ''}</div></section>;
}

export function Tool({ shell }: { shell: Shell }) {
  const { S, D } = shell;
  const id = S.params[0];
  const t = shell.tool(id);
  if (shell.isSoon(id)) return <Soon shell={shell} t={t} />;
  const tabs: [string, string][] = D.TABS[id];
  const tab = id === 'social' && S.params[1] === 'research' ? 'ideas' : tabs.some(([k]) => k === S.params[1]) ? S.params[1] : 'overview';
  return (
    <main className="content"><div className="page">
      <a className="back" href="#/home"><Icon name="chevron" size={14} className="flip" /> Home</a>
      <div className="tool-h"><ToolIcon shell={shell} id={id} size={22} /><div className="grow"><h1>{t.name}</h1><p>{t.line}</p></div>
        <div className="tool-ctl"><ToolBadge shell={shell} t={t} />
          <button className={`switch ${t.on ? 'on' : ''}`} onClick={shell.on('toggleTool', id)} role="switch" aria-checked={t.on} aria-label={`Turn ${t.name} ${t.on ? 'off' : 'on'}`}><i /></button></div></div>
      {t.built ? null : <div className="card nudge"><Icon name="clock" size={16} /><div className="grow"><span>{BUILDING[id] ?? ''}</span></div></div>}
      {D.TOGGLE_TABS.includes(id)
        ? <nav className="seg tool-toggle" role="tablist">{tabs.map(([k, label]) => <a key={k} className={k === tab ? 'on' : ''} role="tab" aria-selected={k === tab} href={`#/tool/${id}/${k}`}>{label}</a>)}</nav>
        : <nav className="subtabs" role="tablist">{tabs.map(([k, label]) => <a key={k} className={`subtab ${k === tab ? 'on' : ''}`} role="tab" aria-selected={k === tab} href={`#/tool/${id}/${k}`}>{label}</a>)}</nav>}
      <Tab shell={shell} t={t} tab={tab} />
    </div></main>
  );
}
