'use client';
import { RivalAv } from './ui.tsx';
import type { Shell } from '../lib/use-shell.ts';

/** One competitor: name, why Flash picked it, its site and Instagram, and what you can do with it. On the Competitors
 *  page a suggestion can be kept; in a Flash chat (`card`) the list is Flash's suggestions, so only Remove. */
export function RivalRow({ shell, r, where }: { shell: Shell; r: any; where: 'page' | 'card' }) {
  const links = [
    r.site ? <a key="s" href={`https://${r.site}`} target="_blank" rel="noopener noreferrer">{r.site}</a> : null,
    r.instagram ? <a key="i" href={`https://instagram.com/${r.instagram}`} target="_blank" rel="noopener noreferrer">@{r.instagram}</a> : null,
  ].filter(Boolean).flatMap((a, i) => (i ? [' · ', a] : [a]));
  return (
    <div className={`li-row rv-row ${r.status === 'dropped' ? 'gone' : ''}`}>
      <RivalAv name={r.name} />
      <div className="grow"><b>{r.name}</b>{r.why ? <span>{r.why}</span> : null}{links.length ? <span className="rv-links">{links}</span> : null}</div>
      {r.status === 'added' ? <span className="chip c-purple">Added by you</span> : r.status === 'found' && where === 'page' ? <span className="chip c-yellow">Suggested</span> : null}
      <div className="rv-end">
        {r.status === 'dropped' ? <button className="btn sm ghost" onClick={shell.on('rivalSet', `${r.id}:${where === 'card' ? 'found' : 'kept'}`)}>Bring back</button>
          : r.status === 'found' && where === 'page' ? <><button className="btn sm" onClick={shell.on('rivalSet', `${r.id}:kept`)}>Keep</button><button className="btn sm ghost" onClick={shell.on('rivalSet', `${r.id}:dropped`)}>Remove</button></>
          : <button className="btn sm ghost" onClick={shell.on('rivalSet', `${r.id}:dropped`)}>Remove</button>}
      </div>
    </div>
  );
}
