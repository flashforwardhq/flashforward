// Creators: two sides of one page, picked with the Hire | Sell toggle (tabs 'overview' and 'sell').
//   Hire  styles listed by creators, ordering one with a brief, your orders.
//   Sell  requests for your styles, your styles (edit, price, list), and adding a style from an agent session.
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
      <span class="muted sm-t">${ago(o.created_at)}</span>${chip(o.state)}
      ${['requested', 'accepted'].includes(o.state) ? `<button class="btn sm ghost" data-act="crCancel" data-arg="${o.id}">Cancel</button>` : ''}</div>`).join('')}
    ${d.outgoing.some((o: any) => o.state === 'accepted') ? `<p class="muted sm-t cr-next">${ic('clock', 12)} Accepted orders wait for the creator’s job to run. Jobs are the next part being built.</p>` : ''}</section>` : '';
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
      ${o.state === 'requested' && ui.declining !== Number(o.id) ? `<button class="btn sm ghost" data-act="crDeclineOpen" data-arg="${o.id}">Decline</button><button class="btn sm primary" data-act="crAccept" data-arg="${o.id}">${ic('check')} Accept</button>` : chip(o.state)}</div>`).join('')}
    ${list.some((o: any) => o.state === 'accepted') ? `<p class="muted sm-t cr-next">${ic('clock', 12)} Next to build: accepting starts a job, a background session that follows your recipe and shows its chat here, asking you only when it needs your eye.</p>` : ''}</section>`;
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
  if (!ui.sessions) return `<section class="card">${head}<div class="row"><button class="btn primary" data-act="crSessions"${ui.loadingSessions ? ' disabled' : ''}>${ic('folder')} ${ui.loadingSessions ? 'Looking…' : 'Choose a session'}</button></div></section>`;
  return `<section class="card">${head}${ui.sessions.length ? `<div class="cr-sessions">${ui.sessions.map((s) => `
    <button class="li-row cr-session" data-act="crPick" data-arg="${e(s.path)}"><span class="chip ${s.agent === 'codex' ? 'c-blue' : 'c-orange'}">${s.agent === 'codex' ? 'Codex' : 'Claude Code'}</span>
      <div class="grow"><b>${e(s.title)}</b><span>${e(s.folder.replace(/^\/Users\/[^/]+/, '~'))} · ${ago(s.at)} · ${s.kb} KB</span></div>${ic('chevron')}</button>`).join('')}</div>`
    : '<p class="muted">No Claude Code or Codex sessions found on this computer.</p>'}</section>`;
}

function sell() {
  const d = C.data;
  const styles = d.mine.length ? `<section class="cr-intro"><h3>Your styles</h3></section><div class="cr-grid">${d.mine.map(styleCard).join('')}</div>` : '';
  return `${requests()}${addStyle()}${styles}`;
}

function view(c: ViewCtx) {
  C = c;
  const bid = c.S.business?.id;
  if (bid && ui.bizId !== bid) Object.assign(ui, { bizId: bid, ordering: 0, editing: 0, declining: 0, picked: '' });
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
  actions: {
    crOrderOpen: (a) => { ui.ordering = Number(a); C.h.render(); },
    crCancel: (a) => { void call('cancel', { id: Number(a) }, 'Order cancelled.'); },
    crAccept: (a) => { void call('answer', { id: Number(a), accept: true }, 'Accepted.'); },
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
  },
  forms: {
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
