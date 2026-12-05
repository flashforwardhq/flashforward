'use client';
// Marketplace: work skills coming soon. Each card shows how it will work and links to its Details page.
import { Icon, Mark } from '../../components/icons.tsx';
import { KnowPage, ToolIcon } from '../../components/ui.tsx';
import type { Shell } from '../../lib/use-shell.ts';

export function Marketplace({ shell }: { shell: Shell }) {
  const { S, D } = shell;
  const list = D.SOON.filter((t) => S.mcat === 'All' || t.cat === S.mcat);
  return (
    <KnowPage title="Marketplace"
      intro="Work skills coming to FlashForward. Each one will run on its own, use your business profile and put its drafts in Ready for you."
      action={<button className="btn" onClick={shell.on('askSkill')}><Mark size={16} /> Ask Flash which fits</button>}>
      <div className="mk-cats" role="tablist">
        {D.MARKET_CATS.map((c) => <button key={c} className={`mk-cat ${c === S.mcat ? 'on' : ''}`} onClick={shell.on('mcat', c)}>{c}</button>)}
      </div>
      <div className="mk-grid">
        {list.map((t) => (
          <article key={t.id} className="card mk-card">
            <div className="mk-h"><ToolIcon shell={shell} id={t.id} size={20} /><div className="grow"><b>{t.name}</b><span>{t.cat} · by {t.by}</span></div></div>
            <p>{t.line}</p>
            <ol className="mk-steps">{t.steps.map((x) => <li key={x}>{x}</li>)}</ol>
            <div className="mk-meta"><span><Icon name="link" size={13} /> {t.needs.join(', ')}</span><span><Icon name="bolt" size={13} /> {t.cost}</span></div>
            <div className="row"><a className="btn sm ghost" href={`#/tool/${t.id}`}>Details</a><span className="grow" />
              <span className="chip c-gray">Coming soon</span></div>
          </article>
        ))}
      </div>
      <section className="card soon-cta"><div className="grow"><b>Build your own</b><span>A work skill is a folder of plain-text instructions plus the connectors it needs. Make one for your business, or share it with others.</span></div>
        <button className="btn" onClick={shell.on('buildSkill')}><Icon name="code" size={14} /> How it works</button></section>
    </KnowPage>
  );
}
