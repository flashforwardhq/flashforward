// Creators: two sides of one page, picked with the Hire | Sell toggle (tabs 'overview' and 'sell').
//   Hire  styles listed by creators, ordering one with a brief, your orders.
//   Sell  requests for your styles, your styles (edit, price, list), and adding a style from an agent session.
//         An accepted order opens its job: the agent's chat (polled while open), Allow / Deny cards, your replies, and
//         the finished file to send to the buyer.
// Data: state() in modules/creators/module.ts → c.data.
/* eslint-disable @typescript-eslint/no-explicit-any */
import './page.css';
import { register, type ViewCtx } from '../../frontend/lib/modules/index.ts';

const T = 'creators';
const ui = {
  bizId: 0,
  ordering: 0,            // style id whose order form is open
  editing: 0,             // style id whose details are being edited
  declining: 0,           // request id whose decline note is open
  sessions: null as null | any[],
  loadingSessions: false,
  picked: '' as string,   // session path chosen for a new style
  jobId: 0,               // the order whose job is open (Sell)
  job: null as any,       // its data from the `job` route
  jobSig: '',
  draft: '',              // the reply being typed
  timer: 0 as any,
  recipes: null as null | any[],
  adding: '',
};
let C: ViewCtx;
const e = (s: unknown) => C.h.esc(String(s ?? ''));
const ic = (n: string, s = 14) => C.h.icon(n, s);
const rupees = (n: any) => (n == null ? '' : `₹${Number(n).toLocaleString('en-IN')}`);
const ago = (d: any) => {
  const m = (Date.now() - new Date(d).getTime()) / 60000;
  return m < 60 ? `${Math.max(1, Math.round(m))} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};
const STATE: Record<string, [string, string]> = {
  requested: ['Waiting for the creator', 'c-yellow'], accepted: ['Accepted', 'c-blue'], declined: ['Declined', 'c-gray'],
  working: ['Being made', 'c-purple'], waiting: ['Needs an answer', 'c-orange'], preview: ['Preview ready', 'c-green'],
  delivered: ['Delivered', 'c-green'], cancelled: ['Cancelled', 'c-gray'],
  draft: ['Draft', 'c-gray'], listed: ['Listed', 'c-green'], paused: ['Not listed', 'c-gray'],
};
const chip = (s: string) => { const [t, c] = STATE[s] ?? [s, 'c-gray']; return `<span class="chip ${c}">${e(t)}</span>`; };
const MAKES: Record<string, string> = { video: 'Video', image: 'Picture', audio: 'Audio', other: 'Asset' };

function sample(s: any) {
  if (!s.sampleUrl) return `<div class="cr-sample none">${ic('image', 22)}<span>No sample yet</span></div>`;
  return /\.(mp4|mov|webm|m4v)$/i.test(s.sampleUrl)
    ? `<video class="cr-sample" src="${e(s.sampleUrl)}" controls muted playsinline preload="metadata"></video>`
    : `<img class="cr-sample" src="${e(s.sampleUrl)}" alt="">`;
}
const tags = (s: any) => `<div class="cr-tags"><span class="chip c-gray">${e(MAKES[s.makes] ?? 'Asset')}</span>${s.autonomous
  ? '<span class="chip c-green">Runs on its own</span>' : `<span class="chip c-yellow" title="The creator decides at ${s.asks?.length ?? 0} point(s)">Creator checks it</span>`}</div>`;

// ---------------------------------------------------------------- Hire
function hire() {
  const d = C.data;
  const mine = d.outgoing.length ? `<section class="card"><h3>Your orders</h3>${d.outgoing.map((o: any) => `
    <div class="li-row"><div class="grow"><b>${e(o.style)} <span class="muted">· by ${e(o.creator)}</span></b>
      <span>${e(o.brief.slice(0, 160))}${o.brief.length > 160 ? '…' : ''}</span>
      ${o.note ? `<span class="cr-note">${ic('message', 12)} ${e(o.note)}</span>` : ''}</div>
      ${o.deliveredUrl ? `<video class="cr-delivered" src="${e(o.deliveredUrl)}" controls playsinline preload="metadata"></video><a class="btn sm" href="${e(o.deliveredUrl)}" download>${ic('download')} Download</a>` : ''}
      <span class="muted sm-t">${ago(o.created_at)}</span>${chip(['waiting', 'preview'].includes(o.state) ? 'working' : o.state)}
      ${['requested', 'accepted'].includes(o.state) ? `<button class="btn sm ghost" data-act="crCancel" data-arg="${o.id}">Cancel</button>` : ''}</div>`).join('')}
</section>` : '';
  const grid = d.market.length ? `<div class="cr-grid">${d.market.map((s: any) => `
    <article class="card cr-card">${sample(s)}
      <div class="cr-body"><div class="cr-h"><b>${e(s.title)}</b><span class="cr-price">${rupees(s.price_inr)}</span></div>
        <span class="muted sm-t">by ${e(s.creator)}${s.delivery ? ` · ${e(s.delivery)}` : ''}</span>
        <p>${e(s.line)}</p>${tags(s)}
        ${s.inputs?.length ? `<div class="cr-needs"><span class="muted sm-t">You give</span><ul>${s.inputs.map((i: any) => `<li>${e(i.name)}${i.required ? '' : ' <span class="muted">(optional)</span>'}</li>`).join('')}</ul></div>` : ''}
        ${ui.ordering === Number(s.id) ? `<form class="cr-order" data-form="crOrder"><input type="hidden" name="style" value="${s.id}">
          <textarea class="in" name="brief" rows="4" placeholder="What should it be about? Which product, the offer, who it’s for. The creator’s agent asks your Flash for the rest from Your business." required></textarea>
          <div class="row"><button class="btn sm ghost" type="button" data-act="crOrderOpen" data-arg="0">Cancel</button><span class="grow"></span>
          <button class="btn sm primary" type="submit">${ic('send')} Send request · ${rupees(s.price_inr)}</button></div></form>`
        : `<div class="row"><span class="grow"></span><button class="btn sm primary" data-act="crOrderOpen" data-arg="${s.id}">Order this style</button></div>`}
      </div></article>`).join('')}</div>`
    : `<section class="card empty">${ic('play', 18)}<div><b>No styles listed yet.</b> When creators list a style it shows up here with its sample. To try it on this computer, list one of your own under Sell, then open another business.</div></section>`;
  return `<section class="cr-intro"><h3>Styles from creators</h3><p class="muted">See a video you like? Order it. The creator’s agent makes it for you on their computer, with their tools, and asks your Flash for anything it needs about your business.</p></section>${grid}${mine}`;
}

// ---------------------------------------------------------------- Sell
function requests() {
  const list = C.data.incoming;
  if (!list.length) return '';
  return `<section class="card"><h3>Requests ${list.filter((o: any) => o.state === 'requested').length ? `<span class="count">${list.filter((o: any) => o.state === 'requested').length}</span>` : ''}</h3>${list.map((o: any) => `
    <div class="li-row cr-req"><div class="grow"><b>${e(o.buyer)} <span class="muted">· ${e(o.style)} · ${rupees(o.price_inr)}</span></b>
      <span class="cr-brief">${e(o.brief)}</span>${o.note ? `<span class="cr-note">${ic('message', 12)} ${e(o.note)}</span>` : ''}
      ${ui.declining === Number(o.id) ? `<form class="cr-decline" data-form="crDecline"><input type="hidden" name="id" value="${o.id}">
        <input class="in" name="note" placeholder="Why, in a line (optional): “Not a fit for food products”" autocomplete="off">
        <button class="btn sm ghost" type="button" data-act="crDeclineOpen" data-arg="0">Back</button><button class="btn sm danger" type="submit">Decline</button></form>` : ''}</div>
      <span class="muted sm-t">${ago(o.created_at)}</span>
      ${o.state === 'requested' && ui.declining !== Number(o.id) ? `<button class="btn sm ghost" data-act="crDeclineOpen" data-arg="${o.id}">Decline</button><button class="btn sm primary" data-act="crAccept" data-arg="${o.id}">${ic('check')} Accept</button>` : `${chip(o.state)}${['accepted', 'working', 'waiting', 'preview', 'delivered'].includes(o.state) ? `<button class="btn sm${['waiting', 'preview'].includes(o.state) ? ' primary' : ''}" data-act="crJob" data-arg="${o.id}">Open the job</button>` : ''}`}</div>`).join('')}</section>`;
}

function styleCard(s: any) {
  const edit = ui.editing === Number(s.id);
  return `<article class="card cr-mine">${sample(s)}
    <div class="cr-body">
      ${edit ? `<form class="cr-edit" data-form="crSave"><input type="hidden" name="id" value="${s.id}">
        <label>Name<input class="in" name="title" value="${e(s.title)}" maxlength="80" required></label>
        <label>What it makes, for a business<textarea class="in" name="line" rows="2">${e(s.line)}</textarea></label>
        <div class="two"><label>Price per order (₹)<input class="in" name="price" type="number" min="0" step="1" value="${s.price_inr ?? ''}" placeholder="e.g. 1500"></label>
        <label>Delivery<input class="in" name="delivery" value="${e(s.delivery)}" placeholder="Usually within 6 hours"></label></div>
        <label>Sample (full path of the finished file, to replace it)<input class="in" name="sample" placeholder="${s.sample ? 'Keep the current one' : '/Users/you/videos/final.mp4'}" autocomplete="off"></label>
        ${s.est_cost_usd != null ? `<p class="muted sm-t">Making one costs you about $${Number(s.est_cost_usd).toFixed(2)} in AI credits, from your session.</p>` : ''}
        <div class="row"><button class="btn sm ghost" type="button" data-act="crEdit" data-arg="0">Cancel</button><span class="grow"></span><button class="btn sm primary" type="submit">Save</button></div></form>`
      : `<div class="cr-h"><b>${e(s.title || 'Untitled style')}</b>${chip(s.state)}</div>
        <p>${e(s.line)}</p>${tags(s)}
        <dl class="cr-facts">
          <dt>Price</dt><dd>${s.price_inr == null ? '<span class="muted">Not set</span>' : rupees(s.price_inr)}${s.est_cost_usd != null ? ` <span class="muted">· costs you ~$${Number(s.est_cost_usd).toFixed(2)}</span>` : ''}</dd>
          ${s.delivery ? `<dt>Delivery</dt><dd>${e(s.delivery)}</dd>` : ''}
          <dt>Needs</dt><dd>${(s.inputs ?? []).map((i: any) => e(i.name)).join(', ') || '<span class="muted">Nothing</span>'}</dd>
          <dt>Uses</dt><dd>${(s.tools ?? []).map((t: any) => e(t.name)).join(', ') || '<span class="muted">Only the agent</span>'}</dd>
          ${s.asks?.length ? `<dt>Asks you</dt><dd>${s.asks.map((a: any) => e(a.question)).join(' · ')}</dd>` : ''}
        </dl>
        <details class="cr-steps"><summary>How it’s made (${(s.steps ?? []).length} steps)</summary><ol>${(s.steps ?? []).map((x: string) => `<li>${e(x)}</li>`).join('')}</ol>
          <span class="muted sm-t">The full recipe, with your prompts, stays on this computer: <code>data/businesses/${e(s.business_id)}/${e(s.folder)}/SKILL.md</code></span></details>
        <div class="row"><button class="btn sm ghost danger" data-act="crDelete" data-arg="${s.id}">Delete</button><span class="grow"></span>
          <button class="btn sm" data-act="crEdit" data-arg="${s.id}">${ic('edit')} Edit</button>
          ${s.state === 'listed' ? `<button class="btn sm" data-act="crList" data-arg="${s.id}:0">Unlist</button>` : `<button class="btn sm primary" data-act="crList" data-arg="${s.id}:1">List it</button>`}</div>`}
    </div></article>`;
}

/** Styles FlashForward already makes (Social posts) that have a recipe for jobs: add one in a click. */
function fromSocial() {
  if (ui.recipes === null) { ui.recipes = []; void C.h.call(T, 'recipes', {}).then((r) => { ui.recipes = r.recipes ?? []; C.h.render(); }).catch(() => {}); }
  const list = ui.recipes ?? [];
  if (!list.length) return '';
  return `<div class="cr-from"><span class="muted sm-t">Or sell a style FlashForward already makes, from Social posts:</span>${list.map((r: any) => `
    <div class="li-row"><span class="chip c-purple">Social posts</span><div class="grow"><b>${e(r.title)}</b><span>${e(r.line)}</span></div>
      ${r.added ? '<span class="chip c-green">Added</span>' : `<button class="btn sm" data-act="crRecipe" data-arg="${e(r.id)}"${ui.adding ? ' disabled' : ''}>${ic('plus')} ${ui.adding === r.id ? 'Adding…' : 'Add'}</button>`}</div>`).join('')}</div>`;
}

function addStyle() {
  const d = C.data;
  if (d.onboarding) return `<section class="card"><h3>Adding a style</h3>${C.h.runCard({ run: d.onboarding, kind: 'creators.onboard', title: 'Turning your session into a style' })}</section>`;
  const head = `<h3>Add a style</h3><p class="muted">Made a video or picture with Claude Code or Codex and your AI tools? Pick that session. Flash reads it, keeps your recipe on this computer, and writes a listing for you to check.</p>`;
  if (ui.picked) {
    const s = (ui.sessions ?? []).find((x) => x.path === ui.picked);
    return `<section class="card">${head}
      <form class="cr-onboard" data-form="crOnboard"><div class="cr-picked">${ic('file')}<div class="grow"><b>${e(s?.title ?? ui.picked)}</b><span>${e(s?.folder ?? '')}</span></div><button class="btn sm ghost" type="button" data-act="crPick" data-arg="">Change</button></div>
        <label>Anything Flash should know (optional)<textarea class="in" name="note" rows="2" placeholder="“The style is the handheld selfie look and the 3-second hook; the product doesn’t matter.”"></textarea></label>
        <label>The finished file (optional: Flash looks for it in the session)<input class="in" name="sample" placeholder="/Users/you/videos/final.mp4" autocomplete="off"></label>
        <div class="row"><span class="grow"></span><button class="btn primary" type="submit">${ic('sparkle')} Turn it into a style</button></div></form></section>`;
  }
  if (!ui.sessions) return `<section class="card">${head}<div class="row"><button class="btn primary" data-act="crSessions"${ui.loadingSessions ? ' disabled' : ''}>${ic('folder')} ${ui.loadingSessions ? 'Looking…' : 'Choose a session'}</button></div>${fromSocial()}</section>`;
  return `<section class="card">${head}${ui.sessions.length ? `<div class="cr-sessions">${ui.sessions.map((s) => `
    <button class="li-row cr-session" data-act="crPick" data-arg="${e(s.path)}"><span class="chip ${s.agent === 'codex' ? 'c-blue' : 'c-orange'}">${s.agent === 'codex' ? 'Codex' : 'Claude Code'}</span>
      <div class="grow"><b>${e(s.title)}</b><span>${e(s.folder.replace(/^\/Users\/[^/]+/, '~'))} · ${ago(s.at)} · ${s.kb} KB</span></div>${ic('chevron')}</button>`).join('')}</div>`
    : '<p class="muted">No Claude Code or Codex sessions found on this computer.</p>'}</section>`;
}


// ---------------------------------------------------------------- the job (an accepted order being made)
const LIVE = ['queued', 'running'];
function jobView() {
  const d = ui.job;
  if (!d) return `<a class="back" data-act="crJob" data-arg="0" href="#/tool/creators/sell">${C.h.icon('chevron', 14, 'flip')} Requests</a><section class="card"><p class="muted">Loading the job…</p></section>`;
  const o = d.order;
  const running = d.run && LIVE.includes(d.run.status);
  const msgs = d.msgs.map((m: any) => m.who === 'agent' ? `<div class="cj-m agent">${C.h.md(m.text)}</div>`
    : m.who === 'creator' ? `<div class="cj-m you">${e(m.text)}</div>`
    : m.who === 'tool' ? `<div class="cj-tool">${ic('cpu', 12)} <span>${e(m.text)}</span></div>`
    : `<div class="cj-note">${ic('alert', 12)} ${C.h.md(m.text)}</div>`).join('');
  const permits = d.permits.filter((p: any) => p.status === 'waiting').map((p: any) => `<div class="cj-permit"><div class="grow"><b>The job wants to run this</b>
    <code>${e(p.input?.command ?? p.input?.file_path ?? JSON.stringify(p.input ?? {}).slice(0, 400))}</code><span class="muted sm-t">${e(p.tool)}${p.input?.description ? ` · ${e(p.input.description)}` : ''}</span></div>
    <button class="btn sm" data-act="crPermit" data-arg="${p.id}:0">Deny</button><button class="btn sm primary" data-act="crPermit" data-arg="${p.id}:1">${ic('check', 13)} Allow</button></div>`).join('');
  const status = running ? `<span class="cj-live"><i></i> ${d.run.status === 'queued' ? 'Starting…' : 'Working'}</span>` : chip(o.state);
  const result = o.resultUrl ? `<section class="card cj-result"><h3>Ready for you to check</h3>
    <video src="${e(o.resultUrl)}" controls playsinline preload="metadata"></video>
    <div class="row"><span class="muted sm-t">Happy with it? Send it. Want changes? Say what below.</span><span class="grow"></span><button class="btn primary" data-act="crDeliver" data-arg="${o.id}">${ic('send')} Send to ${e(o.buyer)}</button></div></section>` : '';
  const delivered = o.state === 'delivered';
  return `<a class="back" data-act="crJob" data-arg="0" href="#/tool/creators/sell">${C.h.icon('chevron', 14, 'flip')} Requests</a>
    <section class="card cj-head"><div class="cr-h"><b>Order #${o.id} · ${e(o.style)} for ${e(o.buyer)}</b>${status}</div>
      <p class="cr-brief">${e(o.brief)}</p>
      <dl class="cr-facts"><dt>Works in</dt><dd><code>${e(o.workspace || '…')}</code></dd>
        ${o.inbox && !delivered ? `<dt>Your files</dt><dd><code>${e(o.inbox)}</code> <span class="muted">(or paste a path in the chat)</span></dd>` : ''}
        <dt>Agent cost</dt><dd>$${Number(o.agent_usd ?? 0).toFixed(2)} <span class="muted">· paid generation tracked by your own scripts</span></dd></dl>
      <div class="row">${o.state === 'accepted' && !running ? `<button class="btn sm primary" data-act="crJobStart" data-arg="${o.id}">${ic('play', 13)} Start the job</button>` : ''}<span class="grow"></span>
        ${running ? `<button class="btn sm" data-act="crJobStop" data-arg="${o.id}">${ic('pause', 13)} Stop</button>` : ''}</div></section>
    <section class="card cj-chat"><div class="cj-msgs">${msgs || '<p class="muted">Nothing yet.</p>'}${running ? `<div class="cj-typing">${ic('refresh', 12)} The job is working…</div>` : ''}</div>${permits}</section>
    ${result}
    ${delivered ? '' : `<form class="cj-reply" data-form="crSay"><input type="hidden" name="id" value="${o.id}">
      <textarea class="in" name="text" rows="3" data-input="crDraft" placeholder="${o.state === 'waiting' ? 'Answer the job: paste file paths, pick a take, or say what to change' : 'Tell the job something (it reads it on its next turn)'}">${e(ui.draft)}</textarea>
      <div class="row"><span class="muted sm-t">${running ? 'It reads your message when this turn ends.' : ''}</span><span class="grow"></span><button class="btn primary" type="submit">${ic('send')} Send</button></div></form>`}`;
}

async function loadJob() {
  if (!ui.jobId) return;
  try {
    const r = await C.h.call(T, 'job', { id: ui.jobId });
    const sig = JSON.stringify([r.msgs.length, r.msgs.at(-1)?.id, r.run, r.order.state, r.order.result, r.permits.map((p: any) => p.status)]);
    if (sig === ui.jobSig) return;
    const grew = (ui.job?.msgs.length ?? 0) !== r.msgs.length;
    ui.job = r; ui.jobSig = sig;
    const typing = document.activeElement?.closest?.('.cj-reply');
    C.h.render();
    setTimeout(() => {
      const box = document.querySelector('.cj-msgs');
      if (box && grew) box.scrollTop = box.scrollHeight;
      if (typing) { const t = document.querySelector<HTMLTextAreaElement>('.cj-reply textarea'); if (t) { t.focus(); t.selectionStart = t.selectionEnd = t.value.length; } }
    }, 0);
  } catch (err: any) { C.h.toast(e(err?.message ?? 'Couldn’t load the job.'), 'alert'); openJob(0); }
}
function openJob(id: number) {
  ui.jobId = id; ui.job = null; ui.jobSig = ''; ui.draft = '';
  clearInterval(ui.timer); ui.timer = 0;
  if (id) { void loadJob(); ui.timer = setInterval(() => { if (!location.hash.startsWith('#/tool/creators/sell')) { clearInterval(ui.timer); ui.timer = 0; return; } void loadJob(); }, 2500); }
  C.h.render();
}

function sell() {
  if (ui.jobId) { if (!ui.timer) openJob(ui.jobId); return jobView(); }
  const d = C.data;
  const styles = d.mine.length ? `<section class="cr-intro"><h3>Your styles</h3></section><div class="cr-grid">${d.mine.map(styleCard).join('')}</div>` : '';
  return `${requests()}${addStyle()}${styles}`;
}

function view(c: ViewCtx) {
  C = c;
  const bid = c.S.business?.id;
  if (bid && ui.bizId !== bid) { if (ui.bizId) { clearInterval(ui.timer); Object.assign(ui, { jobId: 0, job: null, timer: 0 }); } Object.assign(ui, { bizId: bid, ordering: 0, editing: 0, declining: 0, picked: '', recipes: null }); }
  if (!c.data) return '<section class="card"><p class="muted">Loading…</p></section>';
  return `<div class="cr">${c.tab === 'sell' ? sell() : hire()}</div>`;
}

async function call(name: string, body: any, ok?: string) {
  try { await C.h.call(T, name, body); await C.h.refresh(); if (ok) C.h.toast(ok, 'check'); }
  catch (err: any) { C.h.toast(e(err?.message ?? 'That didn’t work.'), 'alert'); }
  C.h.render();
}
const val = (f: HTMLFormElement, n: string) => ((f.elements.namedItem(n) as HTMLInputElement | null)?.value ?? '').trim();

register(T, {
  view,
  // A job that needs the creator, from Ready for you: open it on the Sell page.
  flows: { creators_job: { open: (task, c) => { ui.jobId = Number(task.order) || 0; ui.job = null; ui.jobSig = ''; c.h.go('#/tool/creators/sell'); } } },
  actions: {
    crOrderOpen: (a) => { ui.ordering = Number(a); C.h.render(); },
    crCancel: (a) => { void call('cancel', { id: Number(a) }, 'Order cancelled.'); },
    crAccept: (a) => {
      void C.h.call(T, 'answer', { id: Number(a), accept: true }).then(async (r) => { await C.h.refresh(); C.h.toast('Accepted. The job is starting.', 'check'); if (r?.job) openJob(r.job); else C.h.render(); })
        .catch((err) => { C.h.toast(e(err?.message ?? 'That didn’t work.'), 'alert'); C.h.render(); });
    },
    crJob: (a) => { openJob(Number(a)); },
    crJobStart: (a) => { void C.h.call(T, 'startJob', { id: Number(a) }).then(() => loadJob()).catch((err) => C.h.toast(e(err?.message), 'alert')); },
    crJobStop: (a) => { void C.h.call(T, 'stopJob', { id: Number(a) }).then(() => { C.h.toast('Stopping the job.', 'pause'); return loadJob(); }).catch((err) => C.h.toast(e(err?.message), 'alert')); },
    crPermit: (a) => { C.h.act('permitAnswer', a); setTimeout(() => void loadJob(), 600); },
    crDeliver: (a) => { void C.h.call(T, 'deliver', { id: Number(a) }).then(async () => { await C.h.refresh(); C.h.toast('Sent to the buyer.', 'send'); ui.jobSig = ''; await loadJob(); }).catch((err) => C.h.toast(e(err?.message), 'alert')); },
    crDraft: (_a, el) => { ui.draft = (el as HTMLTextAreaElement).value; },
    crDeclineOpen: (a) => { ui.declining = Number(a); C.h.render(); },
    crEdit: (a) => { ui.editing = Number(a); C.h.render(); },
    crList: (a) => { const [id, on] = a.split(':'); void call('listStyle', { id: Number(id), on: on === '1' }, on === '1' ? 'Listed. Businesses can order it now.' : 'Unlisted.'); },
    crDelete: (a) => { void call('deleteStyle', { id: Number(a) }, 'Style deleted.'); },
    crSessions: () => {
      ui.loadingSessions = true; C.h.render();
      void C.h.call(T, 'sessions', {}).then((r) => { ui.sessions = r.sessions ?? []; })
        .catch((err) => C.h.toast(e(err?.message ?? 'Couldn’t read the sessions.'), 'alert'))
        .finally(() => { ui.loadingSessions = false; C.h.render(); });
    },
    crPick: (a) => { ui.picked = a; C.h.render(); },
    crRecipe: (a) => {
      ui.adding = a; C.h.render();
      void C.h.call(T, 'addRecipe', { id: a }).then(async () => { ui.recipes = null; await C.h.refresh(); C.h.toast('Added. Check it, set a price and list it.', 'sparkle'); })
        .catch((err) => C.h.toast(e(err?.message ?? 'Couldn’t add it.'), 'alert')).finally(() => { ui.adding = ''; C.h.render(); });
    },
  },
  forms: {
    crSay: (f) => {
      const text = val(f, 'text'); if (!text) return;
      ui.draft = '';
      void C.h.call(T, 'say', { id: Number(val(f, 'id')), text }).then(() => loadJob()).catch((err) => C.h.toast(e(err?.message ?? 'Couldn’t send.'), 'alert'));
    },
    crOrder: (f) => { ui.ordering = 0; void call('order', { style: Number(val(f, 'style')), brief: val(f, 'brief') }, 'Request sent to the creator.'); },
    crDecline: (f) => { ui.declining = 0; void call('answer', { id: Number(val(f, 'id')), accept: false, note: val(f, 'note') }, 'Declined.'); },
    crSave: (f) => { ui.editing = 0; void call('saveStyle', { id: Number(val(f, 'id')), title: val(f, 'title'), line: val(f, 'line'), price: val(f, 'price'), delivery: val(f, 'delivery'), sample: val(f, 'sample') }, 'Saved.'); },
    crOnboard: (f) => {
      const input = { session: ui.picked, note: val(f, 'note'), sample: val(f, 'sample') };
      ui.picked = ''; ui.sessions = null;
      void C.h.runStep(T, 'onboard', input).then(async ({ run }) => {
        await C.h.refresh(); C.h.render();
        C.h.watchRun(run, async (r) => {
          await C.h.refresh();
          if (r.status === 'done') C.h.toast(`${e(r.summary)}. Check it, set a price and list it.`, 'sparkle');
          else C.h.toast(`Didn’t work: ${e(r.error)}`, 'alert');
          C.h.render();
        });
      }).catch((err) => { C.h.toast(e(err?.message ?? 'Couldn’t start.'), 'alert'); C.h.render(); });
    },
  },
});
