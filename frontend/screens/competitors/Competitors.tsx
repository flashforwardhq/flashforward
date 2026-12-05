'use client';
// Competitors: Flash finds them on the web (the task "Find your competitors"); the owner keeps the right ones and adds
// their own. Keep, Remove, Bring back, Keep all, Find and the add form go through the dashboard's handlers
// (shell.on / shell.onForm → lib/dashboard/actions.ts).
import { useEffect } from 'react';
import { Icon, Mark } from '../../components/icons.tsx';
import { KnowPage } from '../../components/ui.tsx';
import { RivalRow } from '../../components/RivalRow.tsx';
import { RunCard, runLive } from '../../components/RunCard.tsx';
import type { Shell } from '../../lib/use-shell.ts';

export function Competitors({ shell }: { shell: Shell }) {
  const { S } = shell;
  const t = shell.rivalTask();
  const run: number | undefined = t?.riv?.run ?? t?.run;
  useEffect(() => { if (run && !S.runs[run]) shell.watchRun(run); }, [run, S.runs, shell]);
  const searching = !!run && runLive(shell, run);
  const mine = S.rivals.filter((r: any) => r.status === 'kept' || r.status === 'added');
  const found = S.rivals.filter((r: any) => r.status === 'found');
  const prof = shell.profTask();
  const noProfile = !t && prof && prof.status !== 'done';

  return (
    <KnowPage title="Competitors"
      intro={`Who buyers compare ${shell.bizName()} with. Once Social posts is ready, Flash studies what they post and what works for them, and learns from it without copying.`}
      action={<button className="btn" onClick={shell.on('findRivals')} disabled={searching || !!noProfile}><Mark size={16} /> {searching ? 'Searching…' : S.rivals.length ? 'Find more with Flash' : 'Find them with Flash'}</button>}>
      {searching ? <RunCard shell={shell} run={run!} kind="search" title="Flash is searching the web" /> : null}
      {!mine.length && !found.length && !searching ? (noProfile
        ? <a className="card nudge go-first" href={`#/task/${prof.id}`}><Mark size={22} /><div className="grow"><b>Create your business profile first</b><span>Flash looks for competitors once it knows what you sell and where.</span></div><Icon name="chevron" size={15} /></a>
        : <section className="card empty"><Icon name="eye" size={18} /><div><b>No competitors yet.</b> Ask Flash to find them on the web, or add the ones you know below.</div></section>) : null}
      {found.length ? (
        <section><div className="sec-h"><h2>Suggested by Flash</h2><button className="btn sm" onClick={shell.on('keepAll')}><Icon name="check" size={13} /> Keep all {found.length}</button></div>
          <div className="card list">{found.map((r: any) => <RivalRow key={r.id} shell={shell} r={r} where="page" />)}</div></section>
      ) : null}
      {mine.length ? (
        <section><div className="sec-h"><h2>Your competitors</h2><span className="muted sm-t">{mine.length}</span></div>
          <div className="card list">{mine.map((r: any) => <RivalRow key={r.id} shell={shell} r={r} where="page" />)}</div></section>
      ) : null}
      <section className="card"><h3>Add a competitor</h3>
        <form className="rv-add" onSubmit={shell.onForm('rival')}><input className="in" name="name" placeholder="Add one: a name, website or @instagram" autoComplete="off" aria-label="Add a competitor" /><button className="btn sm" type="submit"><Icon name="plus" size={13} /> Add</button></form>
      </section>
    </KnowPage>
  );
}
