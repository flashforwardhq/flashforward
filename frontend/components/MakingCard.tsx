'use client';
/* eslint-disable @typescript-eslint/no-explicit-any */
// Approvals being made, one tile each: a loader and what Flash is doing right now while its run is live, then the
// finished approval's first picture (tap it to review). Used in Flash chats (the first posts, after setting up) and at
// the top of Ready for you → To approve. A tile's run is S.runs[id], kept current by shell.follow (which reloads the
// dashboard when the run ends, so its approval is there).
import { useEffect } from 'react';
import { Icon } from './icons.tsx';
import { LIVE } from './RunCard.tsx';
import type { Shell } from '../lib/use-shell.ts';

export type MakingRun = { run: number; title: string; tool?: string };

/** What a live run is doing, in its own words: its newest step still running, else its newest note. */
function doing(r: any): string {
  if (!r) return 'Starting…';
  if (r.status === 'queued') return r.wait?.text || 'Waiting its turn';
  if (r.status === 'done') return 'Putting it in Ready for you';
  const items: any[] = r.output?.items ?? [];
  const row = [...items].reverse().find((x) => x.k === 'row' && x.status === 'run');
  const note = [...items].reverse().find((x) => x.k === 'note');
  return String(row?.label ?? note?.text ?? 'Writing it').replace(/…$/, '');
}

function Tile({ shell, m }: { shell: Shell; m: MakingRun }) {
  const { S } = shell;
  const r = S.runs[m.run];
  useEffect(() => { if (!r || LIVE.includes(r.status)) shell.follow(m.run); }, [m.run, r?.status, shell]);
  const id = r?.output?.item;
  const item = id ? [...S.ready, ...S.approved].find((x: any) => x.id === id) : null;
  const label = m.title.replace(/^Your first posts: /, '');
  if (item) {
    const img = item.images?.[0];
    return (
      <a className="mkg-t done" href={`#/ready/${item.id}`} aria-label={`Review ${label}`}>
        <span className="mkg-img">{img ? <img src={img} alt="" /> : <Icon name="check" size={20} />}{item.video ? <span className="mkg-play"><Icon name="play" size={11} /> Reel</span> : null}</span>
        <span className="mkg-l"><b>{label}</b><span className="mkg-s mkg-ok"><Icon name="check" size={11} /> Ready to review</span></span>
      </a>
    );
  }
  const failed = r && !LIVE.includes(r.status) && !id;
  return (
    <div className={`mkg-t ${failed ? 'err' : 'live'}`} aria-live="polite">
      <span className="mkg-img">{failed ? <Icon name="alert" size={20} /> : <><i className="mkg-shimmer" /><i className="rn-spin" /></>}</span>
      <span className="mkg-l"><b>{label}</b><span className="mkg-s">{failed ? (r.status === 'skipped' ? 'Stopped' : `Didn’t work: ${String(r.error || 'no answer').slice(0, 90)}`) : `${doing(r)}…`}</span></span>
    </div>
  );
}

export function MakingCard({ shell, runs }: { shell: Shell; runs: MakingRun[] }) {
  if (!runs.length) return null;
  return <div className="fc mkg-grid">{runs.map((m) => <Tile key={m.run} shell={shell} m={m} />)}</div>;
}
