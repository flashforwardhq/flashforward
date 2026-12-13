'use client';
// Small pieces every React screen shares. Same markup and classes as the old screens (styles/app.css applies).
import { inBrowser } from '../lib/browser.ts';
import { FILES } from '../lib/logos.ts';
import { KINDS } from '../lib/data.ts';
import { Icon, Mark } from './icons.tsx';
import type { Shell } from '../lib/use-shell.ts';

/** A tool's small coloured icon (a clock when the tool is unknown). */
export function ToolIcon({ shell, id, size = 14, fallback = 'clock' }: { shell: Shell; id: string; size?: number; fallback?: string }) {
  const t = shell.tool(id);
  return t ? <span className={`mi c-${t.color}`}><Icon name={t.icon} size={size} /></span> : <span className="mi c-gray"><Icon name={fallback} size={size} /></span>;
}

/** A Flash task's kind (answer, do, fix…) as its coloured icon. */
export function KindIcon({ kind, size = 15 }: { kind: string; size?: number }) {
  const k = KINDS[kind] ?? KINDS.do;
  return <span className={`mi c-${k.color}`}><Icon name={k.icon} size={size} /></span>;
}

/** A service's own logo (public/logos), or its first letter. */
export function ServiceLogo({ id, name, size = 30 }: { id: string; name: string; size?: number }) {
  const f = FILES[id];
  if (!f) return <span className="rv-av">{name[0]}</span>;
  return <span className="logo-t" style={{ width: size, height: size }}><img src={`/logos/${f}`} alt="" width={size} height={size} loading="lazy" /></span>;
}

// Buttons run the dashboard's actions with `onClick={shell.on('<action>', arg)}` and forms with
// `onSubmit={shell.onForm('<form>')}` (lib/dashboard/actions.ts). Inputs those actions read by id or by `data-change`
// are uncontrolled (defaultValue, defaultChecked, with a key that changes with the value): React would put a
// controlled input back before a document listener reads it.

/** An on/off switch. */
export function Switch({ on, onClick, label }: { on: boolean; onClick: React.MouseEventHandler; label: string }) {
  return <button className={`switch ${on ? 'on' : ''}`} onClick={onClick} role="switch" aria-checked={on} aria-label={label}><i /></button>;
}

/** The page layout of Your business, Competitors, Connectors and Marketplace: a title, a line, an action, the body. */
export function KnowPage({ title, intro, action, children }: { title: string; intro: React.ReactNode; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <main className="content">
      <div className="page">
        <div className="page-h brain-h"><div className="grow"><h1>{title}</h1><p>{intro}</p></div>{action}</div>
        {children}
      </div>
    </main>
  );
}

/** "Ask Flash …" buttons start with the mark. */
export const FlashMark = () => <Mark size={16} />;

const STATE_LABEL: Record<string, string> = { working: 'Working', step: '1 step needed', off: 'Off', building: 'Being built' };
/** A tool's state as a badge: Working, 1 step needed, Off, Being built. */
export function ToolBadge({ shell, t }: { shell: Shell; t: any }) {
  const s = shell.toolState(t);
  return <span className={`badge b-${s === 'building' ? 'off' : s}`}><i />{STATE_LABEL[s]}</span>;
}

/** A competitor's avatar: its first letter. */
export const RivalAv = ({ name }: { name: string }) => <span className="rv-av c-gray">{(name || '?')[0].toUpperCase()}</span>;

/** HTML a module drew (its views, previews and cards are HTML strings: lib/modules/index.ts; their buttons use
 *  data-act, handled by a document listener), placed with no box
 *  of its own. React sets it again only when the string changes, so what the owner types into it stays. */
export const Html = ({ html, className }: { html: string; className?: string }) =>
  html ? <div className={className} style={className ? undefined : { display: 'contents' }} dangerouslySetInnerHTML={{ __html: inBrowser(html) }} /> : null;

/** Text with its line breaks. */
export const Lines = ({ text }: { text: string }) => <>{String(text ?? '').split('\n').map((l, i) => <span key={i}>{i ? <br /> : null}{l}</span>)}</>;
