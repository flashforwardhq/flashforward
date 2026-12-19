'use client';
// Flash: the chat page (#/flash/<chat>, with the list of chats and, while creating the business profile, the profile
// filling in beside it) and the dock (Ask Flash, on every other page, seeing the page you're on).
// What Flash says and does is still the dashboard's (lib/dashboard/: flash.ts says and streams; profile.ts, rivals.ts, connect.ts run the task chats); this draws it.
// The cards with their own inputs (connect a service, the profile's questions, Allow / Deny, a file, modules' cards)
// are still their HTML (`shell.cardHTML`).
import { inBrowser } from '../../lib/browser.ts';
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import * as api from '../../lib/api.ts';
import { Icon, Mark } from '../../components/icons.tsx';
import { Html, KindIcon, ToolIcon } from '../../components/ui.tsx';
import { RunCard } from '../../components/RunCard.tsx';
import { MakingCard } from '../../components/MakingCard.tsx';
import { RivalRow } from '../../components/RivalRow.tsx';
import { ChromeTaskCard } from '../../components/ChromeChain.tsx';
import type { Shell } from '../../lib/use-shell.ts';
import { stamp } from '../../lib/format.ts';
import { stepLabel, type CardStep } from '../../lib/ready-kinds.ts';

const MODES: [string, string, string][] = [
  ['ask', 'Ask me first', 'Every change waits for your Allow.'],
  ['auto', 'Auto', 'Safe steps run; risky ones (push, delete) ask you.'],
  ['all', 'Allow everything', 'Nothing asks. Flash only does what you agreed here.'],
];

/** What Flash will do about the task or approval this chat is about, once the owner says yes (app 1.4.0): inside Flash's
 *  message, with Yes / No (a typed yes / no does the same). Nothing runs before that (lib/dashboard/ready-chat.ts). */
function Proposal({ shell, c }: { shell: Shell; c: any }) {
  const st: string = c.state ?? 'open';
  const head: Record<string, [string, string]> = {
    open: ['Here’s what I’ll do', 'sparkle'], running: ['Doing it…', 'refresh'], done: ['Done', 'check'],
    declined: ['Not done: you said no', 'x'], replaced: ['Replaced by a newer proposal', 'x'], failed: ['Didn’t go through', 'alert'],
  };
  const [title, ic] = head[st] ?? head.open;
  const steps: CardStep[] = Array.isArray(c.steps) ? c.steps : [];
  return (
    <div className={`fc proposal pr-${st}`}>
      <div className="pr-h"><Icon name={ic} size={14} /><b>{title}</b></div>
      {c.say ? <p className="pr-say">{c.say}</p> : null}
      {steps.length ? <ul className="pr-steps">{steps.map((x, i) => <li key={i}>{stepLabel(x)}</li>)}</ul> : null}
      {st === 'failed' && c.error ? <p className="pr-note">{c.error}</p> : null}
      {st === 'open' ? <div className="pr-acts">
        <button className="btn sm primary" onClick={shell.on('proposalConfirm', String(c.id))}><Icon name="check" size={13} /> Yes, do it</button>
        <button className="btn sm" onClick={shell.on('proposalDecline', String(c.id))}>No</button>
        <span className="muted sm-t">or type yes / no, or what to change</span></div> : null}
    </div>
  );
}

/** The Chrome tasks' card (app 1.12.0): the Chrome chain as it is now, looked at again after each check. */
function ChromeCard({ shell, id }: { shell: Shell; id: string }) {
  const t = shell.S.tasks.find((x: any) => x.id === id);
  const [chain, setChain] = useState<api.ChainLink[] | null>(null);
  const load = async () => { try { setChain((await api.agents()).chain ?? []); } catch { setChain([]); } };
  const checking = t?.checking?.run ?? 0;
  useEffect(() => { void load(); }, [checking, t?.status]);
  // Closed because Chrome works (a check, or a job that used it), or otherwise (discarded, gone): said differently.
  const done = !t ? 'closed' : t.status !== 'done' ? '' : /^Chrome works|^Checked by Flash/.test(String(t.note ?? '')) ? 'works' : 'closed';
  return <ChromeTaskCard chain={chain} busy={!!checking} done={done} onCheck={shell.on('taskCheck', id)} onReload={load} />;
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
    // A chat from an earlier time of this task (it was closed, then raised again; app 1.15.1): done here, and the card
    // opens the new time's chat.
    const earlier = !shell.sameRound(c, t);
    return (
      <a className="fc task-h" href={`#/task/${t.id}`}><KindIcon kind={t.kind} size={16} />
        <div className="grow"><span className={`k-l t-${D.KINDS[t.kind].color}`}>{D.KINDS[t.kind].label} · {m.name}</span><b>{t.title}</b>{t.unblocks ? <span><Icon name="arrow" size={11} /> {t.unblocks}</span> : null}</div>
        {t.status === 'done' || earlier ? <span className="chip c-green">{earlier && t.status !== 'done' ? 'Done · it came back' : 'Done'}</span> : !on ? <span className="chip c-gray">Off</span> : null}</a>
    );
  }
  if (c.type === 'making' && Array.isArray(c.runs)) return <MakingCard shell={shell} runs={c.runs} />;
  if (c.type === 'run' && c.run) return <RunCard shell={shell} run={c.run} kind={c.kind} title={c.title ?? 'Working'} />;
  if (c.type === 'rivals') {
    return <div className="fc rivals">{S.rivals.length ? S.rivals.map((r: any) => <RivalRow key={r.id} shell={shell} r={r} where="card" />) : <div className="rn-note">None yet.</div>}
      <form className="rv-add" onSubmit={shell.onForm('rival')}><input className="in" name="name" placeholder="Add one: a name, website or @instagram" autoComplete="off" aria-label="Add a competitor" /><button className="btn sm" type="submit"><Icon name="plus" size={13} /> Add</button></form></div>;
  }
  if (c.type === 'approveAll') {
    const n = shell.groupHeads().length;
    return <div className="fc">{n ? <button className="btn primary" onClick={shell.on('approveAll')}><Icon name="check" size={14} /> Approve all {n}</button> : <div className="fc-done"><Icon name="check" size={14} /> All done</div>}</div>;
  }
  if (c.type === 'chrome') return <ChromeCard shell={shell} id={String(c.id)} />;
  if (c.type === 'proposal') return <Proposal shell={shell} c={c} />;
  // A question with answers to pick from (the ask_owner tool, app 1.16.2): a button each, and a box for your own.
  if (c.type === 'ask') return (
    <div className={`fc ask-c${c.answered ? ' done' : ''}`}><b>{c.q}</b>
      {c.answered ? <div className="ask-a"><Icon name="check" size={12} /> {c.answered}</div> : <>
        <div className="ask-o">{(c.options ?? []).map((o: string) => <button key={o} className="btn sm" onClick={shell.on('askPick', `${c.id}|${o}`)}>{o}</button>)}</div>
        <form className="ask-own" onSubmit={shell.on('askOwn', c.id)}><input className="in" name="own" placeholder="Or type your own answer" autoComplete="off" aria-label="Your own answer" /><button className="btn sm" type="submit">Send</button></form></>}
    </div>);
  if (c.type === 'link') return <div className="fc"><a className="btn sm" href={c.href}>{c.label} <Icon name="arrow" size={13} /></a></div>;
  return <Html html={shell.cardHTML(c)} />;
}

function Message({ shell, m }: { shell: Shell; m: any }) {
  if (m.from === 'you') return <div className="msg you"><div className="m-body">{m.card ? <Card shell={shell} c={m.card} /> : null}{m.text ? <div className="bubble">{m.text}</div> : null}</div></div>;
  const steps: any[] = m.steps ?? [];
  if (m.from === 'did') return <div className="msg did"><Icon name="check" size={12} /><span>{m.text ?? ''}</span></div>;
  return (
    <div className="msg flash"><Mark size={26} className="av-flash" /><div className="m-body">
      {m.time ? <div className="m-meta">Flash · {m.time}{m.text ? <button className="m-copy" onClick={shell.on('copyText', m.text)} title="Copy this reply" aria-label="Copy this reply"><Icon name="copy" size={12} /></button> : null}</div> : null}
      {steps.length ? <details className="m-steps"><summary>Ran {steps.length} {steps.length === 1 ? 'step' : 'steps'}{m.secs ? ` · ${m.secs} s` : ''}</summary>
        <ul>{steps.map((s: any) => <li key={s.id} className={`ls-${s.status}`}><Icon name={s.status === 'err' ? 'x' : 'check'} size={12} /><div><span>{s.label}</span>{s.detail ? <pre>{s.detail}</pre> : null}</div></li>)}</ul></details> : null}
      {m.text ? <div className="bubble" dangerouslySetInnerHTML={{ __html: inBrowser(shell.rich(m.text)) }} /> : null}
      {m.card ? <Card shell={shell} c={m.card} /> : null}</div></div>
  );
}

const grow = (el: HTMLTextAreaElement) => { el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight, 200)}px`; };

/** While Flash works on a reply (app 1.16.2), like Workbench's chat: thinking (with its text when the agent CLI sends
 *  it), each step it ran, and how long it's been. Ticks every second. */
function Working({ shell }: { shell: Shell }) {
  const L = shell.S.fl.live;
  const [, tick] = useState(0);
  useEffect(() => { const i = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(i); }, []);
  const secs = L ? Math.max(0, Math.round((Date.now() - L.at) / 1000)) : 0;
  const steps = L?.steps ?? [];
  const running = steps.some((s: any) => s.status === 'run');
  const what = running ? 'Working' : 'Thinking';
  return (
    <div className="msg flash"><Mark size={26} className="av-flash" /><div className="m-body">
      <div className="live-c" role="status">
        <div className="live-h"><span className="live-dot" aria-hidden="true" /><b>{what}</b><span className="muted">· {secs} s</span>
          <button className="btn sm ghost live-stop" onClick={shell.on('stopReply')} title="Stop (Esc)"><Icon name="x" size={12} /> Stop</button></div>
        {L?.think ? <p className="live-think">{L.think.length > 400 ? `…${L.think.slice(-400)}` : L.think}</p> : null}
        {steps.length ? <ul className="live-steps">{steps.slice(-6).map((s: any) => (
          <li key={s.id} className={`ls-${s.status}`}><Icon name={s.status === 'ok' ? 'check' : s.status === 'err' ? 'x' : 'clock'} size={12} /><span>{s.label}</span></li>))}</ul> : null}
      </div></div></div>
  );
}

/** Your messages as marks beside the scrollbar (app 1.16.2, like Workbench's chat): hover one to read it, click to jump
 *  there. The marks of the messages on screen are darker. */
function Marks({ box, n }: { box: RefObject<HTMLDivElement | null>; n: number }) {
  const [marks, setMarks] = useState<{ y: number; on: boolean; text: string; el: HTMLElement }[]>([]);
  const [tip, setTip] = useState<{ y: number; text: string } | null>(null);
  const rail = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const sc = box.current;
    if (!sc) return;
    let raf = 0;
    const layout = () => {
      raf = 0;
      const H = sc.scrollHeight, h = rail.current?.clientHeight ?? sc.clientHeight - 20;
      if (H <= sc.clientHeight + 4) { setMarks([]); return; }
      const top = sc.scrollTop, bot = top + sc.clientHeight;
      let last = -99;
      setMarks([...sc.querySelectorAll<HTMLElement>(':scope > .msg.you')].map((el) => {
        let y = Math.round(((el.offsetTop + el.offsetHeight / 2) / H) * h);
        y = Math.min(h - 3, Math.max(last + 5, y)); last = y;
        const text = (el.querySelector<HTMLElement>('.bubble')?.innerText || '(a file)').replace(/\s+/g, ' ').trim();
        return { y, on: el.offsetTop < bot && el.offsetTop + el.offsetHeight > top, text, el };
      }));
    };
    const queue = () => { if (!raf) raf = requestAnimationFrame(layout); };
    layout();
    sc.addEventListener('scroll', queue, { passive: true });
    const ro = new ResizeObserver(queue);
    ro.observe(sc);
    return () => { sc.removeEventListener('scroll', queue); ro.disconnect(); if (raf) cancelAnimationFrame(raf); };
  }, [box, n]);
  if (!marks.length) return null;
  const go = (el: HTMLElement) => { box.current?.scrollTo({ top: Math.max(0, el.offsetTop - 12), behavior: 'smooth' }); el.classList.remove('flash-hl'); void el.offsetWidth; el.classList.add('flash-hl'); setTip(null); };
  return (
    <div className="umarks" ref={rail} aria-label="Your messages" onPointerLeave={() => setTip(null)}>
      {marks.map((m, i) => <button key={i} type="button" className={`umark${m.on ? ' on' : ''}`} style={{ top: m.y }} aria-label={`Your message ${i + 1}: ${m.text.slice(0, 80)}`}
        onPointerEnter={() => setTip({ y: m.y, text: m.text.length > 280 ? `${m.text.slice(0, 280)}…` : m.text })} onFocus={() => setTip({ y: m.y, text: m.text })} onBlur={() => setTip(null)} onClick={() => go(m.el)} />)}
      {tip ? <div className="umark-tip" style={{ top: Math.max(0, tip.y - 14) }}>{tip.text}</div> : null}
    </div>
  );
}

/** The messages and the composer, in the page or the dock. The messages stay scrolled to the newest while Flash adds
 *  to them (S.fl.stick), else where you left them. */
function Convo({ shell, where }: { shell: Shell; where: 'page' | 'dock' }) {
  const { S } = shell;
  const fl = S.fl;
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const first = useRef(true);
  // Which agent CLI runs Flash: on Codex and Antigravity, working chats have no Allow / Deny cards, so only "Allow everything" works.
  const [agent, setAgent] = useState('');
  const working = !!shell.workTask();
  useEffect(() => { if (working && !agent) api.agents().then((a) => setAgent(a.agent?.id ?? 'claude')).catch(() => {}); }, [working, agent]);
  useLayoutEffect(() => {
    const el = box.current!;
    if (first.current || fl.stick) el.scrollTop = el.scrollHeight;
    first.current = false;
    // The draft is the dashboard's (it's kept as you type); after sending it's empty again.
    if (input.current && !fl.draft && input.current.value) { input.current.value = ''; grow(input.current); }
  });
  const prof = shell.profChat();
  const ph = where === 'page' && prof && S.prof.phase === 'site' ? 'yourwebsite.com' : where === 'page' && prof && S.prof.phase === 'ask' ? 'Type your answer…'
    : where === 'dock' ? `Ask Flash about ${shell.pageName().split(' · ')[0]}…` : 'Ask Flash anything…';
  // A Flash task whose chat works in a folder (publishing blocked): how much Claude Code may do without asking.
  const cardsOk = !agent || agent === 'claude';
  const mode = fl.msgs[0]?.mode ?? (cardsOk ? 'auto' : 'all');
  const chips = shell.suggestions();
  const queued = S.fl.queue.map((q: any, i: number) => ({ ...q, i })).filter((q: any) => q.chat === S.chatId);
  const att: File[] = S.fl.att ?? [];
  // ↑ in an empty box brings back your earlier messages in this chat, newest first; ↓ goes forward again.
  const recall = useRef(-1);
  const mine = fl.msgs.filter((m: any) => m.from === 'you' && m.text).map((m: any) => m.text as string);
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    const el = e.currentTarget;
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); recall.current = -1; el.form?.requestSubmit(); return; }
    const atStart = el.selectionStart === 0 && el.selectionEnd === 0;
    if (e.key === 'ArrowUp' && mine.length && (!el.value || (recall.current >= 0 && atStart))) {
      e.preventDefault();
      recall.current = Math.min(mine.length - 1, recall.current + 1);
      el.value = mine[mine.length - 1 - recall.current]; grow(el); el.setSelectionRange(0, 0);
    } else if (e.key === 'ArrowDown' && recall.current >= 0 && el.selectionStart === el.value.length) {
      e.preventDefault();
      recall.current -= 1;
      el.value = recall.current >= 0 ? mine[mine.length - 1 - recall.current] : ''; grow(el);
    }
  };
  return (
    <>
      <div className="msgs-w"><div className="msgs" aria-live="polite" ref={box}>
        {fl.msgs.map((m: any, i: number) => <Message key={i} shell={shell} m={m} />)}
        {fl.typing ? (fl.live ? <Working shell={shell} /> : <div className="msg flash"><Mark size={26} className="av-flash" /><div className="m-body"><div className="bubble typing"><i /><i /><i /></div>{fl.doing ? <div className="m-doing">{fl.doing}</div> : null}</div></div>) : null}
        {queued.map((q: any, i: number) => <div key={i} className="msg you queued"><div className="m-body"><div className="bubble">{q.text}</div>
          <div className="q-meta">Sends when Flash is done · <button className="linkish" onClick={shell.on('unqueue', String(q.i))}>Remove</button></div></div></div>)}
      </div><Marks box={box} n={fl.msgs.length + queued.length} /></div>
      <div className="composer">
        {shell.workTask() ? (
          <div className="chat-mode"><span className="muted sm-t">Flash can</span>
            {MODES.map(([k, l, tip]) => {
              const off = !cardsOk && k !== 'all';
              return <button key={k} className={`cm-b${mode === k ? ' on' : ''}`} onClick={off ? undefined : shell.on('chatMode', k)} disabled={off} data-hint={off ? 'Needs Claude Code: it shows you an Allow / Deny card for each change' : tip}>{l}</button>;
            })}
            <span className="muted sm-t cm-tip">{cardsOk ? MODES.find((x) => x[0] === mode)![2] : `On ${agent === 'agy' ? 'Antigravity' : 'Codex'}, Flash works only inside your site folder with no network: nothing is pushed or published.`}</span></div>
        ) : null}
        {chips.length ? <div className="chips">{chips.map((c: string) => <button key={c} className="sugg" onClick={shell.on('say', c)}>{c}</button>)}</div> : null}
        {att.length ? <div className="att-l">{att.map((f, i) => <span key={i} className="att"><Icon name="file" size={12} />{f.name}<button onClick={shell.on('removeAtt', String(i))} aria-label={`Remove ${f.name}`}><Icon name="x" size={11} /></button></span>)}</div> : null}
        <form className="ask-f" onSubmit={shell.onForm('flash')} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); shell.attach(e.dataTransfer.files); } }}>
          <label className="att-b" title="Attach files (or drop or paste them)"><Icon name="clip" size={16} /><input type="file" multiple hidden onChange={shell.on('attachPick')} aria-label="Attach files" /></label>
          {/* Grows with what you write (up to about 8 lines, then it scrolls); Enter sends, Shift+Enter starts a new line. */}
          <textarea className="in" id={`${where}-in`} ref={input} defaultValue={fl.draft} placeholder={ph} autoComplete="off" aria-label="Message Flash" rows={1}
            onInput={(e) => { grow(e.currentTarget); recall.current = -1; }} onKeyDown={onKey}
            onPaste={(e) => { if (e.clipboardData.files.length) { e.preventDefault(); shell.attach(e.clipboardData.files); } }} />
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
            <button className="icon-btn" onClick={shell.on('copyChat')} aria-label="Copy chat" title="Copy this chat"><Icon name="copy" size={15} /></button>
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
