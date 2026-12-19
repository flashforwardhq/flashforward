'use client';
// The dashboard's shell in React: sidebar, top bar, the phone's tab bar, the business switcher, the open screen and
// the Flash dock; and the welcome page before there's a business. The state and what buttons do are still the old
// dashboard's (lib/dashboard/): buttons and forms call its actions (`shell.on`, `shell.onForm`).
import { Fragment, useState } from 'react';
import { Icon, Mark } from '../components/icons.tsx';
import type { Shell } from '../lib/use-shell.ts';
import { Home } from '../screens/home/Home.tsx';
import { Usage } from '../screens/usage/Usage.tsx';
import { Ready } from '../screens/ready/Ready.tsx';
import { Tool } from '../screens/tool/Tool.tsx';
import { Flash, Dock } from '../screens/flash/Flash.tsx';
import { Settings } from '../screens/settings/Settings.tsx';
import { Activity } from '../screens/activity/Activity.tsx';
import { Connectors } from '../screens/connectors/Connectors.tsx';
import { Marketplace } from '../screens/marketplace/Marketplace.tsx';
import { Business } from '../screens/business/Business.tsx';
import { Competitors } from '../screens/competitors/Competitors.tsx';
import { AgentPage, AgentSetup, needsSetup, useAgent } from '../screens/agent/AgentSetup.tsx';
import { TelemetryNote } from '../components/Telemetry.tsx';
import { StopMenu } from '../components/StopMenu.tsx';
import * as D from '../lib/data.ts';

/** Every screen, by route (`#/<route>/…`). */
const SCREENS: Record<string, (p: { shell: Shell }) => React.ReactNode> = {
  home: Home, ready: Ready, tool: Tool, flash: Flash, usage: Usage, settings: Settings, connectors: Connectors, marketplace: Marketplace, business: Business, competitors: Competitors, agent: AgentPage, activity: Activity,
};

const hm = (d: string) => new Date(d).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const initials = (name: string) => (name.match(/[A-Za-z0-9]+/g) ?? ['?']).slice(0, 2).map((w) => w[0].toUpperCase()).join('');

function Logo() {
  return <a className="brand" href="#/home" aria-label="FlashForward home"><Mark size={26} /><span className="wordmark">Flash<em>Forward</em></span></a>;
}

function BizButton({ shell, className = '' }: { shell: Shell; className?: string }) {
  const { S } = shell;
  return (
    <button className={`ws ${className}`} onClick={shell.on('menu')} aria-haspopup="dialog" aria-expanded={!!S.menu}>
      <span className="av">{initials(shell.bizName())}</span>
      <div className="grow"><b>{shell.bizName()}</b><span>{S.business?.site ?? ''}</span></div>
      <Icon name="chevron" size={14} className="ws-chev" />
    </button>
  );
}

function Nav({ href, icon, label, on, extra }: { href: string; icon: React.ReactNode; label: string; on: boolean; extra?: React.ReactNode }) {
  return <a className={`nav ${on ? 'on' : ''}`} href={href}>{icon}<span>{label}</span>{extra}</a>;
}

function Sidebar({ shell }: { shell: Shell }) {
  const { S, D } = shell;
  const r = S.route;
  const n = shell.needsYou();
  const tab = (id: string) => (r === 'tool' && S.params[0] === id);
  return (
    <aside className="side" aria-label="Main navigation">
      <Logo />
      <BizButton shell={shell} />
      <nav>
        <Nav href="#/home" icon={<Icon name="home" />} label="Home" on={r === 'home'} />
        <Nav href="#/ready" icon={<Icon name="inbox" />} label="Ready for you" on={r === 'ready'} extra={n ? <span className="count">{n}</span> : null} />
        <div className="nav-h">Chief of staff</div>
        <Nav href={`#/flash/${S.chatId}`} icon={<Mark size={16} />} label="Flash" on={r === 'flash'} />
        <div className="nav-h">Hub</div>
        <Nav href="#/business" icon={<Icon name="book" />} label="Your business" on={r === 'business'} />
        <Nav href="#/competitors" icon={<Icon name="eye" />} label="Competitors" on={r === 'competitors'} />
        <Nav href="#/connectors" icon={<Icon name="link" />} label="Connectors" on={r === 'connectors'} />
        <div className="nav-h">Work</div>
        {S.tools.map((t: any) => {
          const s = shell.toolState(t);
          const tabs: [string, string][] | undefined = (D.TABS as any)[t.id];
          const cur = tabs?.some(([k]) => k === S.params[1]) ? S.params[1] : 'overview';
          return (
            <Fragment key={t.id}>
              <a className={`nav ${tab(t.id) ? 'on' : ''}`} href={`#/tool/${t.id}`}>
                <span className={`dot d-${t.color}`} /><span>{t.name}</span>
                {s === 'step' ? <span className="tag">1 step</span> : s === 'off' ? <span className="tag">Off</span> : s === 'building' ? <span className="tag">Soon</span> : null}
              </a>
              {tab(t.id) && tabs ? <div className="nav-subs">{tabs.map(([k, label]) => <a key={k} className={`nav-sub ${k === cur ? 'on' : ''}`} href={`#/tool/${t.id}/${k}`}>{label}</a>)}</div> : null}
            </Fragment>
          );
        })}
        <Nav href="#/marketplace" icon={<Icon name="layers" />} label="Marketplace" on={r === 'marketplace' || (r === 'tool' && shell.isSoon(S.params[0]))} />
      </nav>
      <div className="side-b">
        <Nav href="#/usage" icon={<Icon name="chart" />} label="Usage" on={r === 'usage'} />
        <Nav href="#/settings" icon={<Icon name="sliders" />} label="Settings" on={r === 'settings'} />
      </div>
    </aside>
  );
}

function Topbar({ shell }: { shell: Shell }) {
  const { S } = shell;
  const limit = S.agentLimit;
  const cap = !limit ? S.dailyCap : null;
  const busy = !S.paused && (S.activity.some((x: any) => x.status === 'running') || Object.values(S.runs).some((x: any) => x.status === 'running'));
  const dark = shell.isDark();
  return (
    <header className="top">
      <span className="m-only"><Logo /></span>
      <span className="m-only"><BizButton shell={shell} className="ws-top" /></span>
      {/* The agent's usage limit (app 1.16.2) outranks the rest: nothing that thinks can run until it resets. */}
      <a className={`status ${S.paused ? 'paused' : limit || cap ? 'limit' : busy ? '' : 'idle'}`} href="#/activity"
        title={limit ? `${limit.agent}: ${limit.said}` : cap ? `Today’s ${cap.limit} agent runs are used. Click to raise the limit.` : 'See everything FlashForward did, and what went wrong'}>
        <i /><b>{S.paused ? 'Paused' : limit ? 'Usage limit' : cap ? 'Daily limit used' : busy ? 'Working' : 'On'}</b>
        <span id="now-text">{S.paused ? shell.nowText() : limit ? `${limit.agent} resets at ${hm(limit.until)}, then Flash carries on`
          : cap ? `${cap.used} of ${cap.limit} runs · ${cap.waiting} job${cap.waiting === 1 ? '' : 's'} wait${cap.waiting === 1 ? 's' : ''} for tomorrow` : shell.nowText()}</span>
      </a>
      <button className="icon-btn theme-btn" onClick={shell.on('theme')} aria-label={`Switch to ${dark ? 'light' : 'dark'} mode`} title={`${dark ? 'Light' : 'Dark'} mode`}><Icon name={dark ? 'sun' : 'moon'} size={15} /></button>
    </header>
  );
}

function Tabbar({ shell }: { shell: Shell }) {
  const { S } = shell;
  const r = S.route;
  const n = shell.needsYou();
  const tab = (href: string, icon: React.ReactNode, label: string, on: boolean, extra?: React.ReactNode) =>
    <a className={on ? 'on' : ''} href={href}>{icon}<span>{label}</span>{extra}</a>;
  return (
    <nav className="tabbar" aria-label="Main navigation">
      {tab('#/home', <Icon name="home" size={19} />, 'Home', r === 'home' || r === 'tool')}
      {tab('#/flash', <Mark size={19} />, 'Flash', r === 'flash')}
      {tab('#/ready', <Icon name="inbox" size={19} />, 'Ready', r === 'ready', n ? <i>{n}</i> : null)}
      {tab('#/business', <Icon name="book" size={19} />, 'Business', r === 'business' || r === 'competitors')}
      {tab('#/usage', <Icon name="chart" size={19} />, 'Usage', r === 'usage')}
      {tab('#/settings', <Icon name="sliders" size={19} />, 'Settings', r === 'settings')}
    </nav>
  );
}

/** Add a business (app 1.16.2): its name, which modules Flash works on (all on unless unticked) and how much work it
 *  does a day (Settings → How much work), so a new business starts the way the owner wants, not on the defaults. */
function AddForm({ shell, first = false }: { shell: Shell; first?: boolean }) {
  const { S } = shell;
  const mods = D.TOOLS.filter((t) => t.built);
  const [on, setOn] = useState<Record<string, boolean>>(() => Object.fromEntries(mods.map((t) => [t.id, true])));
  const [level, setLevel] = useState('normal');
  const lvl = D.LEVELS.find((l) => l.id === level)!;
  return (
    <form className="add-biz" onSubmit={shell.onForm('addBiz')}>
      <label htmlFor="ab-name">Business name</label>
      <input className="in" id="ab-name" name="name" placeholder="Your business" autoComplete="off" maxLength={80} required disabled={S.addBusy} autoFocus={!first} />
      <label>What should Flash work on?</label>
      <div className="ab-mods">
        {mods.map((t) => (
          <label key={t.id} className={`ab-mod${on[t.id] ? ' on' : ''}`}>
            <input type="checkbox" name="mod" value={t.id} checked={!!on[t.id]} onChange={() => setOn((o) => ({ ...o, [t.id]: !o[t.id] }))} disabled={S.addBusy} />
            <span className={`mi c-${t.color}`}><Icon name={t.icon} size={14} /></span>
            <span className="grow"><b>{t.name}</b><span className="muted sm-t">{t.line}</span></span>
          </label>
        ))}
      </div>
      {mods.every((t) => !on[t.id]) ? <p className="add-err">Pick at least one. You can switch modules on or off later in Settings.</p> : null}
      <label>How much work should Flash do a day?</label>
      <div className="seg" role="radiogroup">
        {D.LEVELS.map((l) => <button key={l.id} type="button" className={l.id === level ? 'on' : ''} role="radio" aria-checked={l.id === level} onClick={() => setLevel(l.id)} disabled={S.addBusy}>{l.name}</button>)}
      </div>
      <input type="hidden" name="level" value={level} />
      <p className="muted sm-t">{lvl.desc}</p>
      {level === 'custom' ? (
        <div className="row"><label htmlFor="ab-limit">Agent runs a day</label>
          <input className="in" id="ab-limit" name="limit" type="number" min={0} max={200} defaultValue={10} style={{ maxWidth: '7em' }} disabled={S.addBusy} /></div>
      ) : null}
      {S.addErr ? <p className="add-err">{S.addErr}</p> : null}
      <div className="row">
        {first ? null : <button className="btn sm ghost" type="button" onClick={shell.on('addCancel')}>Cancel</button>}<span className="grow" />
        <button className={`btn ${first ? '' : 'sm'} primary`} type="submit" disabled={S.addBusy || mods.every((t) => !on[t.id])}>{S.addBusy ? 'Adding…' : <><Icon name="plus" size={14} /> Add business</>}</button>
      </div>
      <p className="muted sm-t">Next, Flash asks for your website, reads it and builds Your business with you. All of this can be changed later in Settings.</p>
    </form>
  );
}

function BizMenu({ shell }: { shell: Shell }) {
  const { S } = shell;
  if (!S.menu) return null;
  return (
    <>
      <div className="pop-bg" onClick={shell.on('menu')} />
      <div className="biz-pop" role="dialog" aria-label="Businesses">
        <div className="bm-h">Businesses</div>
        <div className="bm-list">
          {S.businesses.map((b: any) => (
            <button key={b.id} className={`bm-row ${b.id === S.business?.id ? 'on' : ''}`} onClick={shell.on('switchBiz', b.id)}>
              <span className="av">{initials(b.name)}</span><div className="grow"><b>{b.name}</b><span>{b.site}</span></div>
              {b.waiting ? <span className="count soft">{b.waiting}</span> : null}{b.id === S.business?.id ? <Icon name="check" size={15} className="bm-check" /> : null}
            </button>
          ))}
        </div>
        <button className="bm-add" onClick={shell.on('addBiz')}><Icon name="plus" size={15} /> Add a business</button>
      </div>
    </>
  );
}

/** The whole page for an open business: the shell, the open screen, the Flash dock and the switcher. */
export function Shell({ shell }: { shell: Shell }) {
  const { S } = shell;
  // A link to a tool that doesn't exist opens Home, as any unknown link does (lib/dashboard/routing.ts → parse).
  const route = S.route === 'tool' && !shell.tool(S.params[0]) ? 'home' : S.route;
  const Screen = SCREENS[route];
  return (
    <>
      <div className={`shell ${S.route === 'flash' ? 'on-flash' : ''}`}>
        <Sidebar shell={shell} />
        <div className="main"><Topbar shell={shell} />{Screen ? <Screen key={S.business.id} shell={shell} /> : null}</div>
        <Tabbar shell={shell} />
      </div>
      <Dock shell={shell} />
      <BizMenu shell={shell} />
      <StopMenu shell={shell} />
    </>
  );
}

/** Before there's a business: choose the agent and connect Chrome (or put it off), then add the first business.
 *  Adding another business (the switcher's Add a business) comes here too, with a way back to the open one. */
export function Welcome({ shell }: { shell: Shell }) {
  const dark = shell.isDark();
  const back = shell.S.business ? <button className="btn sm ghost" onClick={shell.on('addCancel')}><Icon name="arrow" size={13} className="ic-flip" /> Back to {shell.S.business.name}</button> : null;
  const agent = useAgent();
  const [editing, setEditing] = useState(false);
  const theme = <button className="icon-btn theme-btn" onClick={shell.on('theme')} aria-label={`Switch to ${dark ? 'light' : 'dark'} mode`} title={`${dark ? 'Light' : 'Dark'} mode`}><Icon name={dark ? 'sun' : 'moon'} size={15} /></button>;
  if (!agent.state) return <div className="welcome"><Mark size={44} /><p className="muted">{agent.error ? `Couldn’t load: ${agent.error}` : 'Loading…'}</p></div>;
  if (needsSetup(agent.state) || editing) {
    return <div className="welcome welcome-agent"><Mark size={44} /><AgentSetup agent={agent} shell={shell} editing={editing} onDone={() => setEditing(false)} /><div className="welcome-t">{back}{theme}</div>{editing ? null : <TelemetryNote />}</div>;
  }
  return (
    <div className="welcome"><Mark size={44} /><h1>Welcome to Flash<em>Forward</em></h1>
      <p>Add your business. Flash learns it from your website, then writes posts and page fixes for you to approve.</p>
      <div className="card"><AddForm shell={shell} first /></div>
      <div className="welcome-t">{back}<button className="btn sm ghost" onClick={() => setEditing(true)}>Change or reconnect agent</button>{theme}</div>
      {shell.S.business ? null : <TelemetryNote />}
    </div>
  );
}

/** The server didn't answer at start. */
export function Down({ why }: { why: string }) {
  return <div className="page"><h1>FlashForward isn’t answering</h1><p>{why}</p><p>Start it with <code>npm start</code> in the flashforward-platform folder, then reload.</p></div>;
}
