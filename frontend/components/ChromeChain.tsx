'use client';
// The Chrome chain (app 1.10.0, onboarding phase 3, owner's call 2026-12-10): what Flash needs to work in Chrome, one
// link at a time (src/chrome-doctor.ts → chromeChain). The first broken link is open, with what to do and, where
// FlashForward can, a button that does it (open Chrome, open Claude in Chrome's page). The links after it wait: fixing
// it may change them. Shown on the first screen, in Settings → Agent and Chrome; SEO's setup card shows the same.
// Also the Edge check (EdgeGate): FlashForward works only in Google Chrome (Mac only, for now).
import { useEffect, useState } from 'react';
import * as api from '../lib/api.ts';
import { Icon } from './icons.tsx';

export { isEdge } from '../lib/browser.ts';

function Copy({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return <span className="chain-cmd"><code>{text}</code><button className="btn sm ghost" type="button" onClick={() => { void navigator.clipboard?.writeText(text).then(() => setDone(true)).catch(() => {}); }}><Icon name="copy" size={12} /> {done ? 'Copied' : 'Copy'}</button></span>;
}

/** The links. `onCheck`: the live check (Check Chrome); `onReload`: look again (free); `busy`: a check is running. */
export function ChromeChain({ chain, onCheck, onReload, busy }: { chain: api.ChainLink[]; onCheck: (e?: any) => void; onReload: () => Promise<void>; busy?: boolean }) {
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
                    {l.action === 'download_chrome' ? <a className="btn sm primary" href="https://www.google.com/chrome/" target="_blank" rel="noopener noreferrer">Download Chrome</a> : null}
                    {l.action === 'open_chrome' ? <button className="btn sm primary" type="button" disabled={!!doing || busy} onClick={() => void act('open_chrome')}>{doing === 'open_chrome' ? 'Opening…' : 'Open Chrome'}</button> : null}
                    {l.action === 'open_extension' ? <button className="btn sm primary" type="button" disabled={!!doing || busy} onClick={() => void act('open_extension')}>{doing === 'open_extension' ? 'Opening…' : 'Open Claude in Chrome’s page in Chrome'}</button> : null}
                    {l.action === 'copy_link_command' ? <Copy text="claude --chrome" /> : null}
                    {l.action === 'update_claude' ? <Copy text="claude update" /> : null}
                    {l.action === 'check'
                      ? <button className="btn sm primary" type="button" disabled={!!doing || busy} onClick={onCheck}>{busy ? 'Checking Chrome…' : 'Check Chrome'}</button>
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

/** Opened in Microsoft Edge: FlashForward works only in Google Chrome (owner's call, 2026-12-10). Before anything else. */
export function EdgeGate() {
  const [chrome, setChrome] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const load = async () => { try { setChrome(!!(await api.agents()).chrome); } catch { setChrome(null); } };
  useEffect(() => { void load(); }, []);
  const open = async () => {
    setBusy(true); setErr('');
    try { await api.chromeAction('open_in_chrome'); } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="welcome edge-gate">
      <section className="card">
        <h1>FlashForward works in Google Chrome</h1>
        {chrome === false ? <>
          <p>You’re in Microsoft Edge, and Google Chrome isn’t on this Mac. Flash does its work in Chrome (Search Console, Keyword Planner, your posts), so FlashForward needs it, even if you keep using Edge for everything else.</p>
          <ol className="cn-steps"><li>Download Google Chrome and open it once.</li><li>Come back here and press <b>Check again</b>.</li></ol>
          <div className="row"><a className="btn primary" href="https://www.google.com/chrome/" target="_blank" rel="noopener noreferrer">Download Chrome</a>
            <button className="btn" type="button" onClick={() => void load()}>Check again</button></div>
        </> : <>
          <p>You’re in Microsoft Edge. FlashForward works in Google Chrome{chrome ? ', which is on this Mac' : ''}: open it there and carry on. Everything you did is kept.</p>
          <div className="row"><button className="btn primary" type="button" disabled={busy} onClick={() => void open()}>{busy ? 'Opening…' : 'Open FlashForward in Chrome'}</button></div>
          <p className="muted sm-t">Or copy this into Chrome’s address bar: <code>{typeof location === 'undefined' ? '' : location.origin}</code></p>
        </>}
        {err ? <p className="add-err" role="alert">{err}</p> : null}
      </section>
    </div>
  );
}
