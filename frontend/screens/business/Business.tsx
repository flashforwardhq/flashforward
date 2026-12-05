'use client';
// Your business: every fact FlashForward knows, by section, with where it came from. Editing, confirming a guess,
// answering Flash's questions and reading the site again go through the dashboard's actions (shell.on →
// lib/dashboard/actions.ts), which read the answer boxes by id (#fact-edit, #q<i>).
import { Icon, Mark } from '../../components/icons.tsx';
import { KnowPage } from '../../components/ui.tsx';
import type { Shell } from '../../lib/use-shell.ts';
import { plural } from '../../lib/format.ts';


/** Where the facts came from: the website Claude read, files it read, and the owner's own answers. */
function sources(S: any) {
  const all = S.biz.flatMap((s: any) => s.facts);
  const answers = all.filter((x: any) => /^(Your answer|Confirmed by you|You )/.test(x.src ?? '')).length;
  const site = S.business?.site;
  const fromSite = site ? all.filter((x: any) => (x.src ?? '').startsWith(site)).length : 0;
  const files = new Set<string>(all.map((x: any) => x.src).filter((s: string) => /\.(pdf|png|jpe?g|webp)$/i.test(s ?? '')));
  return [
    ...(fromSite ? [{ icon: 'globe', name: site, detail: `${plural(fromSite, 'fact')} read from the website by Claude` }] : []),
    ...[...files].map((n) => ({ icon: 'file', name: n, detail: 'Read by Claude' })),
    ...(answers ? [{ icon: 'message', name: 'You', detail: `${plural(answers, 'fact')} you added or confirmed` }] : []),
  ];
}

function Nudge({ href, title, children }: { href?: string; title: string; children: React.ReactNode }) {
  const body = <><Mark size={22} /><div className="grow"><b>{title}</b><span>{children}</span></div>{href ? <Icon name="chevron" size={15} /> : null}</>;
  return href ? <a className="card nudge go-first" href={href}>{body}</a> : <div className="card nudge">{body}</div>;
}

function Fact({ shell, f, k }: { shell: Shell; f: any; k: string }) {
  const { S } = shell;
  if (S.editFact === k) {
    return (
      <li className="editing"><textarea className="ta" id="fact-edit" rows={2} defaultValue={f.text} autoFocus />
        <div className="row"><button className="btn sm primary" onClick={shell.on('saveFact', k)}>Save</button><button className="btn sm" onClick={shell.on('cancelFact')}>Cancel</button>
          <span className="grow" /><button className="btn sm ghost danger" onClick={shell.on('delFact', k)}>Remove</button></div></li>
    );
  }
  return (
    <li className={f.guess ? 'guess' : ''}><button className="fact" onClick={shell.on('editFact', k)} title="Click to edit">{f.text}</button>
      <div className="fact-m">{f.guess ? <span className="chip c-yellow">Guess</span> : f.learned ? <span className="chip c-purple">From you</span> : null}<span>{f.src ?? ''}</span>
        {f.guess ? <><span className="grow" /><span className="muted">Right?</span>
          <button className="icon-btn" onClick={shell.on('confirm', k)} aria-label="Yes, right"><Icon name="check" size={14} /></button>
          <button className="icon-btn" onClick={shell.on('delFact', k)} aria-label="No, remove"><Icon name="x" size={14} /></button></> : null}</div></li>
  );
}

export function Business({ shell }: { shell: Shell }) {
  const { S } = shell;
  const name = shell.bizName();
  const count = S.biz.reduce((n: number, s: any) => n + s.facts.length, 0);
  const guesses = S.biz.reduce((n: number, s: any) => n + s.facts.filter((f: any) => f.guess).length, 0);
  const prof = shell.profTask();
  const site = S.business?.site;
  const reading = (S.prof ?? prof?.prof)?.phase === 'read'
    ? <Nudge href={`#/task/${prof?.id ?? ''}`} title={`Flash is reading ${site || 'your website'}`}>What it finds shows up here when it’s done. Watch it live in the task.</Nudge> : null;

  if (!count && prof?.status !== 'done') {
    return (
      <KnowPage title="Your business" intro={`What FlashForward knows about ${name}. Every tool writes from it.`}>
        {reading ?? <Nudge href={`#/task/${prof?.id ?? ''}`} title="Nothing here yet">Create the profile with Flash: it reads your website if you have one and asks you about the rest.</Nudge>}
      </KnowPage>
    );
  }

  const later = (prof?.prof?.qs ?? []).map((q: any, i: number) => ({ ...q, i })).filter((q: any) => q.done === 'later');
  const src = sources(S);
  return (
    <KnowPage title="Your business"
      intro={<>Everything FlashForward knows about {name}: {plural(count, 'fact')}. Flash uses it for all its work, so fix something here and the next draft gets it right.{guesses ? <> <b>{plural(guesses, 'guess', 'guesses')}</b> to check.</> : null}</>}
      action={<button className="btn" onClick={shell.on('askBrain')}><Mark size={16} /> Ask Flash about it</button>}>
      {reading}
      {S.rereading ? <Nudge title={`Flash is reading ${site} again`}>The facts it read before are replaced when it's done. Yours stay.</Nudge> : null}
      {later.length ? (
        <section className="card ask"><h3><Mark size={18} /> {plural(later.length, 'question')} from Flash</h3>
          <p className="muted sm-t">Things a website rarely says. A sentence is enough.</p>
          {later.map((q: any) => (
            <div key={q.i} className="ask-q"><label htmlFor={`q${q.i}`}>{q.q}</label>
              <div className="ask-r"><input className="in" id={`q${q.i}`} placeholder="Your answer" /><button className="btn sm" onClick={shell.on('answer', q.i)}>Save</button></div></div>
          ))}
        </section>
      ) : null}
      <div className="facts-grid">
        {S.biz.map((s: any) => (
          <section key={s.id} className="card fact-sec"><div className="fs-h"><h3>{s.name}</h3><span className="muted sm-t">{s.hint}</span></div>
            <ul className="facts">{s.facts.length ? s.facts.map((f: any, i: number) => <Fact key={`${s.id}:${i}:${f.text}`} shell={shell} f={f} k={`${s.id}:${i}`} />) : <li className="muted sm-t">Nothing yet.</li>}</ul>
            <button className="add" onClick={shell.on('addFact', s.id)}><Icon name="plus" size={14} /> Add</button></section>
        ))}
      </div>
      {src.length ? (
        <section className="card"><div className="sec-h"><h3><Icon name="layers" size={16} /> Sources</h3>
          {site ? (S.rereading ? <span className="muted sm-t">Reading {site}…</span>
            : <button className="btn sm" onClick={shell.on('rereadSite')} data-hint="Reads the website again and replaces the facts it read before. Your own answers and edits stay.">Read it again</button>) : null}</div>
          {src.map((s) => <div key={s.name} className="li-row"><span className="src-ic"><Icon name={s.icon} size={15} /></span><div className="grow"><b>{s.name}</b><span>{s.detail}</span></div></div>)}
        </section>
      ) : null}
    </KnowPage>
  );
}
