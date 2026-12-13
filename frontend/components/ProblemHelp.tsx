'use client';
// The safety net (app 1.9.0, owner's call 2026-12-10): wherever an error can leave the owner stuck, they can ask Flash
// about it (Flash gets the error and a fresh look at this Mac, src/doctor.ts), check this Mac themselves (before there's
// a business, or when the agent is what's broken), or copy a report for support (keys and emails removed). Module
// pages get the same as HTML from `h.problem`.
import { useState } from 'react';
import * as api from '../lib/api.ts';
import { Icon } from './icons.tsx';
import type { Shell } from '../lib/use-shell.ts';

const MARK = { ok: '✓', warn: '!', fail: '✗', info: '·' } as const;
const esc = (s: string) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`); // toasts are HTML

/** Every check of this Mac, as a list: what's wrong first, each with what to do. */
export function DoctorList({ checks, all = false }: { checks: api.DoctorCheck[]; all?: boolean }) {
  const order = { fail: 0, warn: 1, info: 2, ok: 3 } as const;
  const shown = [...checks].filter((c) => all || c.status === 'fail' || c.status === 'warn').sort((a, b) => order[a.status] - order[b.status]);
  if (!shown.length) return <p className="sm-t" role="status"><Icon name="check" size={13} /> Every check passed on this Mac, so the cause isn’t one FlashForward can see. Copy a report for support and send it to whoever helps you.</p>;
  return (
    <ul className="doctor-list">
      {shown.map((c) => (
        <li key={c.id} className={`doc-${c.status}`}>
          <span className="doc-mark" aria-hidden="true">{MARK[c.status]}</span>
          <div><b>{c.label}</b>: {c.note}{c.fix && c.status !== 'ok' ? <div className="muted sm-t">{c.fix}</div> : null}</div>
        </li>
      ))}
    </ul>
  );
}

export async function copySupportReport(toast?: (msg: string, icon?: string) => void) {
  try {
    const { text } = await api.supportReport();
    await navigator.clipboard.writeText(text);
    toast?.('Copied the support report. It has no keys, passwords or emails: paste it to whoever helps you with FlashForward.', 'check');
    return text;
  } catch (e: any) {
    toast?.(`Couldn’t copy it (${esc(e.message)}). Settings → Help shows the report to copy by hand.`, 'alert');
    return '';
  }
}

/** Under an error. `shell` and an open business give "Ask Flash about this"; otherwise "Check this Mac" shows the checks here. */
export function ProblemHelp({ message, place, shell }: { message: string; place: string; shell?: Shell }) {
  const [checks, setChecks] = useState<api.DoctorCheck[] | null>(null);
  const [busy, setBusy] = useState('');
  const [copied, setCopied] = useState(false);
  if (!message) return null;
  const canAsk = !!shell && !!api.businessId();
  const check = async () => {
    setBusy('check');
    try { setChecks((await api.doctor()).checks); } catch { setChecks([]); } finally { setBusy(''); }
  };
  const copy = async () => { setBusy('copy'); const t = await copySupportReport(shell?.toast); setBusy(''); if (t) setCopied(true); };
  return (
    <div className="problem-help">
      <div className="row">
        {canAsk
          ? <button className="btn sm" type="button" onClick={shell!.on('askError', JSON.stringify({ place, message: message.slice(0, 1200) }))}><Icon name="sparkle" size={12} /> Ask Flash about this</button>
          : <button className="btn sm" type="button" disabled={!!busy} onClick={() => void check()}>{busy === 'check' ? 'Checking…' : 'Check this Mac'}</button>}
        <button className="btn sm ghost" type="button" disabled={!!busy} onClick={() => void copy()}>{busy === 'copy' ? 'Copying…' : copied ? 'Copied' : 'Copy a report for support'}</button>
      </div>
      {checks ? <DoctorList checks={checks} /> : null}
    </div>
  );
}

/** Settings → Help: every check at once, and the support report to copy (shown too, for copying by hand). */
export function HelpCard({ toast }: { toast?: (msg: string, icon?: string) => void }) {
  const [checks, setChecks] = useState<api.DoctorCheck[] | null>(null);
  const [report, setReport] = useState('');
  const [busy, setBusy] = useState('');
  const check = async () => {
    setBusy('check');
    try { setChecks((await api.doctor()).checks); } catch (e: any) { toast?.(`Couldn’t check: ${esc(e.message)}`, 'alert'); } finally { setBusy(''); }
  };
  const copy = async () => {
    setBusy('copy');
    const t = await copySupportReport(toast);
    try { setReport(t || (await api.supportReport()).text); } catch { /* the toast said so */ }
    setBusy('');
  };
  return (
    <section className="card" id="help">
      <h3><Icon name="alert" size={16} /> Help</h3>
      <p className="sm-t">Something not working? <b>Check everything</b> looks at this Mac (Node, the database, your agent CLI, Chrome and Claude in Chrome, the Downloads folder) and what failed lately, and says what to do. Stuck anyway? <b>Copy a report for support</b> and send it to whoever helps you with FlashForward: keys, passwords and emails are removed, and nothing is sent by itself. In Terminal: <code>npm run ff -- doctor</code>.</p>
      <div className="row">
        <button className="btn sm primary" type="button" disabled={!!busy} onClick={() => void check()}>{busy === 'check' ? 'Checking…' : 'Check everything'}</button>
        <button className="btn sm" type="button" disabled={!!busy} onClick={() => void copy()}>{busy === 'copy' ? 'Copying…' : 'Copy a report for support'}</button>
      </div>
      {checks ? <DoctorList checks={checks} all /> : null}
      {report ? <textarea className="in support-report" readOnly value={report} rows={10} aria-label="Support report" onFocus={(e) => e.currentTarget.select()} /> : null}
    </section>
  );
}
