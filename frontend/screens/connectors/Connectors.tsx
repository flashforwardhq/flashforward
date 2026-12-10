'use client';
// Connectors: the accounts and services the open business's work uses. Each business connects its own; a tool that
// needs one adds a Flash task to set it up. Connect / Disconnect are the dashboard's actions (shell.on).
import { Mark } from '../../components/icons.tsx';
import { KindIcon, KnowPage, ServiceLogo, ToolIcon } from '../../components/ui.tsx';
import type { Shell } from '../../lib/use-shell.ts';

export function Connectors({ shell }: { shell: Shell }) {
  const { S } = shell;
  const def = (id: string) => (S.connDefs ?? []).find((d: any) => d.id === id);
  const works = S.conns.filter((c: any) => def(c.id));
  const accounts = S.conns.filter((c: any) => c.group === 'account' && !def(c.id));
  const paid = S.conns.filter((c: any) => c.group === 'paid' && !def(c.id));
  const setup = S.tasks.filter((t: any) => t.flow === 'connect' && t.status !== 'done' && shell.toolOn(shell.taskTool(t)));

  const row = (c: any, what = c.what) => (
    <div key={c.id} className="li-row"><ServiceLogo id={c.id} name={c.name} /><div className="grow"><b>{c.name}</b><span>{what}</span></div>
      <span className="uses">{c.uses.map((u: string) => <span key={u} className="use"><ToolIcon shell={shell} id={u} size={11} />{shell.tool(u)?.name}</span>)}</span>
      {c.on
        ? <><span className="chip c-green" title={c.account ?? ''}>Connected</span><button className="btn sm ghost danger" onClick={shell.on('disconnect', c.id)}>Disconnect</button></>
        : def(c.id) ? <button className="btn sm primary" onClick={shell.on('connect', c.id)}>Connect</button> : <button className="btn sm" onClick={shell.on('connectSoon', c.id)}>Connect</button>}
    </div>
  );

  return (
    <KnowPage title="Connectors" intro={`The accounts and services ${shell.bizName()}’s work uses. Each business connects its own. A tool that needs one adds a Flash task to set it up.`}>
      {setup.length ? (
        <section className="card"><h3>To set up</h3>
          {setup.map((t: any) => (
            <a key={t.id} className="li-row" href={`#/task/${t.id}`}><KindIcon kind={t.kind} /><div className="grow"><b>{t.title}</b><span>{t.unblocks ?? ''}{t.optional ? ' · optional' : ''}</span></div>
              <span className="btn sm">{t.status === 'doing' ? 'Continue' : 'Start'} with Flash</span></a>
          ))}
        </section>
      ) : null}
      <section className="card"><h3>Works today</h3><p className="muted sm-t">Keys are checked when you add them and stay on this computer.</p>
        {works.map((c: any) => row(c, c.on && c.account ? `${c.what} · ${c.account}` : c.what))}</section>
      <section className="card"><h3>Your accounts</h3><p className="muted sm-t">Free. Where Flash reads from and publishes to. Coming with the tools that use them.</p>{accounts.map((c: any) => row(c))}</section>
      <section className="card"><h3>Paid services</h3><p className="muted sm-t">Optional. Billed to your own account with each service. Coming with the tools that use them.</p>{paid.map((c: any) => row(c))}</section>
      <section className="card"><div className="li-row"><span className="src-ic"><Mark size={16} /></span><div className="grow"><b>Your agent CLI</b><span>Claude Code, Codex or Antigravity: does the thinking for Flash and every tool, on your own login</span></div><a className="btn sm" href="#/agent">Manage</a></div></section>
    </KnowPage>
  );
}

