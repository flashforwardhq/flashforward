'use client';
// The Chrome chain (app 1.10.0, onboarding phase 3, owner's call 2026-12-10): what Flash needs to work in Chrome, one
// link at a time (src/chrome-doctor.ts → chromeChain). The first broken link is open, with what to do and, where
// FlashForward can, a button that does it (open Chrome, open Claude in Chrome's page). The links after it wait: fixing
// it may change them. Shown on the first screen, in Settings → Agent and Chrome; SEO's setup card shows the same.
// Also the browser choice (BrowserChoice, app 1.16.0): Chrome or Edge, one for everything (Mac only, for now).
import { useEffect, useState } from 'react';
import * as api from '../lib/api.ts';
import { Icon } from './icons.tsx';

export { isEdge } from '../lib/browser.ts';

function Copy({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return <span className="chain-cmd"><code>{text}</code><button className="btn sm ghost" type="button" onClick={() => { void navigator.clipboard?.writeText(text).then(() => setDone(true)).catch(() => {}); }}><Icon name="copy" size={12} /> {done ? 'Copied' : 'Copy'}</button></span>;
}

/** The links. `onCheck`: the live check (Check Chrome); `onReload`: look again (free); `busy`: a check is running. */
export function ChromeChain({ chain, onCheck, onReload, busy, b }: { chain: api.ChainLink[]; onCheck: (e?: any) => void; onReload: () => Promise<void>; busy?: boolean; b?: api.BrowserInfo }) {
  const name = b?.short ?? 'Chrome';
  const [doing, setDoing] = useState('');
  const [err, setErr] = useState('');
  const first = chain.findIndex((l) => !l.ok);
  const act = async (a: string) => {
    setDoing(a); setErr('');
    try { await api.chromeAction(a as any); await new Promise((r) => setTimeout(r, 1500)); await onReload(); } catch (e: any) { setErr(e.message); } finally { setDoing(''); }
  };
  const again = async () => { setDoing('reload'); try { await onReload(); } finally { setDoing(''); } };
  return (
    <div className="cchain">
      <ol className="chain-links">
        {chain.map((l, i) => (
          <li key={l.id} className={l.ok ? 'chain-ok' : l.ok === false ? 'chain-broken' : 'chain-wait'}>
            <span className="chain-mark" aria-hidden="true">{l.ok ? <Icon name="check" size={12} /> : l.ok === false ? '!' : i + 1}</span>
            <div>
              <b>{l.label}</b>{l.ok && l.say !== 'Yes.' && l.say !== 'Installed.' && l.say !== 'Checked.' ? <span className="muted"> · {l.say}</span> : null}
              {l.ok && l.fix ? <div className="muted sm-t">{l.fix}</div> : null}
              {i === first ? (
                <div className="chain-fix">
                  <p className="sm-t">{l.say} {l.fix}</p>
                  <div className="row">
                    {l.action === 'download_chrome' ? <a className="btn sm primary" href={b?.download ?? 'https://www.google.com/chrome/'} target="_blank" rel="noopener noreferrer">Download {name}</a> : null}
                    {l.action === 'open_chrome' ? <button className="btn sm primary" type="button" disabled={!!doing || busy} onClick={() => void act('open_chrome')}>{doing === 'open_chrome' ? 'Opening…' : `Open ${name}`}</button> : null}
                    {l.action === 'open_extension' ? <button className="btn sm primary" type="button" disabled={!!doing || busy} onClick={() => void act('open_extension')}>{doing === 'open_extension' ? 'Opening…' : `Open Claude in Chrome’s page in ${name}`}</button> : null}
                    {l.action === 'open_other_extensions' ? <button className="btn sm primary" type="button" disabled={!!doing || busy} onClick={() => void act('open_other_extensions')}>{doing === 'open_other_extensions' ? 'Opening…' : `Open ${name === 'Edge' ? 'Chrome' : 'Edge'}’s extensions`}</button> : null}
                    {l.action === 'copy_link_command' ? <Copy text="claude --chrome" /> : null}
                    {l.action === 'update_claude' ? <Copy text="claude update" /> : null}
                    {l.action === 'check'
                      ? <button className="btn sm primary" type="button" disabled={!!doing || busy} onClick={onCheck}>{busy ? `Checking ${name}…` : `Check ${name}`}</button>
                      : <button className="btn sm" type="button" disabled={!!doing || busy} onClick={() => void again()}>{doing === 'reload' ? 'Checking…' : 'Check again'}</button>}
                  </div>
                </div>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
      {err ? <p className="add-err" role="alert">{err}</p> : null}
    </div>
  );
}

/**
 * The Chrome tasks' card (app 1.12.0, onboarding phase 4): the chain as it is on this Mac now, in the task's chat.
 * Check Chrome is the task's own check (a job, `taskCheck`), so the task closes only when Chrome really works. When
 * nothing on this Mac looks wrong (Chrome stopped working for a reason only the check can see), the button is under it.
 */
export function ChromeTaskCard({ chain, busy, done, onCheck, onReload }: { chain: api.ChainLink[] | null; busy: boolean; done: '' | 'works' | 'closed'; onCheck: (e?: any) => void; onReload: () => Promise<void> }) {
  if (done === 'works') return <div className="fc"><div className="fc-done"><Icon name="check" size={14} /> Chrome works for Flash</div></div>;
  if (done) return <div className="fc"><span className="muted sm-t">This task is closed. Settings → Agent and Chrome has Check Chrome any time.</span></div>;
  if (!chain) return <div className="fc"><span className="muted sm-t">Looking at Chrome on this Mac…</span></div>;
  // The live link is the check itself: here it's always to do (the task exists because Chrome didn't work for a job).
  const links = chain.map((l) => (l.id === 'live' && l.ok ? { ...l, ok: false, say: 'Not checked since it stopped working.', fix: 'Press Check Chrome.', action: 'check' as const } : l));
  return <div className="fc"><ChromeChain chain={links} busy={busy} onCheck={onCheck} onReload={onReload} /></div>;
}

/**
 * Chrome or Edge (app 1.16.0, owner's call 2026-12-12): one browser for everything Flash does. Both are Chromium, with
 * the same Claude in Chrome. Picking one moves everything to it; a browser not on this Mac says how to get it.
 */
export function BrowserChoice({ b, onChange, disabled }: { b: api.BrowserInfo; onChange: (s: api.AgentState) => void; disabled?: boolean }) {
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const pick = async (id: 'chrome' | 'edge') => {
    setBusy(id); setErr('');
    try { onChange(await api.chooseBrowser(id)); } catch (e: any) { setErr(e.message); } finally { setBusy(''); }
  };
  const opts = [{ id: 'chrome' as const, name: 'Google Chrome', get: 'https://www.google.com/chrome/' }, { id: 'edge' as const, name: 'Microsoft Edge', get: 'https://www.microsoft.com/edge' }];
  return (
    <div className="browser-choice">
      <p className="sm-t"><b>Your browser.</b> Flash does all its browser work in one: Search Console, Keyword Planner, Instagram, directory listings. Pick the one you use and are signed in to.</p>
      <div className="row" role="radiogroup" aria-label="Your browser">
        {opts.map((o) => {
          const here = b.installed.includes(o.id), on = b.id === o.id;
          return <button key={o.id} type="button" role="radio" aria-checked={on} className={`btn sm ${on ? 'primary' : ''}`} disabled={disabled || !!busy || (on && !!b.chosen)} onClick={() => void pick(o.id)}>
            {busy === o.id ? 'Switching…' : o.name}{here ? '' : ' (not on this Mac)'}{on && !b.chosen ? ' · picked for you' : ''}
          </button>;
        })}
      </div>
      {!b.installed.includes(b.id) ? <p className="sm-t">{b.name} isn’t on this Mac. <a href={b.download} target="_blank" rel="noopener noreferrer">Get {b.name}</a>, open it once, then check again.</p> : null}
      {err ? <p className="add-err" role="alert">{err}</p> : null}
    </div>
  );
}
