'use client';
// Flash: the chat page (#/flash/<chat>, with the list of chats and, while creating the business profile, the profile
// filling in beside it) and the dock (Ask Flash, on every other page, seeing the page you're on).
// What Flash says and does is still the dashboard's (lib/dashboard/: flash.ts says and streams; profile.ts, rivals.ts, connect.ts run the task chats); this draws it.
// The cards with their own inputs (connect a service, the profile's questions, Allow / Deny, a file, modules' cards)
// are still their HTML (`shell.cardHTML`).
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import * as api from '../../lib/api.ts';
import { Icon, Mark } from '../../components/icons.tsx';
import { Html, KindIcon, ToolIcon } from '../../components/ui.tsx';
import { RunCard } from '../../components/RunCard.tsx';
import { RivalRow } from '../../components/RivalRow.tsx';
import type { Shell } from '../../lib/use-shell.ts';
import { stamp } from '../../lib/format.ts';

const MODES: [string, string, string][] = [
  ['ask', 'Ask me first', 'Every change waits for your Allow.'],
  ['auto', 'Auto', 'Safe steps run; risky ones (push, delete) ask you.'],
  ['all', 'Allow everything', 'Nothing asks. Flash only does what you agreed here.'],
];

/** Above the message box in a chat opened from Ready for you: move it later, discard it, ask for changes, research.
 *  The same work from words: Flash proposes it with a card you confirm (lib/dashboard/ready-chat.ts). */
function ReadyBar({ shell, sub, talked }: { shell: Shell; sub: any; talked: boolean }) {
  const fl = shell.S.fl;
  const isTask = sub.kind === 'task';
  const dated = !isTask && sub.it.tool === 'social' && sub.it.kind === 'post' && sub.it.slot;
  const tomorrow = new Date(Date.now() + 864e5).toLocaleDateString('en-CA');
  return (
    <div className="ready-bar">
      {fl.arm ? <span className="rb-arm"><Icon name={fl.arm === 'RESEARCH' ? 'search' : 'edit'} size={13} /> {fl.arm === 'RESEARCH' ? 'Type what Flash should look into, then send.' : 'Type what should change, then send.'}
        <button className="btn sm ghost" onClick={shell.on('readyArm', fl.arm)}>Cancel</button></span> : <>
        <div className="rb-later">
          <button className={`btn sm ghost${fl.later ? ' on' : ''}`} onClick={shell.on('readyMenu')} aria-haspopup="menu" aria-expanded={fl.later}><Icon name="clock" size={13} /> {dated ? 'Move to another day' : 'Later'}</button>
          {fl.later ? <div className="rb-menu" role="menu">
            {dated ? null : <>
              <button role="menuitem" onClick={shell.on('readyLater', 'tomorrow')}>Tomorrow</button>
              <button role="menuitem" onClick={shell.on('readyLater', 'week')}>In a week</button>
              <button role="menuitem" onClick={shell.on('readyLater', 'month')}>In a month</button></>}
            <label className="rb-pick">{dated ? 'Day' : 'Pick a day'}<input type="date" min={tomorrow} onChange={shell.on('readyLater')} aria-label="Pick a day" /></label>
          </div> : null}
        </div>
        <button className="btn sm ghost" onClick={shell.on('readyArm', 'CHANGE')} data-hint={isTask ? 'Tell Flash how this task should change' : talked ? 'Send what you settled on here as changes' : 'Tell Flash what to change'}><Icon name="edit" size={13} /> Ask for changes</button>
        <button className="btn sm ghost" onClick={shell.on('readyArm', 'RESEARCH')} data-hint="Flash looks into it and writes back here"><Icon name="search" size={13} /> Research</button>
        <span className="grow" />
        <button className="btn sm ghost danger" onClick={shell.on('readyDiscard')}><Icon name="x" size={13} /> Discard</button>
      </>}
    </div>
  );
}

function Card({ shell, c }: { shell: Shell; c: any }) {
  const { S, D } = shell;
  if (c.type === 'items') {
    return (
      <div className="fc items">{c.ids.map((id: string) => {
        const live = S.ready.find((r: any) => r.id === id), ok = S.approved.find((r: any) => r.id === id), bin = S.discarded.find((r: any) => r.id === id);
        const r = live ?? ok ?? bin;
        if (!r) return null;
        return (
          <div key={id} className={`fi ${live && shell.toolOn(r.tool) ? '' : 'gone'}`}><ToolIcon shell={shell} id={r.tool} />
            <a className="grow" href={live && !shell.toolOn(r.tool) ? `#/tool/${r.tool}` : `#/ready/${id}`}><b>{r.title}</b><span>{r.label ?? ''}{r.when ? ` · ${r.when}` : ''}</span></a>
            {live ? (shell.toolOn(r.tool) ? <button className="btn sm primary" onClick={shell.on('approveId', id)}>{shell.approveLabel(r)}</button>
              : <span className="fi-done">{shell.toolMeta(r.tool).name} off</span>)
              : ok ? <><span className="fi-done"><Icon name="check" size={13} /> Approved</span><button className="btn sm ghost" onClick={shell.on('unapprove', id)}>Undo</button></>
              : <><span className="fi-done gone-t">Discarded</span><button className="btn sm ghost" onClick={shell.on('restore', id)}>Bring back</button></>}</div>
        );
      })}</div>
    );
  }
  if (c.type === 'tasks') {
    return (
      <div className="fc items">{S.tasks.map((t: any) => {
        const tid = shell.taskTool(t);
        const on = shell.toolOn(tid);
        const m = shell.toolMeta(tid);
        return (
          <div key={t.id} className={`fi ${t.status === 'done' || !on ? 'gone' : ''}`}><KindIcon kind={t.kind} size={14} />
            <a className="grow" href={`#/task/${t.id}`}><b>{t.title}</b><span>{m.name} · {D.KINDS[t.kind].label}{t.mins ? ` · about ${t.mins} min` : ''}</span></a>
            {t.status === 'done' ? <span className="fi-done"><Icon name="check" size={13} /> Done</span>
              : !on ? <span className="fi-done">{m.name} off</span>
              : <a className="btn sm" href={`#/task/${t.id}`}>{t.status === 'doing' ? 'Continue' : 'Start'}</a>}</div>
        );
      })}</div>
    );
  }
  if (c.type === 'task') {
    const t = S.tasks.find((x: any) => x.id === c.id);
    if (!t) return null;
    const tid = shell.taskTool(t);
    const m = shell.toolMeta(tid);
    const on = shell.toolOn(tid);
    return (
      <a className="fc task-h" href={`#/task/${t.id}`}><KindIcon kind={t.kind} size={16} />
        <div className="grow"><span className={`k-l t-${D.KINDS[t.kind].color}`}>{D.KINDS[t.kind].label} · {m.name}</span><b>{t.title}</b>{t.unblocks ? <span><Icon name="arrow" size={11} /> {t.unblocks}</span> : null}</div>
        {t.status === 'done' ? <span className="chip c-green">Done</span> : !on ? <span className="chip c-gray">Off</span> : null}</a>
    );
  }
  if (c.type === 'run' && c.run) return <RunCard shell={shell} run={c.run} kind={c.kind} title={c.title ?? 'Working'} />;
  if (c.type === 'rivals') {
    return <div className="fc rivals">{S.rivals.length ? S.rivals.map((r: any) => <RivalRow key={r.id} shell={shell} r={r} where="card" />) : <div className="rn-note">None yet.</div>}
      <form className="rv-add" onSubmit={shell.onForm('rival')}><input className="in" name="name" placeholder="Add one: a name, website or @instagram" autoComplete="off" aria-label="Add a competitor" /><button className="btn sm" type="submit"><Icon name="plus" size={13} /> Add</button></form></div>;
  }
  if (c.type === 'approveAll') {
    const n = shell.groupHeads().length;
    return <div className="fc">{n ? <button className="btn primary" onClick={shell.on('approveAll')}><Icon name="check" size={14} /> Approve all {n}</button> : <div className="fc-done"><Icon name="check" size={14} /> All done</div>}</div>;
  }
  if (c.type === 'link') return <div className="fc"><a className="btn sm" href={c.href}>{c.label} <Icon name="arrow" size={13} /></a></div>;
  return <Html html={shell.cardHTML(c)} />;
}

function Message({ shell, m }: { shell: Shell; m: any }) {
  if (m.from === 'you') return <div className="msg you"><div className="m-body">{m.card ? <Card shell={shell} c={m.card} /> : null}{m.text ? <div className="bubble">{m.text}</div> : null}</div></div>;
  if (m.from === 'did') return <div className="msg did"><Icon name="check" size={12} /><span>{m.text ?? ''}</span></div>;
  return (
    <div className="msg flash"><Mark size={26} className="av-flash" /><div className="m-body">
      {m.time ? <div className="m-meta">Flash · {m.time}</div> : null}
      {m.text ? <div className="bubble" dangerouslySetInnerHTML={{ __html: shell.rich(m.text) }} /> : null}
      {m.card ? <Card shell={shell} c={m.card} /> : null}</div></div>
  );
}

/** The messages and the composer, in the page or the dock. The messages stay scrolled to the newest while Flash adds
 *  to them (S.fl.stick), else where you left them. */
function Convo({ shell, where }: { shell: Shell; where: 'page' | 'dock' }) {
  const { S } = shell;
  const fl = S.fl;
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const first = useRef(true);
  // Which agent CLI runs Flash: on Codex, working chats have no Allow / Deny cards, so only "Allow everything" works.
  const [agent, setAgent] = useState('');
  const working = !!shell.workTask();
  useEffect(() => { if (working && !agent) api.agents().then((a) => setAgent(a.agent?.id ?? 'claude')).catch(() => {}); }, [working, agent]);
  useLayoutEffect(() => {
    const el = box.current!;
    if (first.current || fl.stick) el.scrollTop = el.scrollHeight;
    first.current = false;
    // The draft is the dashboard's (it's kept as you type); after sending it's empty again.
    if (input.current && !fl.draft && input.current.value) input.current.value = '';
  });
  const prof = shell.profChat();
  const ph = where === 'page' && prof && S.prof.phase === 'site' ? 'yourwebsite.com' : where === 'page' && prof && S.prof.phase === 'ask' ? 'Type your answer…'
    : fl.arm === 'RESEARCH' ? 'What should Flash find out?' : fl.arm === 'CHANGE' ? 'What should change?'
    : where === 'dock' ? `Ask Flash about ${shell.pageName().split(' · ')[0]}…` : 'Ask Flash anything…';
  // A chat about an approval (Ask Flash on it): once you've talked it through, send what you settled on as edits.
  // Opened from Ready for you (a task, or an approval still waiting): Later, Discard, Ask for changes, Research.
  const sub = shell.readySubject();
  const talked = fl.msgs.some((m: any) => m.from === 'you');
  // A Flash task whose chat works in a folder (publishing blocked): how much Claude Code may do without asking.
  const cardsOk = !agent || agent === 'claude';
  const mode = fl.msgs[0]?.mode ?? (cardsOk ? 'auto' : 'all');
  const chips = shell.suggestions();
  return (
    <>
      <div className="msgs" aria-live="polite" ref={box}>
        {fl.msgs.map((m: any, i: number) => <Message key={i} shell={shell} m={m} />)}
        {fl.typing ? <div className="msg flash"><Mark size={26} className="av-flash" /><div className="m-body"><div className="bubble typing"><i /><i /><i /></div>{fl.doing ? <div className="m-doing">{fl.doing}</div> : null}</div></div> : null}
      </div>
      <div className="composer">
        {sub ? <ReadyBar shell={shell} sub={sub} talked={talked} /> : null}
        {shell.workTask() ? (
          <div className="chat-mode"><span className="muted sm-t">Flash can</span>
            {MODES.map(([k, l, tip]) => {
              const off = !cardsOk && k !== 'all';
              return <button key={k} className={`cm-b${mode === k ? ' on' : ''}`} onClick={off ? undefined : shell.on('chatMode', k)} disabled={off} data-hint={off ? 'Needs Claude Code: it shows you an Allow / Deny card for each change' : tip}>{l}</button>;
            })}
            <span className="muted sm-t cm-tip">{cardsOk ? MODES.find((x) => x[0] === mode)![2] : 'On Codex, Flash works only inside your site folder with no network: nothing is pushed or published.'}</span></div>
        ) : null}
        {chips.length ? <div className="chips">{chips.map((c: string) => <button key={c} className="sugg" onClick={shell.on('say', c)}>{c}</button>)}</div> : null}
        <form className="ask-f" onSubmit={shell.onForm('flash')}>
          <input className="in" id={`${where}-in`} ref={input} defaultValue={fl.draft} placeholder={ph} autoComplete="off" aria-label="Message Flash" />
          <button className="send" type="submit" aria-label="Send"><Icon name="send" size={16} /></button></form>
      </div>
    </>
  );
}

/** The profile beside the chat while Flash reads the site: it keeps its scroll, and shows the newest fact. */
function ProfPanel({ shell }: { shell: Shell }) {
  const at = useRef<HTMLDivElement>(null);
  const top = useRef(0);
  useLayoutEffect(() => {
    const pb = at.current?.querySelector<HTMLElement>('.prof-body');
    if (!pb) return;
    pb.scrollTop = top.current;
    const n = [...pb.querySelectorAll<HTMLElement>('.pf-f.new')].pop();
    if (n && (n.offsetTop < pb.scrollTop || n.offsetTop + n.offsetHeight > pb.scrollTop + pb.clientHeight)) pb.scrollTop = n.offsetTop - pb.clientHeight / 2;
    const keep = () => { top.current = pb.scrollTop; };
    pb.addEventListener('scroll', keep);
    return () => pb.removeEventListener('scroll', keep);
  });
  return <div ref={at} style={{ display: 'contents' }} dangerouslySetInnerHTML={{ __html: shell.profPanel() }} />;
}

const chatWhen = (c: any) => (c.updated_at ? stamp(c.updated_at) : c.when ?? '');

export function Flash({ shell }: { shell: Shell }) {
  const { S } = shell;
  const prof = shell.profChat();
  return (
    <main className="content">
      <div className={`flash-page ${S.chatsOpen ? 'chats-open' : ''} ${prof ? 'with-prof' : ''}`}>
        <aside className="chats" aria-label="Flash chats">
          <button className="btn new-chat" onClick={shell.on('newChat')}><Icon name="plus" size={14} /> New chat</button>
          <div className="chats-l"><div className="chats-t">Chats</div>
            {S.chats.map((c: any) => <a key={c.id} className={`chat-row ${c.id === S.chatId ? 'on' : ''}`} href={`#/flash/${c.id}`}><b>{c.title}</b><span>{chatWhen(c)}</span></a>)}</div>
        </aside>
        <section className="conv">
          <div className="flash-h"><button className="icon-btn chats-btn" onClick={shell.on('chats')} aria-label="Show chats"><Icon name="menu" size={15} /></button>
            <div className="grow"><h1>{shell.chat()?.title ?? 'Flash'}</h1><p>Knows {shell.bizName()}. Runs on your own agent CLI.</p></div>
            {prof ? <a className="btn sm prof-btn" href="#/business"><Icon name="book" size={13} /> Profile · {shell.factsN()}</a> : null}
            <button className="icon-btn chats-new" onClick={shell.on('newChat')} aria-label="New chat"><Icon name="plus" size={15} /></button></div>
          <Convo key={S.chatId} shell={shell} where="page" />
        </section>
        {prof ? <ProfPanel shell={shell} /> : null}
      </div>
    </main>
  );
}

/** Ask Flash, on every page but Flash's own: a button, or the chat open beside the page. */
export function Dock({ shell }: { shell: Shell }) {
  const { S } = shell;
  if (S.route === 'flash') return null;
  if (!S.dock) return <button className="dock-btn" onClick={shell.on('dock')} aria-label="Ask Flash"><Mark size={22} /><span>Ask Flash</span></button>;
  return (
    <section className="dock" aria-label="Flash">
      <div className="dock-h"><Mark size={26} /><div className="grow"><b>Flash <em>· {shell.chat()?.title ?? ''}</em></b><span><Icon name="eye" size={12} /> Sees: {shell.pageName()}</span></div>
        <a className="icon-btn" href={`#/flash/${S.chatId}`} aria-label="Open this chat full screen"><Icon name="arrow" size={14} /></a>
        <button className="icon-btn" onClick={shell.on('dock')} aria-label="Close Flash"><Icon name="x" size={14} /></button></div>
      <Convo key={S.chatId} shell={shell} where="dock" />
    </section>
  );
}
