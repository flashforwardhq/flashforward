'use client';
// Ready for you: everything that needs the owner. Flash tasks to do together, approvals (one per task) and updates from
// Flash, and the history (approved, done with Flash, discarded), all of which can be undone. Every button goes through
// the dashboard's actions (shell.on → lib/dashboard/actions.ts), which read the text boxes by id (#edit-text, #fb-text…).
// A module's own parts (its previews and what it adds to its approvals) are HTML it draws (`Html`).
import { Icon, Mark } from '../../components/icons.tsx';
import { Html, KindIcon, Lines, ToolIcon } from '../../components/ui.tsx';
import { MakingCard } from '../../components/MakingCard.tsx';
import type { Shell } from '../../lib/use-shell.ts';
import { plural, when } from '../../lib/format.ts';
import { simpleKind, sumOf, qLabel } from '../../lib/ready.ts';

// ---------------------------------------------------------------- the words on an approval
const postWhen = (r: any) => (r.when ? String(r.when).replace(/^Goes up /, '') : 'Not planned yet: Flash gives it a day in the next few minutes');
const postFormat = (r: any) => { const n = (r.images ?? r.slides ?? []).length; return r.format === 'reel' ? `${r.seconds ? `${r.seconds}s ` : ''}Reel` : r.format === 'carousel' ? `Carousel, ${n} slides` : n === 1 ? 'Single image' : r.format || 'Post'; };
function groupApproveLabel(shell: Shell, g: any[]) {
  if (g.length === 1) return shell.approveLabel(g[0]);
  const kept = g.filter((x: any) => !shell.S.leaveOut[x.id]).length;
  return kept === g.length ? `Approve all ${g.length} pages` : `Approve ${plural(kept, 'page')}`;
}
/** One line for the list: Flash's own short version, else the first sentence of what it did. */
const fuShort = (x: any) => {
  const r = x.result ?? {};
  if (x.undone_at) return 'Undone: everything Flash changed is back as it was';
  if (r.short) return String(r.short);
  const first = String(r.did || '').split(/(?<=[.;!?])\s/)[0].replace(/[;,]$/, '');
  return first.length > 110 ? `${first.slice(0, 107)}…` : first || x.title;
};
const fromChat = (x: any) => String(x.comment).startsWith('We talked about this draft in a chat') && x.result?.asked;

// ---------------------------------------------------------------- previews
const Slides = ({ shell, i, n }: { shell: Shell; i: number; n: number }) => (
  <div className="slide-n"><button onClick={shell.on('slide', '-1')} aria-label="Previous slide"><Icon name="chevron" size={14} className="flip" /></button>
    <span>{i + 1} / {n}</span><button onClick={shell.on('slide', '1')} aria-label="Next slide"><Icon name="chevron" size={14} /></button></div>
);
/** The text, or its edit box while editing. */
const Text = ({ editing, text, rows, cls = 'caption' }: { editing: boolean; text: string; rows: number; cls?: string }) =>
  editing ? <textarea className="ta" id="edit-text" rows={rows} defaultValue={text} autoFocus /> : <div className={cls}><Lines text={text} /></div>;

/** When a post goes up: its calendar day's date and time, changeable until it's approved (Social's `slot` route, the
 *  same one the calendar uses, so the two always agree). Approved, or not on the calendar: the plain words. */
function PostWhen({ shell, r }: { shell: Shell; r: any }) {
  const soc = shell.S.mods?.social;
  const slot = r.tool === 'social' && r.slot && r.status === 'ready' ? (soc?.slots ?? []).find((s: any) => s.id === Number(r.slot)) : null;
  if (!slot) return <>{postWhen(r)}</>;
  return <span className="r-when">
    <input key={`d${slot.id}:${slot.day}`} className="in" type="date" min={soc.today} defaultValue={slot.day} onChange={shell.on('postWhen', `${slot.id}|day`)} aria-label="Day it goes up" />
    <input key={`t${slot.id}:${slot.at}`} className="in" type="time" defaultValue={slot.at} onChange={shell.on('postWhen', `${slot.id}|at`)} aria-label="Time it goes up" />
  </span>;
}

/** An item as it will go out: the module's own preview when it has one, else the core's for posts, fixes and emails. */
function Preview({ shell, r, editing = shell.S.editing }: { shell: Shell; r: any; editing?: boolean }) {
  const { S } = shell;
  const own = shell.modPreview(r);
  if (own !== null) return <Html html={own} />;
  if (r.kind === 'post' && r.images?.length) {
    const i = Math.min(S.slide, r.images.length - 1);
    const acct = shell.conn('instagram_api')?.account;
    const missing = shell.postMissing(r);
    return (
      <div className="post-ig">
        <div className="slide img">
          {r.video ? <video src={r.video} poster={r.images[0]} controls muted playsInline loop preload="metadata" aria-label={`The Reel${r.seconds ? `, ${r.seconds} seconds` : ''}`} />
            : <img src={r.images[i]} alt={`Slide ${i + 1} of ${r.images.length}`} />}
          {!r.video && r.images.length > 1 ? <Slides shell={shell} i={i} n={r.images.length} /> : null}</div>
        <div><Text editing={editing} text={r.text} rows={12} />
          <p className="muted sm-t">{shell.willAutoPost(r) && shell.igPost(r)
            ? <><Icon name="send" size={12} /> When you approve it, {shell.postTargets(r).length
              ? <>{shell.agentLabel()} posts it in Chrome to {shell.postTargets(r).map((t: string) => (t === 'instagram' ? 'Instagram' : 'X')).join(' and ')}{!shell.postTargets(r).includes('instagram') && shell.postOn(r) ? ' (and Instagram via API)' : ''}</>
              : <>FlashForward posts it on Instagram{acct ? ` (${acct})` : ''}</>} {r.slot && r.when ? `at its time (${r.when.replace(/^Goes up /, '')}), or at once if that’s passed` : 'within a minute'}.</>
            : <><Icon name="download" size={12} /> After you approve it, download the {r.video ? 'Reel' : 'slides'} and copy the caption from <a href="#/tool/social/overview">Social posts → Overview</a>, or pick a site under <b>Post with {shell.agentLabel()}</b>.{missing ? <> <Html html={missing} /></> : null}</>}</p></div>
      </div>
    );
  }
  if (r.kind === 'post' && r.platform === 'Instagram') {
    const i = Math.min(S.slide, r.slides.length - 1);
    return (
      <div className="post-ig">
        <div className="slide"><div className="slide-k">{shell.bizName()}</div><div className="slide-t">{r.slides[i]}</div><Slides shell={shell} i={i} n={r.slides.length} /></div>
        <div><Text editing={editing} text={r.text} rows={10} /></div>
      </div>
    );
  }
  if (r.kind === 'post') {
    return <div className="post-li"><Text editing={editing} text={r.text} rows={10} /><div className="li-card"><span>{r.card.kicker}</span><b><Lines text={r.card.line} /></b></div></div>;
  }
  if (r.kind === 'fix') {
    return (
      <>
        <p className="lead">{r.summary}</p>
        <div className="page-url"><Icon name="globe" size={13} /> {S.business?.site ?? ''}{r.page}</div>
        <div className="changes">{r.changes.map((c: any, i: number) => (
          <div key={i} className="change"><div className="ch-f">{c.field}</div>
            <div className="ch-b"><span>Now</span>{c.before}</div>
            <div className="ch-a"><span>After</span>{editing ? <textarea className="ta" id={`edit-c${i}`} rows={2} defaultValue={c.after} autoFocus={i === 0} /> : c.after}</div></div>
        ))}</div>
      </>
    );
  }
  if (r.kind === 'email') {
    return (
      <div className="mail">
        <div className="mail-h"><div><span>To</span>{r.audience}</div><div><span>Subject</span><b>{r.subject}</b></div></div>
        <Text editing={editing} text={r.text} rows={14} cls="mail-b" />
      </div>
    );
  }
  return <p className="lead">{r.summary}</p>;
}

const Why = ({ list }: { list: any[] }) => <>{list.map((w: any, i: number) => <div key={i} className="why-r"><b>{w.label}</b><div>{w.detail}{w.src ? <span>{w.src}</span> : null}</div></div>)}</>;

// ---------------------------------------------------------------- updates from Flash
/** What Flash would also do after looking into it (app 1.7.0): nothing runs before the owner presses Yes. */
function FuOffer({ shell, x }: { shell: Shell; x: any }) {
  const o = x.result?.offer;
  if (!o?.actions?.length || x.undone_at) return null;
  if (o.state !== 'open' && o.state !== 'running') return <p className="muted sm-t"><Icon name={o.state === 'done' ? 'check' : 'x'} size={12} /> {o.state === 'done' ? (o.text || 'Done, as you said.') : 'You said no to the rest: nothing else changed.'}</p>;
  return (
    <div className="fu-q"><b>I’d also like to:</b>
      <ul className="fu-acts">{o.actions.map((a: any, i: number) => <li key={i}><Icon name="arrow" size={12} /> {a.text}</li>)}</ul>
      <div className="row"><button className="btn sm primary" disabled={o.state === 'running'} onClick={shell.on('fuOffer', `${x.id}:1`)}><Icon name="check" size={13} /> Yes, do it</button>
        <button className="btn sm" disabled={o.state === 'running'} onClick={shell.on('fuOffer', `${x.id}:0`)}>No thanks</button></div></div>
  );
}
const offerOpen = (x: any) => !x.undone_at && x.result?.offer?.state === 'open';

/** Flash's question on an update, with its choices. */
function FuQuestion({ shell, x, qn }: { shell: Shell; x: any; qn: any }) {
  return (
    <div className="fu-q"><b>{qn.q}</b>{qn.recommend ? <p><b>My suggestion:</b> {qn.recommend}</p> : null}
      <div className="row">{(qn.choices ?? []).map((c: string, i: number) => <button key={i} className={`btn sm${i === 0 ? ' primary' : ''}`} onClick={shell.on('fuChoose', `${x.id}:${i}`)}>{c}</button>)}</div></div>
  );
}
function FuReply({ shell, x, label, placeholder }: { shell: Shell; x: any; label?: string; placeholder?: string }) {
  return (
    <div className="fb-form">{label ? <label htmlFor={`fu-text-${x.id}`}><b>{label}</b></label> : null}
      <textarea className="ta" id={`fu-text-${x.id}`} rows={label ? 2 : 3} placeholder={placeholder} autoFocus />
      <div className="fb-row"><button className="btn primary sm" onClick={shell.on('fuSend', x.id)}><Icon name="send" size={13} /> Send to Flash</button><button className="btn sm ghost" onClick={shell.on('fuReply', '0')}>Cancel</button></div></div>
  );
}

/** An update in To approve: what Flash did, why, its question if any; Got it / Reply / Undo; See details opens the drawer. */
function UpdatePanel({ shell, x, queue, pos }: { shell: Shell; x: any; queue: React.ReactNode; pos: string }) {
  const r = x.result ?? {}, qn = !x.undone_at && r.question?.q ? r.question : null;
  const canUndo = !x.undone_at && (r.actions ?? []).some((a: any) => a.undo);
  const why = String(r.checked || '').split(/(?<=[.!?])\s/)[0];
  const said = String(x.comment);
  return (
    <div className="ready">
      <nav className="queue" aria-label="Items to review">{queue}</nav>
      <article className="card item">
        <div className="item-h"><span className="chip fu-chip"><Mark size={12} /> Update from Flash</span>{x.tool ? <span className={`chip c-${shell.toolMeta(x.tool).color}`}>{shell.toolMeta(x.tool).name}</span> : null}<span className="muted">{x.title}</span><span className="grow" /><span className="muted sm-t">{pos}</span></div>
        <h2 className="item-t">{fuShort(x)}</h2>
        {fromChat(x) ? <><p className="r-lbl">You asked</p><p className="r-why">{r.asked}</p></>
          : <><p className="r-lbl">You said</p><p className="r-why">“{said.slice(0, 240)}{said.length > 240 ? '…' : ''}”</p></>}
        {why ? <><p className="r-lbl">Why</p><p className="r-why">{why}</p></> : null}
        {qn ? <FuQuestion shell={shell} x={x} qn={qn} /> : null}
        <FuOffer shell={shell} x={x} />
        <button className="r-link" onClick={shell.on('fuOpen', x.id)}>See details <Icon name="arrow" size={13} /></button>
        {shell.S.fuReply === x.id ? <FuReply shell={shell} x={x} label={qn ? 'Your answer' : 'What should Flash do instead?'} /> : null}
        <div className="actions">{qn || offerOpen(x) ? null : <button className="btn primary" onClick={shell.on('fuSeen', x.id)}><Icon name="check" size={15} /> Got it</button>}
          <button className="btn" onClick={shell.on('fuReply', x.id)}><Icon name="message" size={15} /> {qn ? 'Answer in your words' : 'Reply'}</button>
          {canUndo ? <button className="btn ghost danger" onClick={shell.on('fuUndo', x.id)}><Icon name="refresh" size={15} /> Undo</button> : null}
          {qn ? <><span className="grow" /><button className="btn ghost" onClick={shell.on('fuSeen', x.id)}>Not now</button></> : null}</div>
      </article>
    </div>
  );
}

/** The right drawer for one update: what you said, what Flash checked and did, what changed, its question, Reply and Undo. */
function FuDrawer({ shell }: { shell: Shell }) {
  const { S } = shell;
  const x = S.fuOpen ? S.followups.find((f: any) => f.id === S.fuOpen) : null;
  if (!x) return null;
  const r = x.result ?? {}, qn = r.question, acts = (r.actions ?? []) as any[];
  const canUndo = !x.undone_at && acts.some((a: any) => a.undo);
  const Sec = ({ k, v }: { k: string; v: string }) => (v ? <><p className="r-lbl">{k}</p><p className="r-why">{v}</p></> : null);
  return (
    <>
      <div className="dr-back rd-back" onClick={shell.on('fuClose')} />
      <aside className="rdr" role="dialog" aria-modal="true" aria-labelledby="fu-t">
        <div className="rd-h"><div className="grow"><span className="muted sm-t">Update from Flash · {when(x.done_at ?? x.created_at)}</span><h2 id="fu-t">{x.title}</h2></div><button className="icon-btn" onClick={shell.on('fuClose')} aria-label="Close" autoFocus><Icon name="x" size={14} /></button></div>
        <div className="rd-b">
          {x.source === 'note' ? null : fromChat(x) ? <Sec k="You asked" v={r.asked} /> : <Sec k="You said" v={`“${x.comment}”`} />}
          <Sec k="What I checked" v={r.checked} /><Sec k={x.status === 'failed' ? 'What happened' : 'What I did'} v={r.did} />
          {acts.length ? <><p className="r-lbl">What changed</p><ul className="fu-acts">{acts.map((a: any, i: number) => <li key={i} className={a.failed ? 'bad' : ''}><Icon name={a.failed ? 'alert' : 'check'} size={12} /> {a.did}</li>)}</ul></> : null}
          {x.undone_at ? <p className="muted sm-t"><Icon name="refresh" size={12} /> You undid this. Everything Flash changed is back as it was.</p> : null}
          {qn?.q && !x.undone_at ? <FuQuestion shell={shell} x={x} qn={qn} /> : null}
          <FuOffer shell={shell} x={x} />
          {S.fuReply === x.id ? <FuReply shell={shell} x={x} placeholder={qn?.q ? 'Answer in your own words, or ask Flash something first' : 'Tell Flash what you’d like instead'} /> : null}
        </div>
        <div className="rd-f">
          {acts.filter((a: any) => a.link).map((a: any, i: number) => <a key={i} className="btn sm ghost" href={a.link.href}>{a.link.label} <Icon name="arrow" size={12} /></a>)}
          <button className="btn sm" onClick={shell.on('fuReply', x.id)}><Icon name="message" size={13} /> Reply</button>
          {canUndo ? <button className="btn sm ghost" onClick={shell.on('fuUndo', x.id)}><Icon name="refresh" size={13} /> Undo</button> : null}
          <span className="grow" /><button className="btn sm primary" onClick={shell.on('fuSeen', x.id)}><Icon name="check" size={13} /> Got it</button></div>
      </aside>
    </>
  );
}

// ---------------------------------------------------------------- an approval
/** Ask for edits / Discard open a small form: what to change, or why and what Flash should do next. */
function FeedbackForm({ shell, r, g, canEdit }: { shell: Shell; r: any; g: any[]; canEdit: boolean }) {
  const { S } = shell;
  const all = g.length > 1 ? ` all ${g.length} pages` : '';
  if (S.fb === 'edit') {
    return (
      <div className="fb-form"><label htmlFor="fb-text"><b>What should Flash change?</b></label>
        <textarea className="ta" id="fb-text" rows={3} autoFocus placeholder="e.g. Keep the title shorter, don’t mention prices, use “AI companion” not “girlfriend”" />
        <div className="fb-row"><button className="btn primary sm" onClick={shell.on('fbSend')}><Icon name="send" size={13} /> Send to Flash</button><button className="btn sm ghost" onClick={shell.on('fbOpen', '')}>Cancel</button>
          <span className="grow" />{canEdit ? <button className="btn sm ghost" onClick={shell.on('edit')}>Or edit it yourself</button> : null}</div></div>
    );
  }
  return (
    <div className="fb-form"><label htmlFor="fb-text"><b>Why discard{all}?</b> <span className="muted sm-t">Flash learns from this.</span></label>
      <textarea className="ta" id="fb-text" rows={2} autoFocus placeholder="e.g. Wrong facts, not our tone, we don’t want this page changed" />
      {r.redo ? <div className="fb-next"><b>What should Flash do next?</b>
        {[['redo', 'Redo it differently'], ['skip', 'Leave it, move on'], ['later', 'Not now, try next week']].map(([v, l], i) => <label key={v}><input type="radio" name="fb-next" value={v} defaultChecked={i === 1} /> {l}</label>)}</div> : null}
      <div className="fb-row"><button className="btn danger sm" onClick={shell.on('fbSend')}><Icon name="x" size={13} /> Discard{all}</button><button className="btn sm ghost" onClick={shell.on('fbOpen', '')}>Cancel</button></div></div>
  );
}

/** What Flash found when it looked into this (app 1.5.0): written on the approval it came back with. */
function FlashNote({ n }: { n: any }) {
  if (!n) return null;
  return (
    <div className="r-back">
      <p className="r-back-h"><Mark size={14} /> {n.ok === false ? 'Flash couldn’t finish looking into it' : n.kept ? 'Flash looked into it and still recommends this' : 'Flash looked into it'}</p>
      {n.checked ? <p><b>What it checked:</b> {n.checked}</p> : null}
      {n.kept ? <p><b>Why it still recommends this:</b> {n.kept}</p> : n.did ? <p><b>What it did:</b> {n.did}</p> : null}
      {n.question ? <p><b>It asks:</b> {n.question}</p> : null}
      {n.offer?.length ? <p><b>It would also like to:</b> {n.offer.join('; ')}. Say yes or no in its chat, or in Updates from Flash.</p> : null}
    </div>
  );
}

function QueueItem({ shell, x, on }: { shell: Shell; x: any; on: boolean }) {
  const gx = shell.groupOf(x);
  const simple = simpleKind(x);
  return <a className={`q-item ${on ? 'on' : ''}`} href={`#/ready/${x.id}`}><ToolIcon shell={shell} id={x.tool} /><div className="grow"><span>{simple ? qLabel(gx) : x.label}</span><b>{simple ? sumOf(gx).headline : x.title}</b></div></a>;
}

function PostWithAgent({ shell, r }: { shell: Shell; r: any }) {
  const agent = shell.agentLabel();
  const targets = shell.postTargets(r);
  const open = shell.S.shareOpen === r.id;
  const apiIg = shell.postOn(r) && !targets.includes('instagram');
  const btnCls = `btn sm${open ? ' on' : ''}`;
  return (
    <div className="pw-wrap">
      <div className="pw-inline">
        {targets.map((t: string) => (
          <button key={t} type="button" className="pw-chip" onClick={shell.on('togglePostTarget', `${r.id}|${t}`)} title={`Remove ${t === 'instagram' ? 'Instagram' : 'X'}`}>
            <Icon name={t === 'instagram' ? 'instagram' : 'xBrand'} size={12} /> {t === 'instagram' ? 'Instagram' : 'X'} <Icon name="x" size={11} />
          </button>
        ))}
        {apiIg ? <span className="pw-chip muted-chip">Instagram (API)</span> : null}
        {!targets.length && !apiIg ? <span className="muted sm-t">Manual (download &amp; copy)</span> : null}
        <button type="button" className={btnCls} onClick={shell.on('togglePostPicker', r.id)} aria-expanded={open} title={`Choose sites to post to with ${agent} in Chrome`}>
          <Mark size={13} /> Post with {agent} <Icon name="chevron" size={11} className={open ? 'pw-up' : 'pw-down'} />
        </button>
      </div>
      {open ? (
        <div className="pw-pop" role="group" aria-label={`Choose where ${agent} posts this`}>
          <div className="pw-pop-h">
            <b>Post with {agent} in Chrome</b>
            <button type="button" className="icon-btn" onClick={shell.on('togglePostPicker', r.id)} aria-label="Close"><Icon name="x" size={13} /></button>
          </div>
          <div className="pw-opts">
            {([['instagram', 'Instagram', 'instagram'], ['x', 'X', 'xBrand']] as const).map(([id, name, icName]) => {
              const on = targets.includes(id);
              return (
                <button key={id} type="button" className={`pw-opt${on ? ' on' : ''}`} aria-pressed={on} onClick={shell.on('togglePostTarget', `${r.id}|${id}`)}>
                  <span className="pw-chk">{on ? <Icon name="check" size={12} /> : null}</span>
                  <Icon name={icName} size={14} />
                  <span>{name}</span>
                </button>
              );
            })}
          </div>
          {!shell.agentReady() ? <p className="muted sm-t">Connect Chrome in <a href="#/agent">Settings → Agent and Chrome</a> before it posts.</p> : null}
          <p className="muted sm-t">Saved on this post. Tap <b>{shell.approveLabel(r)}</b> when ready.</p>
        </div>
      ) : null}
    </div>
  );
}

function Review({ shell }: { shell: Shell }) {
  const { S } = shell;
  // Flash's updates sit first in the list, then the approvals (one per task).
  const ups = shell.fuNew(), fx = shell.fuSel();
  const upQueue = ups.map((u: any) => <a key={`fu-${u.id}`} className={`q-item ${fx?.id === u.id ? 'on' : ''}`} href={`#/ready/fu-${u.id}`}><span className="mi fu-mi"><Mark size={14} /></span><div className="grow"><span>Update from Flash</span><b>{fuShort(u)}</b></div></a>);
  const total = shell.toApprove();
  const heads = shell.groupHeads();
  if (fx || !heads.length) {
    const x = fx ?? ups[0];
    return <UpdatePanel shell={shell} x={x} pos={`${ups.indexOf(x) + 1} of ${total}`} queue={<>{upQueue}{heads.map((h: any) => <QueueItem key={h.id} shell={shell} x={h} on={false} />)}</>} />;
  }
  const r = shell.current();
  const g = shell.groupOf(r);
  const idx = heads.findIndex((x: any) => shell.gkey(x) === shell.gkey(r));
  const simple = simpleKind(r);
  const t = shell.tool(r.tool);
  const mod = shell.modReview(r);
  const canEdit = !(r.kind === 'question' || r.noEdit || mod?.noEdit);
  const editing = S.editing && !simple;
  const busy = !!mod?.busy;
  const lockActions = S.editing || busy;

  let body: React.ReactNode, title: string, thumb: React.ReactNode = null;
  if (simple) {
    const s = sumOf(g);
    title = s.headline;
    const check = s.check ? <div className="r-check"><Icon name="alert" size={14} /><span><b>Check first:</b> {s.check}</span></div> : null;
    if (r.kind === 'post') {
      const imgs = r.images ?? [];
      thumb = imgs[0] ? (
        <button className={`r-thumb${r.video ? ' is-reel' : ''}`} onClick={shell.on('rdShow')} aria-label="See the whole post"><img src={imgs[0]} alt={r.video ? 'Reel preview' : 'First slide'} />
          {r.video ? <span className="r-play"><Icon name="play" size={12} /> {r.seconds ? `${r.seconds}s` : 'Reel'}</span> : null}
          <span>{r.video ? 'Watch & edit' : imgs.length > 1 ? `1 of ${imgs.length} · See all` : 'See post & edit'}</span></button>
      ) : null;
      body = <>
        <dl className="r-ww">
          <dt>When</dt><dd><PostWhen shell={shell} r={r} /></dd>
          <dt>Format</dt><dd>{postFormat(r)}</dd>
          <dt>Post to</dt><dd><PostWithAgent shell={shell} r={r} /></dd>
        </dl>
        {s.why ? <><p className="r-lbl">Why this post</p><p className="r-why">{s.why}</p></> : null}{check}
        <button className="r-link" onClick={shell.on('rdShow')}>{r.video ? 'Watch Reel, edit or change style' : 'See all slides, edit or change style'} <Icon name="arrow" size={13} /></button>
      </>;
    } else {
      body = <>
        {s.what.length ? <><p className="r-lbl">What changes</p><ul className="r-what">{s.what.map((w, i) => <li key={i}>{w}</li>)}</ul></> : null}
        <button className="r-link" onClick={shell.on('rdShow')}>{g.every((x: any) => x.changes?.length && x.changes.every((ch: any) => ch.create)) ? 'See the details' : 'See exact changes'} <Icon name="arrow" size={13} /></button>
        {s.why ? <><p className="r-lbl">Why</p><p className="r-why">{s.why}</p></> : null}{check}
      </>;
    }
  } else { title = String(r.title ?? ''); body = <div className="item-b"><Preview shell={shell} r={r} /></div>; }

  return (
    <div className="ready">
      <nav className="queue" aria-label="Items to review">{upQueue}{heads.map((x: any) => <QueueItem key={x.id} shell={shell} x={x} on={shell.gkey(x) === shell.gkey(r)} />)}</nav>
      <article className="card item">
        <div className="item-h"><span className={`chip c-${t?.color ?? 'gray'}`}>{t?.name ?? r.tool}</span><span className="muted">{simple ? qLabel(g) : `${r.label}${r.format ? ` · ${r.format}` : ''}`}</span><span className="grow" /><span className="muted sm-t">{ups.length + idx + 1} of {total}</span></div>
        {thumb}<h2 className="item-t">{title}</h2>
        <FlashNote n={r.flash_note} />
        {!simple && r.when ? <div className="item-when"><Icon name="clock" size={13} /> {r.when}</div> : null}
        {body}
        {g.filter((x: any) => x.warn).map((x: any) => <div key={x.id} className="warn"><Icon name="alert" size={15} /><span>{g.length > 1 && x.page ? <b>{x.page}: </b> : null}{x.warn}</span></div>)}
        {busy ? <div className="rv-busy"><span className="fu-spin" /><span>{mod?.busyLabel || 'Editing post… Approve and Discard stay paused until it finishes.'}</span></div> : null}
        <div className="actions">{editing
          ? <><button className="btn primary" disabled={busy} onClick={shell.on('saveEdit')}><Icon name="check" size={15} /> {busy ? 'Saving…' : 'Save'}</button><button className="btn" disabled={busy} onClick={shell.on('cancelEdit')}>Cancel</button></>
          : <><button className="btn primary" disabled={lockActions} onClick={shell.on('approve')}><Icon name="check" size={15} /> {busy ? 'Editing…' : simple ? groupApproveLabel(shell, g) : shell.approveLabel(r)}</button>
            {canEdit ? <button className="btn edit-btn" disabled={lockActions} onClick={shell.on('edit')}><Icon name="edit" size={15} /> {r.kind === 'post' ? 'Edit post' : 'Edit'}</button> : null}
            {r.redo ? <button className={`btn${S.fb === 'edit' ? ' on' : ''}`} disabled={lockActions} onClick={shell.on('fbOpen', 'edit')}><Icon name="sparkle" size={15} /> Ask for edits</button> : null}
            <button className={`btn ghost danger${S.fb === 'discard' ? ' on' : ''}`} disabled={lockActions} onClick={shell.on('fbOpen', 'discard')}><Icon name="x" size={15} /> Discard</button>
            <span className="grow" /><button className="btn ghost" onClick={shell.on('askItem')}><Mark size={15} /> Ask Flash</button></>}</div>
        {simple ? null : <Html html={mod?.html ?? ''} />}
        {editing || lockActions || !S.fb ? null : <FeedbackForm shell={shell} r={r} g={g} canEdit={canEdit} />}
        {!simple && r.why ? <details className="why"><summary><Icon name="sparkle" size={14} /> Why this?</summary><Why list={r.why} /></details> : null}
      </article>
    </div>
  );
}

/** The right drawer: every page of the task with its exact changes (tick a page to leave it out, edit one), or the
 *  whole post with the module's own controls; and the reasons the module recorded. */
function ReadyDrawer({ shell }: { shell: Shell }) {
  const { S } = shell;
  if (!S.drawer || !shell.readyItems().length) return null;
  const r = shell.current();
  if (!simpleKind(r)) return null;
  const g = shell.groupOf(r), s = sumOf(g);
  const mod = shell.modReview(r);
  const canEdit = !(r.kind === 'question' || r.noEdit || mod?.noEdit);
  const busy = !!mod?.busy;
  const lockActions = S.editing || busy;
  const reasons = (x: any) => (Array.isArray(x.why) ? x.why : []).filter((w: any) => !(x.changes ?? []).some((c: any) => c.why === w.detail));
  const WhyList = ({ list }: { list: any[] }) => (list.length ? <div className="rd-why"><Why list={list} /></div> : null);
  let body: React.ReactNode;
  if (r.kind === 'fix') {
    body = <>
      <p className="rd-l">{g.length > 1 ? `${g.length} pages · untick one to leave it out` : 'The page'}</p>
      {g.map((p: any, i: number) => {
        const ed = S.editing && p.id === S.sel;
        const open = ed || (S.rdOpen[p.id] ?? i === 0), out = !!S.leaveOut[p.id];
        // The module's page preview draws its edit boxes while this page is the one being edited.
        const was = S.editing; S.editing = ed;
        const own = shell.modPreview(p, 'fixPage');
        const inner = own !== null ? <Html html={own} /> : <Preview shell={shell} r={p} editing={ed} />;
        S.editing = was;
        return (
          <div key={p.id} className={`rd-pg${open ? ' open' : ''}${out ? ' out' : ''}`}>
            <div className="rd-pg-h">{g.length > 1 ? <input type="checkbox" key={String(out)} onClick={shell.on('rdTick', p.id)} defaultChecked={!out} aria-label={`Include ${p.page ?? ''}`} /> : null}
              <button className="rd-pg-n" onClick={shell.on('rdOpen', p.id)} aria-expanded={open}><b>{p.page || p.title}</b><span>{p.format ?? ''}</span></button><Icon name="chevron" size={13} className="rd-chev" /></div>
            <div className="rd-pg-b">{inner}
              <div className="rd-pg-a">{ed ? <><button className="btn primary sm" onClick={shell.on('saveEdit')}><Icon name="check" size={13} /> Save</button><button className="btn sm ghost" onClick={shell.on('cancelEdit')}>Cancel</button></>
                : p.noEdit ? null : <button className="btn sm ghost" onClick={shell.on('rdEdit', p.id)}><Icon name="edit" size={13} /> Edit</button>}</div></div>
          </div>
        );
      })}
      <WhyList list={reasons(g[0])} />
    </>;
  } else {
    body = <>
      <Preview shell={shell} r={r} />
      {!S.editing && r.kind === 'post' ? <div className="rd-post-to"><span className="rd-l">Post to</span><PostWithAgent shell={shell} r={r} /></div> : null}
      <Html html={mod?.html ?? ''} />
      {Array.isArray(r.why) && r.why.length ? <><p className="rd-l">How Flash made it</p><WhyList list={r.why} /></> : null}
    </>;
  }
  return (
    <>
      <div className="dr-back rd-back" onClick={shell.on('rdClose')} />
      <aside className="rdr" role="dialog" aria-modal="true" aria-labelledby="rd-t">
        <div className="rd-h"><div className="grow"><span className="muted sm-t">{qLabel(g)}</span><h2 id="rd-t">{s.headline}</h2></div><button className="icon-btn" onClick={shell.on('rdClose')} aria-label="Close" autoFocus><Icon name="x" size={14} /></button></div>
        <div className="rd-b">{body}</div>
        <div className="rd-f">{S.editing && r.kind !== 'fix'
          ? <><button className="btn primary" disabled={busy} onClick={shell.on('saveEdit')}><Icon name="check" size={14} /> {busy ? 'Saving…' : 'Save & redraw'}</button><button className="btn ghost" disabled={busy} onClick={shell.on('cancelEdit')}>Cancel</button></>
          : <><button className="btn ghost" onClick={shell.on('askItem')}><Mark size={15} /> Ask Flash</button><span className="grow" />{canEdit && r.kind !== 'fix' ? <button className="btn edit-btn" disabled={lockActions} onClick={shell.on('rdEdit', r.id)}><Icon name="edit" size={14} /> Edit post</button> : null}<button className="btn ghost danger" disabled={lockActions} onClick={shell.on('rdDiscard')}><Icon name="x" size={14} /> Discard{g.length > 1 ? ' all' : ''}</button>
            <button className="btn primary" disabled={lockActions} onClick={shell.on('approve')}><Icon name="check" size={14} /> {busy ? 'Editing…' : groupApproveLabel(shell, g)}</button></>}</div>
      </aside>
    </>
  );
}

// ---------------------------------------------------------------- the page
function SecHead({ cls, icon, title, n, desc }: { cls: string; icon: React.ReactNode; title: string; n?: number; desc: string }) {
  return <div className="r-sec-h"><span className={`r-ic ${cls}`}>{icon}</span><div className="grow"><h2>{title}{n !== undefined ? <> <span className="r-n">{n}</span></> : null}</h2><p>{desc}</p></div></div>;
}

function Col({ title, icon, list, empty, row }: { title: string; icon: string; list: any[]; empty: string; row: (r: any) => React.ReactNode }) {
  return (
    <section className="card oc-col">
      <div className="oc-h"><Icon name={icon} size={15} /><h3>{title}</h3><span className="count soft">{list.length}</span></div>
      {list.length ? list.map((r) => <div key={r.id} className="oc-row">{row(r)}</div>) : <p className="oc-empty">{empty}</p>}
    </section>
  );
}
const strip = (s: string) => String(s).replace(/<[^>]+>/g, '');

/** Where an approved Social post is now: its results, its day on the Calendar, or the slides to download. */
function PostLink({ r }: { r: any }) {
  if (r.tool !== 'social' || r.kind !== 'post') return null;
  if (r.status === 'posted') return <a className="btn sm ghost" href="#/tool/social/results" title="See results"><Icon name="chart" size={13} /></a>;
  if (r.status === 'scheduled') return <a className="btn sm ghost" href="#/tool/social/calendar" title="Scheduled on Calendar"><Icon name="calendar" size={13} /></a>;
  return <a className="btn sm ghost" href="#/tool/social/overview" title="Download slides and copy caption"><Icon name="download" size={13} /></a>;
}

export function Ready({ shell }: { shell: Shell }) {
  const { S, D } = shell;
  const f = S.rfilter;
  const tasks = shell.openTasks();
  const open = tasks.filter((t: any) => f === 'all' || f === t.kind);
  const n = shell.needsYou();
  const approve = shell.toApprove();
  // Approvals being made right now (Social's posts…): tiles with a loader above the ones ready to review.
  const making = shell.making();
  const showApprove = (f === 'all' || f === 'approve') && (approve > 0 || making.length > 0);
  const counts: [string, number][] = [['all', n], ['approve', approve], ...(['fix', 'reply', 'answer', 'do', 'decide'] as const).map((k) => [k, tasks.filter((t: any) => t.kind === k).length] as [string, number])];
  const done = S.tasks.filter((t: any) => t.status === 'done' && !t.discarded_at);
  // Moved to later from a chat: out of Ready for you until their day; "Bring back now" any time.
  const later = [...shell.laterTasks().map((t: any) => ({ what: 'tasks', id: t.id, title: t.title, label: D.KINDS[t.kind]?.label ?? 'Task', later: t.later, kind: t.kind, tool: shell.taskTool(t) })),
    ...(S.laterItems ?? []).filter((r: any) => shell.toolOn(r.tool)).map((r: any) => ({ what: 'items', id: r.id, title: r.sum?.headline || r.title, label: r.label ?? r.kind, later: r.later, tool: r.tool }))]
    .sort((a, b) => String(a.later).localeCompare(String(b.later)));
  const withFlash = shell.busyFollowUps();
  const checking = S.checking ?? [];
  const discarded = [...S.discarded, ...S.tasks.filter((t: any) => t.status === 'done' && t.discarded_at).map((t: any) => ({ ...t, task: true, at: t.discarded_at }))]
    .sort((a: any, b: any) => String(b.at ?? '').localeCompare(String(a.at ?? '')));

  return (
    <main className="content">
      <div className="page wide">
        <div className="page-h"><h1>Ready for you</h1><p>Everything that needs you: finished work to approve, and tasks to do together with Flash. You can change your mind any time.</p></div>
        <div className="mk-cats r-chips">{counts.filter(([k, c]) => k === 'all' || c).map(([k, c]) => (
          <button key={k} className={`mk-cat ${f === k ? 'on' : ''}`} onClick={shell.on('rfilter', k)}>{k === 'all' ? 'All' : D.KINDS[k].label} <span>{c}</span></button>
        ))}</div>

        {!n && !making.length ? <div className="card done-all compact"><Icon name="check" size={24} /><div><h2>All done for now</h2><p>Nothing needs you. You can still change your mind below.</p></div></div> : null}

        {showApprove ? (
          <section className="r-sec r-approve">
            <SecHead cls="ic-ok" icon={<Icon name="check" size={17} />} title="To approve" n={approve} desc="Finished work and updates from Flash. Nothing goes out without your yes." />
            {making.length ? <div className="r-making"><p className="r-lbl">Being made now</p><MakingCard shell={shell} runs={making} /></div> : null}
            {approve > 0 ? <Review shell={shell} /> : null}
          </section>
        ) : null}

        {open.length ? (
          <section className="r-sec r-tasks">
            <SecHead cls="ic-flash" icon={<Mark size={18} />} title="Do these with Flash" n={open.length} desc="Tasks that need your input. Tap one and Flash walks you through it in a chat." />
            <div className="t-grid">{open.map((t: any) => {
              const m = shell.toolMeta(shell.taskTool(t));
              return (
                <a key={t.id} className="card t-card" href={`#/task/${t.id}`}>
                  <div className="t-top"><KindIcon kind={t.kind} /><span className={`k-l t-${D.KINDS[t.kind].color}`}>{D.KINDS[t.kind].label}</span><span className={`chip c-${m.color}`}>{m.name}</span><span className="grow" />{t.mins ? <span className="muted sm-t"><Icon name="clock" size={12} /> {t.mins} min</span> : null}</div>
                  <b>{t.title}</b>{t.sub ? <span className="t-sub">{t.sub}</span> : null}
                  {t.unblocks ? <span className="t-unb"><Icon name="arrow" size={12} /> {t.unblocks}</span> : null}
                  {t.flash_note ? <span className="t-back"><Mark size={12} /> {t.flash_note.check
                    ? (t.flash_note.ok ? 'Flash checked: it works' : `Flash checked: not yet · ${String(t.flash_note.saw ?? '').slice(0, 80)}`)
                    : t.flash_note.ok ? 'Flash looked into it · see what it found' : 'Flash couldn’t finish looking into it'}</span> : null}
                  <span className="t-go"><Mark size={16} /> {t.status === 'doing' ? `Continue with Flash${t.steps ? ` · ${t.step} of ${t.steps}` : ''}` : 'Start with Flash'} <Icon name="chevron" size={14} /></span></a>
              );
            })}</div>
          </section>
        ) : null}

        {!open.length && !showApprove && n ? <p className="muted">Nothing of this kind right now.</p> : null}

        {withFlash.length || checking.length ? (
          <section className="r-sec r-withflash">
            <SecHead cls="ic-flash" icon={<Mark size={18} />} title="With Flash" n={withFlash.length + checking.length} desc="Flash is working on what you asked. Each comes back to Ready for you by itself with what it found." />
            <div className="card oc-list">{checking.map((c: any) => (
              <div key={`check-${c.run}`} className="oc-row">
                <span className="fu-spin" />
                <div className="grow"><b>Checking “{c.title}”</b><span>You said it’s done. If the check passes, it closes by itself.</span></div>
                {c.chat ? <a className="btn sm" href={`#/flash/${c.chat}`}>Open chat</a> : null}
                <button className="btn sm ghost" onClick={shell.on('stopNow', c.run)}>Stop</button></div>
            ))}{withFlash.map((f: any) => (
              <div key={f.id} className="oc-row">
                <span className="fu-spin" />
                <div className="grow"><b>{f.title}</b><span>You said: “{String(f.comment ?? '').slice(0, 140)}”</span></div>
                {f.via?.chat ? <a className="btn sm" href={`#/flash/${f.via.chat}`}>Open chat</a> : null}
                {f.run_id ? <button className="btn sm ghost" onClick={shell.on('stopNow', f.run_id)}>Stop</button> : null}</div>
            ))}</div>
          </section>
        ) : null}

        {later.length ? (
          <section className="r-sec r-later">
            <SecHead cls="ic-hist" icon={<Icon name="clock" size={17} />} title="Later" n={later.length} desc="Moved to a later day. Each comes back here by itself on its day." />
            <div className="card oc-list">{later.map((x: any) => (
              <div key={`${x.what}-${x.id}`} className="oc-row">
                {x.what === 'tasks' ? <KindIcon kind={x.kind} size={14} /> : <ToolIcon shell={shell} id={x.tool} />}
                <div className="grow"><b>{x.title}</b><span>{shell.toolMeta(x.tool).name} · {x.label} · comes back {shell.dayName(new Date(x.later).toLocaleDateString('en-CA'))}</span></div>
                <button className="btn sm" onClick={shell.on('laterBack', `${x.what}|${x.id}`)}>Bring back now</button></div>
            ))}</div>
          </section>
        ) : null}

        <section className="r-sec r-hist">
          <SecHead cls="ic-hist" icon={<Icon name="clock" size={17} />} title="History" desc="Everything you’ve approved, finished with Flash or discarded. All of it can be undone." />
          <div className="oc-cols three">
            <Col title="Approved" icon="check" list={S.approved} empty="Things you approve show up here." row={(r) => <>
              <ToolIcon shell={shell} id={r.tool} /><div className="grow"><b>{r.title}</b><span>{shell.toolMeta(r.tool).name} · {r.label ?? r.kind}{r.done ? ` · ${strip(r.done)}` : ''}</span></div>
              <PostLink r={r} /><button className="btn sm" onClick={shell.on('unapprove', r.id)}>Undo</button></>} />
            <Col title="Done with Flash" icon="sparkle" list={done} empty="Tasks you finish with Flash show up here." row={(r) => <>
              <KindIcon kind={r.kind} size={14} /><div className="grow"><b>{r.title}</b><span>{shell.toolMeta(shell.taskTool(r)).name} · {D.KINDS[r.kind].label}{r.note ? ` · ${r.note}` : ''}</span></div>
              <a className="btn sm" href={`#/flash/${r.chat}`}>Open chat</a></>} />
            <Col title="Discarded" icon="x" list={discarded} empty="Things you discard show up here. Flash learns from them." row={(r) => r.task ? <>
              <KindIcon kind={r.kind} size={14} /><div className="grow"><b>{r.title}</b><span>{shell.toolMeta(shell.taskTool(r)).name} · {D.KINDS[r.kind]?.label ?? 'Task'} · discarded {when(r.at)}</span></div>
              <button className="btn sm" onClick={shell.on('taskBack', r.id)}>Bring back</button></> : <>
              <ToolIcon shell={shell} id={r.tool} /><div className="grow"><b>{r.title}</b><span>{shell.toolMeta(r.tool).name} · {r.label ?? r.kind} · {r.feedback?.kind === 'edit' ? `sent back to Flash for a new version ${when(r.at)}` : `discarded ${when(r.at)}`}</span></div>
              <button className="btn sm" onClick={shell.on('restore', r.id)}>Bring back</button></>} />
          </div>
        </section>
      </div>
      <ReadyDrawer shell={shell} />
      <FuDrawer shell={shell} />
    </main>
  );
}
