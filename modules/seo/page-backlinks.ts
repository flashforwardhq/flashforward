// Backlinks tab (SEO & AEO) + Ready for you previews and task flows for directory listings.
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Flow, FlowCtx, Helpers } from '../../frontend/lib/modules/index.ts';

const B = {
  filter: 'all' as 'all' | 'today' | 'needs' | 'queued' | 'submitted' | 'live' | 'pending' | 'skipped' | 'not_fit',
  pricing: 'all' as 'all' | 'unpaid' | 'paid',
  dofollow: false,
  search: '',
  shown: 60,
  editPanel: false,
  menu: '', // the directory whose ⋮ menu is open
  addPanel: false,
  fillableId: '',
  urlEditId: '',
};

let h: Helpers;
let S: any;
let D: any;
const esc = (s: unknown) => h.esc(String(s ?? ''));
const icon = (n: string, size?: number) => h.icon(n, size);
const render = () => h.render();
const dots = `<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>`;

const STATUS_META: Record<string, [string, string]> = {
  live: ['Live backlink', 'c-green'],
  submitted: ['Submitted', 'c-blue'],
  queued: ['Queued', 'c-purple'],
  submitting: ['Submitting…', 'c-blue'],
  needs_approval: ['Needs approval', 'c-yellow'],
  needs_choice: ['Free vs paid choice', 'c-yellow'],
  needs_badge: ['Needs site badge', 'c-orange'],
  needs_login: ['Needs login / CAPTCHA', 'c-orange'],
  needs_info: ['Needs details from you', 'c-orange'],
  needs_help: ['Needs your help', 'c-red'],
  retry: ['Trying again later', 'c-purple'],
  pending: ['Pending', 'c-gray'],
  not_applicable: ['Not a fit', 'c-gray'],
  skipped: ['Skipped', 'c-gray'],
  failed: ['Failed', 'c-red'],
};

/** Statuses where a directory waits on the owner (as NEEDS_YOU in lib/backlinks.ts). */
const NEEDS_YOU = ['needs_approval', 'needs_choice', 'needs_badge', 'needs_login', 'needs_info', 'needs_help'];

const PRICING_LABEL: Record<string, [string, string]> = {
  free: ['Free', 'c-green'],
  unknown: ['Unknown (try free)', 'c-gray'],
  freemium: ['Freemium', 'c-blue'],
  paid: ['Paid', 'c-yellow'],
};

function chip(label: string, cls: string) {
  return `<span class="bl-pill ${cls}">${esc(label)}</span>`;
}

function copyText(text: string, label = 'Copied') {
  void navigator.clipboard?.writeText(text).then(() => h.toast(label, 'check')).catch(() => h.toast('Could not copy to clipboard.', 'alert'));
}

function fillableRows(dir: any, bl: any): { label: string; value: string; required?: boolean }[] {
  const f = dir?.fillable?.fields;
  if (Array.isArray(f) && f.length) return f;
  const m = bl?.settings?.materials ?? {};
  const email = bl?.settings?.submission_email ?? '';
  const url = D?.site?.url || (S?.business?.site ? `https://${S.business.site}` : '');
  return [
    { label: 'Product Name', value: S?.business?.name ?? '', required: true },
    { label: 'Website URL', value: url, required: true },
    { label: 'Submission Email', value: email, required: true },
    { label: 'Tagline', value: m.tagline ?? '' },
    { label: 'Short Description', value: m.short_desc ?? '' },
    { label: 'Long Description', value: m.long_desc ?? '' },
    { label: 'Categories', value: m.categories ?? '' },
    { label: 'Pricing Model', value: m.pricing_model ?? '' },
    { label: 'Founder', value: [m.founder_name, m.founder_role].filter(Boolean).join(' · ') },
  ].filter((r) => r.value);
}

function fillableTable(fields: { label: string; value: string; required?: boolean }[], submitUrl = '') {
  return `<div class="bl-fill">
    ${submitUrl ? `<div class="bl-fill-top"><a class="btn sm primary" href="${esc(submitUrl)}" target="_blank" rel="noopener">${icon('link', 12)} Open submission page</a><button class="btn sm" data-act="seoBlCopyAll" data-arg="${esc(JSON.stringify(fields))}">${icon('copy', 12)} Copy all fields</button></div>` : ''}
    <div class="bl-fill-list">${fields.map((f) => `<div class="bl-fill-row">
      <div class="bl-fill-k"><b>${esc(f.label)}</b>${f.required ? ' <span class="muted">*</span>' : ''}</div>
      <div class="bl-fill-v">${esc(f.value)}</div>
      <button class="btn sm ghost" data-act="seoBlCopy" data-arg="${esc(f.value)}">Copy</button>
    </div>`).join('')}</div>
  </div>`;
}

export function backlinksTab(c: { S: any; data: any; h: Helpers }): string {
  h = c.h; S = c.S; D = c.data ?? {};
  const bl = D.backlinks ?? {};
  const set = bl.settings ?? { daily_limit: 3, allow_paid: false, submission_email: '', materials: {}, paused: false };
  const mat = set.materials ?? {};
  const cnt = bl.counts ?? { total: 0, live: 0, submitted: 0, queued: 0, needs_you: 0, pending: 0, not_fit: 0, skipped: 0 };
  const rows: any[] = bl.rows ?? [];

  const runningBanner = [
    bl.running?.submit && h.runCard({ run: bl.running.submit, kind: 'chrome', title: 'Submitting directories in Chrome' }),
    bl.running?.qualify && h.runCard({ run: bl.running.qualify, kind: 'seo', title: 'Matching directories to your business' }),
    bl.running?.kit && h.runCard({ run: bl.running.kit, kind: 'seo', title: 'Drafting directory submission kit' }),
    bl.running?.verify && h.runCard({ run: bl.running.verify, kind: 'seo', title: 'Checking live backlinks' }),
  ].filter(Boolean).join('');

  const hasKw = !!bl.keywords?.hasResearch;
  const setupNotice = !hasKw
    ? `<section class="card an-live sample">${icon('clock', 15)}<div class="grow"><b>Waiting on keyword study.</b> Once SEO &amp; AEO finishes keyword research, your Backlinks setup task will appear in Ready for you using your top 2–3 buyer keywords.</div><a class="btn sm primary" href="#/tool/seo/keywords">Open Keywords</a></section>`
    : !bl.setup?.ready
      ? `<section class="card an-live sample">${icon('sliders', 15)}<div class="grow"><b>Finish Backlinks setup in Ready for you.</b> Set your submission email, daily pace (default 3/day), directories you’re already listed on, and keyword-optimized startup kit there.</div><a class="btn sm primary" href="#/ready">Open Ready for you</a></section>`
      : '';

  const batchWaiting = bl.batchItem?.status === 'ready' && !(bl.batchItem.later && new Date(bl.batchItem.later).getTime() > Date.now()); // moved later: not waiting now
  const waitingId = bl.todayBatch?.waiting || (batchWaiting ? bl.batchItem.id : ''); // today's batch, or the other directories offered after it
  const kpis = `<div class="bl-kpis">
    <div class="card bl-kpi"><span>Live backlinks</span><b>${cnt.live}</b></div>
    <div class="card bl-kpi"><span>Submitted (pending)</span><b>${cnt.submitted}</b></div>
    <div class="card bl-kpi"><span>Needs your action</span><b>${cnt.needs_you}</b></div>
    <div class="card bl-kpi"><span>Remaining in catalog</span><b>${cnt.pending}</b></div>
  </div>`;

  // Today (SEO 1.3.0): what came of the directories you approved today, so a batch never just disappears after your OK.
  const tb = bl.todayBatch ?? { ids: [], approved: [], waiting: null, waitingCount: 0 };
  const todayIds = new Set<string>(tb.ids ?? []);
  const approvedRows = rows.filter((r) => (tb.approved ?? []).includes(r.id));
  const tally = (f: (r: any) => boolean) => approvedRows.filter(f).length;
  // The agent's usage limit ran out (SEO 1.3.0): approved directories wait for it to reset, without using tries.
  const waitUntil = set.agent_wait_until && new Date(set.agent_wait_until).getTime() > Date.now() ? new Date(set.agent_wait_until) : null;
  const waitAt = waitUntil ? `${waitUntil.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}${waitUntil.toDateString() === new Date().toDateString() ? '' : ' tomorrow'}` : '';
  const waitLine = !waitUntil ? '' : `<div class="bl-today">${icon('clock', 13)}<span><b>Paused until ${esc(waitAt)}:</b> ${esc(set.agent_wait_note || 'your agent hit its usage limit')}.
    Approved directories wait in the queue and no tries are used; Flash starts them once it resets.</span></div>`;
  const todayParts = [
    [tally((r) => ['submitted', 'live'].includes(r.status)), 'listed'],
    [tally((r) => ['queued', 'submitting', 'retry'].includes(r.status)), waitUntil ? 'waiting for your agent' : 'in progress'],
    [tally((r) => NEEDS_YOU.includes(r.status) && r.status !== 'needs_approval'), 'waiting on you'],
    [tally((r) => r.status === 'skipped' && r.skipped_by === 'flash' && r.pricing === 'paid'), 'paid only, skipped'],
    [tally((r) => r.status === 'skipped' && r.skipped_by === 'flash' && r.pricing !== 'paid'), 'couldn’t be listed'],
    [tally((r) => (r.status === 'skipped' && r.skipped_by !== 'flash') || ['not_applicable', 'pending'].includes(r.status)), 'skipped by you'],
  ].filter(([n], i) => n || i === 0).map(([n, l]) => `${n} ${l}`);
  const todayLine = !todayIds.size ? '' : `<div class="bl-today">${icon('clock', 13)}<span><b>Today:</b> ${approvedRows.length
    ? `${approvedRows.length} approved → ${esc(todayParts.join(' · '))}` : 'nothing approved yet'}${tb.waiting
    ? ` · <a href="#/ready/${esc(tb.waiting)}">${tb.waitingCount}${approvedRows.length ? ` other${tb.waitingCount === 1 ? '' : 's'}` : ''} waiting for your OK</a>` : ''}</span>
    <button class="btn sm ghost" data-act="seoBlFilter" data-arg="today">See them</button></div>`;

  const fp = set.fit_profile ?? {};
  // Flash plans a batch, submits what's approved and checks listings by itself every day: these start one now, so they
  // live under ⋮ with the settings. Only a batch waiting for the owner gets a button of its own.
  const mi = (label: string, act: string) => `<button role="menuitem" data-act="${act}">${label}</button>`;
  const barMenu = [
    !waitingId && bl.setup?.ready && !bl.running?.qualify ? mi('Plan a batch now', 'seoBlPlanNow') : '',
    cnt.queued > 0 && !bl.running?.submit ? mi(`Submit ${cnt.queued} queued now`, 'seoBlSubmitNow') : '',
    cnt.submitted > 0 && !bl.running?.verify ? mi('Check listings now', 'seoBlVerifyNow') : '',
    !bl.running?.qualify ? mi(fp.qualified_at ? 'Match directories again' : 'Match directories', 'seoBlQualify') : '',
    mi(B.editPanel ? 'Close the submission kit' : 'Submission kit', 'seoBlEditToggle'),
    mi('Outreach settings', 'seoGoSettings'),
    mi(B.addPanel ? 'Close “Add a directory”' : 'Add a directory', 'seoBlAddToggle'),
    mi(set.paused ? 'Resume outreach' : 'Pause outreach', 'seoBlTogglePause'),
  ].filter(Boolean);
  const bar = `<section class="card bl-bar">
    <div class="bl-bar-info">
      <div class="bl-bar-title"><b>Directory outreach</b> ${chip(set.paused ? 'Paused' : 'Active', set.paused ? 'c-gray' : 'c-green')}${fp.summary ? ` ${chip(fp.summary, 'c-blue')}` : ''}</div>
      <div class="muted sm-t">${set.daily_limit || 3}/day · ${set.allow_paid ? 'Unpaid + Paid (approval before every paid listing)' : 'Unpaid directories only'} · ${set.submission_email ? esc(set.submission_email) : 'No submission email set'} · <a href="#/tool/seo/setup" data-act="seoGoSettings">Change</a></div>
      ${todayLine}
      ${waitLine}
    </div>
    <div class="bl-bar-acts">
      ${waitingId ? `<a class="btn sm primary" href="#/ready/${esc(waitingId)}">Review today’s batch</a>` : ''}
      <div class="kb">
        <button class="icon-btn" data-act="seoBlMenu" data-arg="bar" aria-label="Directory outreach actions" aria-haspopup="menu" aria-expanded="${B.menu === 'bar'}">${dots}</button>
        ${B.menu === 'bar' ? `<div class="kb-menu" role="menu">${barMenu.join('')}</div>` : ''}</div>
    </div>
  </section>`;

  const editPanel = !B.editPanel ? '' : `<section class="card bl-panel">
    <div class="bl-panel-h"><div><h3>Submission kit</h3><p class="muted sm-t">What Flash puts in every directory form. The email, how many a day and paid directories are in <a href="#/tool/seo/setup" data-act="seoGoSettings">Setup → Settings</a>.</p></div></div>
    <form class="cn-f col" data-form="mod:seoBlSaveKit">
      <label class="ss-l">Main keywords to optimize for (2–3)<input class="in" id="bl-edit-kw" name="target_keywords" value="${esc(mat.target_keywords || (bl.keywords?.targets ?? []).slice(0, 3).join(', '))}" placeholder="e.g. Indian AI girlfriend, Hindi AI companion"></label>
      <div class="ss-two">
        <label class="ss-l">Tagline<input class="in" name="tagline" value="${esc(mat.tagline ?? '')}"></label>
        <label class="ss-l">Categories / tags<input class="in" name="categories" value="${esc(mat.categories ?? '')}"></label>
      </div>
      <label class="ss-l">Short description<textarea class="in" name="short_desc" rows="2">${esc(mat.short_desc ?? '')}</textarea></label>
      <label class="ss-l">Long description<textarea class="in" name="long_desc" rows="3">${esc(mat.long_desc ?? '')}</textarea></label>
      <div class="ss-two">
        <label class="ss-l">Founder name<input class="in" name="founder_name" value="${esc(mat.founder_name ?? '')}"></label>
        <label class="ss-l">Pricing model<input class="in" name="pricing_model" value="${esc(mat.pricing_model ?? '')}"></label>
      </div>
      <div class="ss-two">
        <label class="ss-l">Upload / replace logo${bl.logoUrl ? ' (uploaded)' : ''}<input class="in" type="file" name="logo" accept="image/png,image/jpeg,image/webp"></label>
        <label class="ss-l">Add screenshot (${(bl.screenshotUrls ?? []).length} uploaded)<input class="in" type="file" name="screenshot" accept="image/png,image/jpeg,image/webp"></label>
      </div>
      ${savedAnswers(mat)}
      <div class="ss-row">
        <button class="btn sm" type="button" data-act="seoBlRedraftKit" ${bl.running?.kit ? 'disabled' : ''}>${bl.running?.kit ? 'Drafting…' : 'Re-draft kit with Flash'}</button>
        <span class="grow"></span>
        <button class="btn primary sm" type="submit">Save the kit</button>
      </div>
    </form>
  </section>`;

  const addPanel = !B.addPanel ? '' : `<section class="card bl-panel">
    <h3>Add a custom directory</h3>
    <form class="cn-f col" data-form="mod:seoBlAddDir">
      <div class="ss-two">
        <label class="ss-l">Name<input class="in" name="name" placeholder="Example Directory" required></label>
        <label class="ss-l">Submission URL<input class="in" name="url" placeholder="https://example.com/submit" required></label>
      </div>
      <div class="ss-two">
        <label class="ss-l">Category<input class="in" name="category" placeholder="AI Tools / SaaS"></label>
        <label class="ss-l">Pricing<select class="in" name="pricing"><option value="unknown">Unknown (try free)</option><option value="free">Free</option><option value="freemium">Freemium</option><option value="paid">Paid</option></select></label>
      </div>
      <div class="ss-row"><span class="grow"></span><button class="btn primary sm" type="submit">Add directory</button></div>
    </form>
  </section>`;

  const fillTarget = B.fillableId ? rows.find((r) => r.id === B.fillableId) : null;
  const fillPanel = !fillTarget ? '' : `<section class="card bl-panel">
    <div class="bl-panel-h"><div><h3>Fillable form: ${esc(fillTarget.name)}</h3><p class="muted sm-t">${esc(fillTarget.pricing_live || fillTarget.pricing)} · ${esc(fillTarget.notes || fillTarget.domain)}</p></div><button class="btn sm ghost" data-act="seoBlCloseFill">Close</button></div>
    ${fillableTable(fillableRows(fillTarget, bl), fillTarget.fillable?.submitUrl || fillTarget.url)}
  </section>`;

  const qSearch = B.search.trim().toLowerCase();
  const filtered = rows.filter((r) => {
    if (B.filter === 'today' && !todayIds.has(r.id)) return false;
    if (B.filter === 'needs' && !NEEDS_YOU.includes(r.status)) return false;
    if (B.filter === 'queued' && !['queued', 'submitting', 'retry'].includes(r.status)) return false;
    if (B.filter === 'submitted' && r.status !== 'submitted') return false;
    if (B.filter === 'live' && r.status !== 'live') return false;
    if (B.filter === 'pending' && r.status !== 'pending') return false;
    if (B.filter === 'not_fit' && r.status !== 'not_applicable') return false;
    if (B.filter === 'skipped' && !['skipped', 'failed'].includes(r.status)) return false;
    if (B.filter === 'all' && r.status === 'not_applicable') return false;
    if (B.pricing === 'unpaid' && r.pricing === 'paid') return false;
    if (B.pricing === 'paid' && r.pricing !== 'paid') return false;
    if (B.dofollow && r.link_type !== 'dofollow') return false;
    if (qSearch && !`${r.name} ${r.domain} ${r.category} ${r.notes} ${r.fit_reason}`.toLowerCase().includes(qSearch)) return false;
    return true;
  });

  const filters = `<div class="bl-filters">
    <div class="mk-cats">${[
      ...(todayIds.size ? [['today', `Today (${todayIds.size})`]] : []),
      ['all', `Eligible (${rows.length - (cnt.not_fit ?? 0)})`],
      ['needs', `Needs you (${cnt.needs_you})`],
      ['queued', `Queued (${cnt.queued})`],
      ['submitted', `Submitted (${cnt.submitted})`],
      ['live', `Live (${cnt.live})`],
      ['pending', `Pending (${cnt.pending})`],
      ['not_fit', `Not a fit (${cnt.not_fit ?? 0})`],
      ['skipped', `Skipped / Failed (${cnt.skipped})`],
    ].map(([k, l]) => `<button class="mk-cat ${B.filter === k ? 'on' : ''}" data-act="seoBlFilter" data-arg="${k}">${esc(l)}</button>`).join('')}</div>
    <div class="bl-subfilters">
      <input class="in bl-search" id="bl-search" placeholder="Search directories…" value="${esc(B.search)}" data-input="seoBlSearch" aria-label="Search directories">
      <div class="mk-cats">${[['all', 'All pricing'], ['unpaid', 'Free & unknown'], ['paid', 'Paid']].map(([k, l]) => `<button class="mk-cat ${B.pricing === k ? 'on' : ''}" data-act="seoBlPricing" data-arg="${k}">${l}</button>`).join('')}
        <button class="mk-cat ${B.dofollow ? 'on' : ''}" data-act="seoBlDofollow">Dofollow only</button></div>
    </div>
  </div>`;

  const visible = filtered.slice(0, B.shown);
  const tableRows = visible.map((r) => {
    const [stLabel, stCls] = r.status === 'skipped' && r.skipped_by === 'flash' ? [r.pricing === 'paid' ? 'Paid only, skipped' : 'Couldn’t be listed', 'c-gray']
      : STATUS_META[r.status] ?? [r.status, 'c-gray'];
    const [prLabel, prCls] = PRICING_LABEL[r.pricing] ?? [r.pricing, 'c-gray'];
    const urlEditor = B.urlEditId === r.id
      ? `<form class="cn-f bl-url-f" data-form="mod:seoBlSaveUrl" data-arg="${esc(r.id)}"><input class="in" name="url" placeholder="https://…" value="${esc(r.url ?? '')}" required><button class="btn sm primary" type="submit">Save</button></form>`
      : '';
    // Why a directory fits helps decide whether to submit it; after that it's noise. Flash's notes on each try are
    // in the status chip's tooltip (and searchable): the owner hears what needs them through tasks.
    const deciding = ['pending', 'queued', 'not_applicable'].includes(r.status);
    // Only the reason itself: parts that repeat the category, DR or link columns are dropped.
    const why = String(r.fit_reason ?? '').split(' · ').map((x) => x.trim())
      .filter((x) => x && x !== r.category && !/^DR \d+$/i.test(x) && !/^(no|do)follow$/i.test(x)).join(' · ');
    // One main action at most (only what needs the owner, a missing URL, or bringing one back), the rest under ⋮.
    const primary = r.status === 'needs_approval' ? `<a class="btn sm primary" href="#/ready">Review</a>`
      : NEEDS_YOU.includes(r.status) ? `<a class="btn sm primary" href="#/ready">Open task</a>`
      : !r.url ? `<button class="btn sm ghost" data-act="seoBlUrlEdit" data-arg="${esc(r.id)}">Add URL</button>`
      : r.status === 'not_applicable' ? `<button class="btn sm" data-act="seoBlMark" data-arg="${esc(r.id)}|pending">Include</button>`
      : '';
    const item = (label: string, act: string, arg: string) => `<button role="menuitem" data-act="${act}" data-arg="${esc(arg)}">${label}</button>`;
    const more = [
      r.status === 'pending' && r.url ? item('Submit now', 'seoBlQueueOne', r.id) : '',
      r.status !== 'live' && r.status !== 'not_applicable' ? item('I listed it myself', 'seoBlMark', `${r.id}|live`) : '',
      r.status === 'pending' ? item('Not a fit', 'seoBlMark', `${r.id}|not_applicable`) : '',
      r.status !== 'skipped' && r.status !== 'live' && r.status !== 'not_applicable' ? item('Skip', 'seoBlMark', `${r.id}|skipped`) : '',
      ['skipped', 'failed'].includes(r.status) ? item('Back to pending', 'seoBlMark', `${r.id}|pending`) : '',
      item('Fill it in myself', 'seoBlFill', r.id),
    ].filter(Boolean);
    return `<tr>
      <td>
        <div class="bl-name">${r.url ? `<a href="${esc(r.url)}" target="_blank" rel="noopener"><b>${esc(r.name)}</b></a>` : `<b>${esc(r.name)}</b>`} <span class="muted sm-t">${esc(r.domain || '(no URL)')}</span> ${r.fit === 'high' ? chip('High fit', 'c-green') : ''}</div>
        <div class="muted sm-t">${esc(r.category)}${deciding && why ? ` · ${esc(why)}` : ''}${r.listing_url ? ` · <a href="${esc(r.listing_url)}" target="_blank" rel="noopener">Listing</a>` : ''}</div>
        ${urlEditor}
      </td>
      <td><b>${r.dr || '—'}</b></td>
      <td>${chip(r.link_type || 'unknown', r.link_type === 'dofollow' ? 'c-green' : 'c-gray')}</td>
      <td>${chip(r.pricing_live || prLabel, prCls)}</td>
      <td>${r.notes ? `<span class="bl-st" title="${esc(r.notes)}">${chip(stLabel, stCls)}</span>` : chip(stLabel, stCls)}</td>
      <td><div class="bl-acts">
        ${primary}
        ${more.length ? `<div class="kb">
          <button class="icon-btn" data-act="seoBlMenu" data-arg="${esc(r.id)}" aria-label="More actions for ${esc(r.name)}" aria-haspopup="menu" aria-expanded="${B.menu === r.id}">${dots}</button>
          ${B.menu === r.id ? `<div class="kb-menu" role="menu">${more.join('')}</div>` : ''}</div>` : ''}
      </div>      </td>
    </tr>`;
  }).join('');

  const table = `<section class="card bl-table-wrap">
    <table class="bl-table">
      <thead><tr><th>Directory</th><th>DR</th><th>Link</th><th>Pricing</th><th>Status</th><th>Actions</th></tr></thead>
      <tbody>${tableRows || `<tr><td colspan="6" class="muted">No directories match these filters.</td></tr>`}</tbody>
    </table>
    ${filtered.length > B.shown ? `<div class="bl-more"><button class="btn sm" data-act="seoBlMore">Show 60 more (${filtered.length - B.shown} remaining)</button></div>` : ''}
  </section>`;

  return runningBanner + setupNotice + kpis + bar + editPanel + addPanel + fillPanel + filters + table;
}

/** What the owner told Flash for earlier directory forms (kept for every later one), with Forget for a wrong one. */
function savedAnswers(mat: any) {
  const a = Object.entries(mat?.answers ?? {}) as [string, string][];
  if (!a.length) return '';
  return `<div class="ss-l">Saved answers (from directory forms; Flash uses them on every later directory)
    <div class="bl-batch">${a.map(([k, v]) => `<div class="bl-batch-row"><div class="grow"><b>${esc(k)}</b><div class="muted sm-t">${esc(v)}</div></div>
      <button class="btn sm ghost" type="button" data-act="seoBlForgetAnswer" data-arg="${esc(k)}">Forget</button></div>`).join('')}</div>
  </div>`;
}

// ---------------------------------------------------------------- Ready for you previews & flows
/** Setup → Settings → Directory outreach: on or paused, where listings are registered, how many a day, paid or not, and how
 *  Flash matches directories. The submission kit (what goes in each form) stays on Backlinks. */
export function backlinkSettingsCard(c: { S: any; data: any; h: Helpers }): string {
  h = c.h; S = c.S; D = c.data ?? {};
  const bl = D.backlinks ?? {};
  const set = bl.settings ?? {};
  const fp = set.fit_profile ?? {};
  return `<section class="card"><div class="sec-h"><h3>Directory outreach</h3>${chip(set.paused ? 'Paused' : 'On', set.paused ? 'c-gray' : 'c-green')}</div>
    <div class="li-row pub-set"><div class="grow"><b>${set.paused ? 'Outreach is paused' : 'Flash submits to directories every day'}</b>
      <span>${set.paused ? 'No new batches or submissions until you resume. Listings already sent are still checked.' : 'Each day’s batch waits for your OK in Ready for you before anything is sent.'}</span></div>
      <button class="btn sm${set.paused ? ' primary' : ''}" data-act="seoBlTogglePause">${set.paused ? 'Resume' : 'Pause'}</button></div>
    <form class="cn-f col st-form" data-form="mod:seoBlSavePrefs">
      <div class="ss-two">
        <label class="ss-l">Email for listings<input class="in" name="email" type="email" value="${esc(set.submission_email ?? '')}" placeholder="founder@company.com" required></label>
        <label class="ss-l">Directories a day<input class="in" name="daily_limit" type="number" min="1" max="20" value="${Number(set.daily_limit) || 3}"></label>
      </div>
      <label class="ss-chk"><input type="checkbox" name="allow_paid"${set.allow_paid ? ' checked' : ''}> <span>Include paid directories (Flash asks before every payment)</span></label>
      <div class="ss-row"><a class="sm-t" href="#/tool/seo/backlinks">Submission kit is on Backlinks</a><span class="grow"></span><button class="btn sm primary" type="submit">Save</button></div>
    </form>
    ${fp.content_notes ? `<div class="li-row pub-set"><div class="grow"><b>How Flash matches directories</b><span>${esc(fp.content_notes)}</span></div>
      <button class="btn sm" data-act="seoBlQualify" ${bl.running?.qualify ? 'disabled' : ''}>Match again</button></div>` : ''}
  </section>`;
}

export const backlinkPreviews: Record<string, (item: any, c: FlowCtx) => string> = {
  backlink_batch(item, c) {
    h = c.h; S = c.S; D = c.data ?? {};
    const dirs: any[] = item.directories ?? [];
    const chosen = dirs.filter((d) => d.selected !== false).length;
    const before = item.intro ? `<p class="lead">${esc(item.intro)}</p>${Array.isArray(item.earlier) && item.earlier.length
      ? `<p class="rd-l">What happened to the batch you approved</p><ul class="bl-earlier">${item.earlier.map((l: string) => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}
      <p class="muted sm-t">Uncheck any to skip them before Flash opens Chrome using <b>${esc(item.submissionEmail || D?.backlinks?.settings?.submission_email || '')}</b>.</p>` : '';
    return `${before || `<p class="lead">Flash picked <b>${dirs.length}</b> director${dirs.length === 1 ? 'y' : 'ies'} for today (${chosen} selected). Uncheck any to skip them before Flash opens Chrome using <b>${esc(item.submissionEmail || D?.backlinks?.settings?.submission_email || '')}</b>.</p>`}
      <div class="bl-batch">${dirs.map((d) => `<label class="bl-batch-row">
        <input type="checkbox" ${d.selected !== false ? 'checked' : ''} data-change="seoBlBatchToggle" data-arg="${esc(item.id)}|${esc(d.id)}">
        <div class="grow">
          <div><a href="${esc(d.url)}" target="_blank" rel="noopener"><b>${esc(d.name)}</b></a> <span class="muted sm-t">${esc(d.domain)}</span></div>
          <div class="muted sm-t">${esc(d.reason || d.category)}</div>
        </div>
        ${chip(`DR ${d.dr}`, 'c-blue')}
        ${chip(d.link_type, d.link_type === 'dofollow' ? 'c-green' : 'c-gray')}
        ${chip(PRICING_LABEL[d.pricing]?.[0] ?? d.pricing, PRICING_LABEL[d.pricing]?.[1] ?? 'c-gray')}
      </label>`).join('')}</div>`;
  },
  backlink_paid(item, c) {
    h = c.h; S = c.S; D = c.data ?? {};
    const fields = fillableRows({ fillable: { fields: item.fields } }, D?.backlinks);
    return `<p class="lead"><b>${esc(item.directory?.name ?? item.title)}</b> requires payment (<b>${esc(item.price || 'Paid')}</b>). Flash did not pay or submit. Use the pre-filled values below if you want to submit &amp; pay, or Discard to skip.</p>
      ${item.notes ? `<p class="muted sm-t">${esc(item.notes)}</p>` : ''}
      ${fillableTable(fields, item.submitUrl || '')}`;
  },
};

const CHOICE_FREE = 'Use free queue (Flash submits)';
const CHOICE_PAID = 'I’ll pay & submit (show form)';
const CHOICE_SKIP = 'Skip this directory';
const AUTH_DONE = 'Done in Chrome — retry';
const HELP_RETRY = 'Try again';
const HELP_MINE = 'I listed it myself';

/** The details a directory asked for that the owner hasn't given yet (answers live in the kit's saved answers). */
function infoLeft(t: any) {
  const mat = D?.backlinks?.settings?.materials ?? {};
  const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const have = new Set(Object.entries(mat.answers ?? {}).filter(([, v]) => String(v ?? '').trim()).map(([k]) => norm(k)));
  return (t.missing ?? []).filter((m: any) => m.kind === 'file' ? !(/screenshot|image|photo|gallery|banner|cover/i.test(m.label) ? (mat.screenshot_rels ?? []).length : mat.logo_rel) : !have.has(norm(m.label)));
}
function askInfo(t: any, m: any, first: boolean) {
  const q = m.kind === 'file'
    ? `**${m.label}**${m.why ? ` (${m.why})` : ''}: upload it in SEO & AEO → Backlinks → ⋮ → Submission kit, then say **done**.`
    : `**${m.label}**${m.why ? ` (${m.why})` : ''}: what should Flash put here? It’s saved for every later directory too.`;
  h.tell(t, `${first ? `**${t.title}**\n\n${t.sub ?? ''}\n\n` : ''}${q}`, undefined, [CHOICE_SKIP]);
}

export const backlinkFlows: Record<string, Flow> = {
  seo_backlink_choice: {
    open(t, x) {
      h = x.h; S = x.S; D = x.data;
      h.tell(t, `**${t.title}**\n\n${t.sub ?? ''}\n\nWhat should Flash do?`, undefined, [CHOICE_FREE, CHOICE_PAID, CHOICE_SKIP]);
    },
    say(t, text, c) {
      h = c.h; S = c.S; D = c.data;
      if (t.status === 'done') return false;
      const s = text.trim();
      const choice = s === CHOICE_FREE || /\bfree\b/i.test(s) ? 'free' : s === CHOICE_PAID || /\bpaid|pay\b/i.test(s) ? 'paid' : s === CHOICE_SKIP || /\bskip\b/i.test(s) ? 'skip' : '';
      if (!choice) return false;
      h.call('seo', 'resolveBacklinkChoice', { directoryId: t.directoryId, choice })
        .then(async (r: any) => {
          h.finish(t, choice === 'free' ? 'Free queue chosen' : choice === 'paid' ? 'Fillable form sent' : 'Skipped',
            choice === 'free' ? 'Submitting the free queue tier now.' : choice === 'paid' ? 'Added the pre-filled form in Ready for you → Approvals so you can pay & submit.' : 'Marked this directory skipped.');
          await h.refresh(); h.render();
          if (r?.run) h.watchRun(r.run, async () => { await h.refresh(); h.render(); });
        })
        .catch((e: any) => h.tell(t, `Couldn’t do that: ${e.message}`));
      return true;
    },
  },
  seo_backlink_badge: {
    open(t, x) {
      h = x.h; S = x.S; D = x.data;
      const snip = t.badgeSnippet ? `\n\nBadge snippet:\n\`\`\`html\n${t.badgeSnippet}\n\`\`\`` : '';
      h.tell(t, `**${t.title}**\n\n${t.sub ?? ''}${snip}\n\nOnce the badge is live on your site, click below and Flash will verify it and finish the listing.`, undefined, ['Badge is live — submit', CHOICE_SKIP]);
    },
    say(t, text, c) {
      h = c.h; S = c.S; D = c.data;
      if (t.status === 'done') return false;
      const s = text.trim();
      if (/skip/i.test(s)) {
        h.call('seo', 'setBacklinkStatus', { directoryId: t.directoryId, status: 'skipped' })
          .then(async () => { h.finish(t, 'Skipped', 'Skipped this directory.'); await h.refresh(); h.render(); })
          .catch((e: any) => h.tell(t, `Error: ${e.message}`));
        return true;
      }
      if (!/badge|live|done|submit/i.test(s)) return false;
      h.call('seo', 'confirmBacklinkBadge', { directoryId: t.directoryId })
        .then(async (r: any) => {
          h.finish(t, 'Badge live', 'Verified the badge on your site. Submitting the directory listing now.');
          await h.refresh(); h.render();
          if (r?.run) h.watchRun(r.run, async () => { await h.refresh(); h.render(); });
        })
        .catch((e: any) => h.tell(t, e.message));
      return true;
    },
  },
  seo_backlink_auth: {
    open(t, x) {
      h = x.h; S = x.S; D = x.data;
      h.tell(t, `**${t.title}**\n\n${t.sub ?? ''}\n\nFinish that step in FlashForward Chrome, then tell me to retry.`, undefined, [AUTH_DONE, CHOICE_SKIP]);
    },
    say(t, text, c) {
      h = c.h; S = c.S; D = c.data;
      if (t.status === 'done') return false;
      const s = text.trim();
      if (/skip/i.test(s)) {
        h.call('seo', 'setBacklinkStatus', { directoryId: t.directoryId, status: 'skipped' })
          .then(async () => { h.finish(t, 'Skipped', 'Skipped this directory.'); await h.refresh(); h.render(); })
          .catch((e: any) => h.tell(t, `Error: ${e.message}`));
        return true;
      }
      if (!/retry|done|finished|ready|signed|logged/i.test(s)) return false;
      h.call('seo', 'retryBacklinkAuth', { directoryId: t.directoryId, note: s === AUTH_DONE ? '' : `The owner said: ${s}` })
        .then(async (r: any) => {
          h.finish(t, 'Retrying', 'Retrying the submission in Chrome now.');
          await h.refresh(); h.render();
          if (r?.run) h.watchRun(r.run, async () => { await h.refresh(); h.render(); });
        })
        .catch((e: any) => h.tell(t, e.message));
      return true;
    },
  },
};

backlinkFlows.seo_backlink_info = {
  open(t, x) {
    h = x.h; S = x.S; D = x.data;
    const left = infoLeft(t);
    if (left.length) askInfo(t, left[0], true);
    else h.tell(t, `**${t.title}**\n\nYou’ve given everything ${t.directoryName ?? 'this directory'} asked for. Say **retry** and Flash submits it.`, undefined, [HELP_RETRY, CHOICE_SKIP]);
  },
  say(t, text, c) {
    h = c.h; S = c.S; D = c.data;
    if (t.status === 'done') return false;
    const s = text.trim();
    if (s === CHOICE_SKIP) {
      h.call('seo', 'setBacklinkStatus', { directoryId: t.directoryId, status: 'skipped' })
        .then(async () => { h.finish(t, 'Skipped', 'Skipped this directory.'); await h.refresh(); h.render(); })
        .catch((e: any) => h.tell(t, `Couldn’t do that: ${e.message}`));
      return true;
    }
    const m = infoLeft(t)[0] ?? (t.missing ?? [])[0];
    if (!m) return false;
    h.call('seo', 'answerBacklinkInfo', { directoryId: t.directoryId, label: m.label, value: s })
      .then(async (r: any) => {
        await h.refresh();
        if (r?.next) { askInfo(t, r.next, false); h.render(); return; }
        h.finish(t, 'Details saved', `Saved. Flash is submitting ${t.directoryName ?? 'the directory'} again now.`);
        h.render();
        if (r?.run) h.watchRun(r.run, async () => { await h.refresh(); h.render(); });
      })
      .catch((e: any) => h.tell(t, e.message));
    return true;
  },
};

backlinkFlows.seo_backlink_help = {
  open(t, x) {
    h = x.h; S = x.S; D = x.data;
    h.tell(t, `**${t.title}**\n\n${t.sub ?? ''}\n\nTell me what to do differently (or sort it out in FlashForward Chrome) and I’ll try again, or skip it.`, undefined, [HELP_RETRY, HELP_MINE, CHOICE_SKIP]);
  },
  say(t, text, c) {
    h = c.h; S = c.S; D = c.data;
    if (t.status === 'done') return false;
    const s = text.trim();
    if (s === CHOICE_SKIP || s === HELP_MINE) {
      const status = s === CHOICE_SKIP ? 'skipped' : 'submitted';
      h.call('seo', 'setBacklinkStatus', { directoryId: t.directoryId, status })
        .then(async () => { h.finish(t, s === CHOICE_SKIP ? 'Skipped' : 'Listed by you', s === CHOICE_SKIP ? 'Skipped this directory.' : 'Marked it submitted; Flash checks for the live listing.'); await h.refresh(); h.render(); })
        .catch((e: any) => h.tell(t, `Couldn’t do that: ${e.message}`));
      return true;
    }
    h.call('seo', 'retryBacklink', { directoryId: t.directoryId, note: s === HELP_RETRY ? '' : `The owner said: ${s}` })
      .then(async (r: any) => {
        h.finish(t, 'Trying again', 'Trying it again now, with what you said.');
        await h.refresh(); h.render();
        if (r?.run) h.watchRun(r.run, async () => { await h.refresh(); h.render(); });
      })
      .catch((e: any) => h.tell(t, e.message));
    return true;
  },
};

export const backlinkActions: Record<string, (arg: string, el: HTMLElement) => void> = {
  seoBlForgetAnswer: (a) => {
    void h.call('seo', 'forgetBacklinkAnswer', { label: a })
      .then(async () => { h.toast('Forgot that answer'); await h.refresh(); h.render(); })
      .catch((e: any) => h.toast(e.message, 'alert'));
  },
  seoBlFilter: (a) => { B.filter = a as any; B.shown = 60; render(); },
  seoBlPricing: (a) => { B.pricing = a as any; B.shown = 60; render(); },
  seoBlDofollow: () => { B.dofollow = !B.dofollow; B.shown = 60; render(); },
  seoBlSearch: (a) => {
    B.search = a; B.shown = 60; render();
    requestAnimationFrame(() => {
      const el = document.getElementById('bl-search') as HTMLInputElement | null;
      if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
    });
  },
  seoBlMore: () => { B.shown += 60; render(); },
  seoBlEditToggle: () => { B.menu = ''; B.editPanel = !B.editPanel; render(); },
  seoBlAddToggle: () => { B.menu = ''; B.addPanel = !B.addPanel; render(); },
  seoBlMenu: (a) => { B.menu = B.menu === a ? '' : a; render(); },
  seoBlFill: (a) => { B.menu = ''; B.fillableId = B.fillableId === a ? '' : a; render(); },
  seoBlCloseFill: () => { B.fillableId = ''; render(); },
  seoBlUrlEdit: (a) => { B.urlEditId = B.urlEditId === a ? '' : a; render(); },
  seoBlCopy: (a) => { copyText(a, 'Copied value'); },
  seoBlCopyAll: (a) => {
    try {
      const list = JSON.parse(a) as { label: string; value: string }[];
      copyText(list.map((x) => `${x.label}: ${x.value}`).join('\n\n'), 'Copied all form fields');
    } catch { h.toast('Could not copy fields.', 'alert'); }
  },
  seoBlBatchToggle: (a, el) => {
    const [itemId, directoryId] = a.split('|');
    const selected = (el as HTMLInputElement).checked;
    void h.call('seo', 'toggleBacklinkBatchDir', { itemId, directoryId, selected })
      .then(() => h.refresh()).then(() => render())
      .catch((e) => h.toast(esc(e.message), 'alert'));
  },
  seoBlQualify: () => { B.menu = '';
    void h.runStep('seo', 'backlink_qualify')
      .then(async (r: any) => { h.toast('Matching directories to your business…', 'clock'); await h.refresh(); render(); if (r?.run) h.watchRun(r.run, async () => { await h.refresh(); render(); }); })
      .catch((e) => h.toast(esc(e.message), 'alert'));
  },
  seoBlPlanNow: () => { B.menu = '';
    void h.call('seo', 'planBacklinksNow', {})
      .then(async (r: any) => {
        if (r?.qualifying && r?.run) {
          h.toast('Matching directories to your business first…', 'clock');
          await h.refresh(); render();
          h.watchRun(r.run, async () => {
            await h.call('seo', 'planBacklinksNow', {}).catch(() => {});
            await h.refresh(); render();
          });
          return;
        }
        h.toast('Today’s directory batch is ready in Ready for you.', 'check');
        await h.refresh(); render();
      })
      .catch((e) => h.toast(esc(e.message), 'alert'));
  },
  seoBlSubmitNow: () => { B.menu = '';
    void h.call('seo', 'submitBacklinksNow', {})
      .then(async (r: any) => { h.toast('Submitting queued directories in Chrome…', 'clock'); await h.refresh(); render(); if (r?.run) h.watchRun(r.run, async () => { await h.refresh(); render(); }); })
      .catch((e) => h.toast(esc(e.message), 'alert'));
  },
  seoBlQueueOne: (a) => {
    B.menu = '';
    void h.call('seo', 'submitBacklinksNow', { directoryId: a })
      .then(async (r: any) => { h.toast('Submitting directory in Chrome…', 'clock'); await h.refresh(); render(); if (r?.run) h.watchRun(r.run, async () => { await h.refresh(); render(); }); })
      .catch((e) => h.toast(esc(e.message), 'alert'));
  },
  seoBlVerifyNow: () => { B.menu = '';
    void h.runStep('seo', 'backlink_verify')
      .then(async (r: any) => { h.toast('Checking submitted listings…', 'clock'); await h.refresh(); render(); if (r?.run) h.watchRun(r.run, async () => { await h.refresh(); render(); }); })
      .catch((e) => h.toast(esc(e.message), 'alert'));
  },
  seoBlTogglePause: () => { B.menu = '';
    const set = D?.backlinks?.settings ?? {};
    void h.call('seo', 'saveBacklinkPrefs', { email: set.submission_email, daily_limit: set.daily_limit || 3, allow_paid: !!set.allow_paid, paused: !set.paused })
      .then(async () => { h.toast(!set.paused ? 'Directory outreach paused.' : 'Directory outreach resumed.', 'check'); await h.refresh(); render(); })
      .catch((e) => h.toast(esc(e.message), 'alert'));
  },
  seoBlMark: (a) => {
    B.menu = '';
    const [directoryId, status] = a.split('|');
    void h.call('seo', 'setBacklinkStatus', { directoryId, status })
      .then(async () => { await h.refresh(); render(); h.toast('Updated directory status.', 'check'); })
      .catch((e) => h.toast(esc(e.message), 'alert'));
  },
  seoBlSaveUrl: (a, el) => {
    const url = ((el as HTMLFormElement).elements.namedItem('url') as HTMLInputElement).value.trim();
    void h.call('seo', 'setBacklinkStatus', { directoryId: a, status: 'pending', url })
      .then(async () => { B.urlEditId = ''; await h.refresh(); render(); h.toast('Saved directory URL.', 'check'); })
      .catch((e) => h.toast(esc(e.message), 'alert'));
  },
  seoBlRedraftKit: () => {
    const kw = (document.getElementById('bl-edit-kw') as HTMLInputElement | null)?.value.trim() ?? '';
    void h.runStep('seo', 'backlink_kit', kw ? { target_keywords: kw } : undefined)
      .then(async (r: any) => { h.toast('Drafting keyword-optimized submission kit…', 'clock'); await h.refresh(); render(); if (r?.run) h.watchRun(r.run, async () => { await h.refresh(); render(); }); })
      .catch((e) => h.toast(esc(e.message), 'alert'));
  },
  // Settings sit below the connections on Setup: open it and scroll to them.
  seoGoSettings: () => {
    B.menu = '';
    if (location.hash !== '#/tool/seo/setup') location.hash = '#/tool/seo/setup';
    setTimeout(() => document.getElementById('sec-settings')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 250);
  },
  seoBlSavePrefs: (_a, el) => {
    const F = el as HTMLFormElement;
    const v = (n: string) => (F.elements.namedItem(n) as HTMLInputElement)?.value ?? '';
    void h.call('seo', 'saveBacklinkPrefs', { email: v('email'), daily_limit: Number(v('daily_limit')), allow_paid: !!(F.elements.namedItem('allow_paid') as HTMLInputElement)?.checked })
      .then(async () => { await h.refresh(); render(); h.toast('Saved directory outreach settings.', 'check'); })
      .catch((e) => h.toast(esc(e.message), 'alert'));
  },
  seoBlSaveKit: (_a, el) => {
    const F = el as HTMLFormElement;
    const v = (n: string) => (F.elements.namedItem(n) as HTMLInputElement | HTMLTextAreaElement)?.value ?? '';
    const upload = async (field: string, kind: 'logo' | 'screenshot') => {
      const f = (F.elements.namedItem(field) as HTMLInputElement)?.files?.[0];
      if (!f) return;
      const b64 = await new Promise<string>((res, rej) => { const rd = new FileReader(); rd.onload = () => res(String(rd.result ?? '')); rd.onerror = () => rej(new Error('Could not read file.')); rd.readAsDataURL(f); });
      await h.call('seo', 'uploadBacklinkAsset', { kind, name: f.name, data: b64 });
    };
    void (async () => {
      await upload('logo', 'logo');
      await upload('screenshot', 'screenshot');
      await h.call('seo', 'saveBacklinkKit', {
        target_keywords: v('target_keywords'), tagline: v('tagline'), short_desc: v('short_desc'), long_desc: v('long_desc'),
        categories: v('categories'), founder_name: v('founder_name'), pricing_model: v('pricing_model'), approved: true,
      });
      B.editPanel = false;
      await h.refresh(); render();
      h.toast('Saved the submission kit.', 'check');
    })().catch((e) => h.toast(esc(e.message), 'alert'));
  },
  seoBlAddDir: (_a, el) => {
    const F = el as HTMLFormElement;
    const v = (n: string) => (F.elements.namedItem(n) as HTMLInputElement | HTMLSelectElement)?.value ?? '';
    void h.call('seo', 'addBacklinkDir', { name: v('name'), url: v('url'), category: v('category'), pricing: v('pricing') })
      .then(async () => { B.addPanel = false; F.reset(); await h.refresh(); render(); h.toast('Directory added.', 'check'); })
      .catch((e) => h.toast(esc(e.message), 'alert'));
  },
};

// Close a directory's ⋮ menu on a click outside it.
document.addEventListener('click', (e) => {
  if (B.menu && !(e.target as HTMLElement).closest('.kb')) { B.menu = ''; render(); }
});
