// Social posts: every post has a purpose, an idea that serves it, and a style that carries the idea.
// Tabs: Overview, Calendar, Ideas & Research, Plan, Styles, Results, Setup.
// Data: state() in modules/social/module.ts → c.data.
/* eslint-disable @typescript-eslint/no-explicit-any */
import './page.css';
import { register, type ViewCtx, type FlowCtx } from '../../frontend/lib/modules/index.ts';
import { weekPattern, mondayOf, weekNo, addDays as addDateDays, type PlanSettings, type Purpose } from './lib/plan.ts';
import { contrast, paletteOf, backdropCss } from './styles/look.ts';

const T = 'social';
const PC: Record<string, string> = { entertain: 'yellow', connect: 'blue', show: 'purple', prove: 'green', teach: 'orange', sell: 'red' };
const KIND: Record<string, string> = { moment: 'Moments coming up', voice: 'What buyers say', trend: 'Trends', competitor: 'Competitors', result: 'From your results' };
const PRIMARY_METRIC: Record<string, { key: string; label: string }> = {
  teach: { key: 'saves', label: 'Saves' },
  entertain: { key: 'shares', label: 'Shares' },
  connect: { key: 'comments', label: 'Comments' },
  prove: { key: 'saves', label: 'Saves' },
  show: { key: 'reach', label: 'Reach' },
  sell: { key: 'reach', label: 'Reach' },
};
const STEP: Record<string, string> = {
  research: 'Researching for next week’s posts', ideas: 'Thinking of post ideas', suggest_ideas: 'Thinking of 3 post ideas', write_post: 'Making a post', study: 'Studying competitors on Instagram',
  photos: 'Collecting your product photos', previews: 'Drawing style previews', learn: 'Learning from how posts did', measure: 'Reading how a post did',
  publish: 'Posting on Instagram', check_instagram: 'Opening your Instagram in Chrome',
};
const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const LIVE = ['queued', 'running'];
const IMG = /\.(png|jpe?g|webp)$/i;
/** Names for the parts of a style's content, in the word editor. */
const PART: Record<string, string> = { ending: 'Last slide', line: 'line', cta: 'button', hook: 'Cover', points: 'Point', tweets: 'Card', pages: 'Page', slides: 'Slide', messages: 'Message',
  top: 'top', bottom: 'bottom', text: 'text', title: 'Title', worry: 'The worry', answer: 'The answer', facts: 'The facts', small: 'Small line', contact: 'Chat name', time: 'time' };

// What you're looking at, kept while the page re-renders (reset when switching businesses).
const ui = {
  bizId: 0,
  view: 'month' as 'week' | 'month',
  week: 0,
  month: 0,
  open: 0,
  dayPick: {} as Record<string, number>,
  sdSlide: 0,
  draft: null as any,
  savingPlan: false,
  edits: {} as Record<string, string>,
  editItem: '',
  textScale: 1,
  captionDraft: '',
  captionItem: '',
  redoBusy: '',
  rewriteBusy: '',
  unapproveBusy: '',
  stylePickItem: '',
  stylePickSel: '',
  styleModal: null as null | { id: string; images: string[]; loading: boolean; error: string },
  musicModal: null as null | { itemId: string; query: string; tracks: any[]; loading: boolean; error: string; playingUrl: string; saving?: boolean; req?: number },
  clipModal: null as null | { itemId: string; maker: string; query: string; clips: any[]; loading: boolean; error: string; busyClip: string },
  /** Reference posts per style (from the `refs` route), for the style picker. */
  refs: null as null | Record<string, string[]>,
  createModal: null as null | {
    step: 'style' | 'details'; kind: 'all' | 'post' | 'reel'; picked: boolean;
    clip: string; clipOpen: boolean; clips: any[]; clipsLoading: boolean; clipQuery: string;
    ideaId: number; ideaTitle: string;
    purpose: string; ending: string; style: string; note: string;
    when: 'now' | 'custom' | 'plan'; day: string; at: string;
    audio: any; audioQuery: string; audioTracks: any[]; audioLoading: boolean; audioSearched: boolean; audioError: string; audioReq: number; playingUrl: string; busy: boolean;
  },
  docId: 0,
  lessonsEdit: null as string | null,
  savingLessons: false,
  metricOpen: '',
  loop: '',
  brand: null as any,
  openIdea: 0,
  noteKind: '',
  notesAll: false,
  lib: { kind: 'all', state: 'ready', purpose: 'all', group: 'all' },
  phSel: null as string[] | null,
};
let C: ViewCtx; // the latest context, for actions

function syncBiz(bid?: number) {
  if (!bid || ui.bizId === bid) return;
  ui.bizId = bid;
  ui.week = 0; ui.month = 0; ui.open = 0; ui.dayPick = {}; ui.sdSlide = 0;
  ui.draft = null; ui.savingPlan = false;
  ui.edits = {}; ui.editItem = ''; ui.textScale = 1; ui.captionDraft = ''; ui.captionItem = '';
  ui.redoBusy = ''; ui.rewriteBusy = ''; ui.unapproveBusy = '';
  ui.stylePickItem = ''; ui.stylePickSel = ''; ui.styleModal = null;
  ui.musicModal = null; ui.clipModal = null; ui.createModal = null;
  ui.docId = 0; ui.lessonsEdit = null; ui.savingLessons = false; ui.metricOpen = ''; ui.loop = ''; ui.brand = null; ui.openIdea = 0; ui.noteKind = ''; ui.notesAll = false; ui.phSel = null;
}

// Example Reels in the Styles tab play while they're on screen, and load only then.
if (typeof window !== 'undefined' && 'IntersectionObserver' in window) {
  const io = new IntersectionObserver((es) => es.forEach((en) => {
    const v = en.target as HTMLVideoElement;
    if (en.isIntersecting) { if (!v.getAttribute('src')) v.src = v.dataset.src ?? ''; void v.play().catch(() => {}); } else v.pause();
  }), { rootMargin: '150px' });
  const seen = new WeakSet<Element>();
  new MutationObserver(() => document.querySelectorAll('video[data-pv]').forEach((v) => { if (!seen.has(v)) { seen.add(v); io.observe(v); } }))
    .observe(document.documentElement, { childList: true, subtree: true });
}

// Focus-to-slide sync when editing slide copy in Ready for you, plus Escape to close modals.
if (typeof document !== 'undefined') {
  document.addEventListener('focusin', (ev) => {
    const el = ev.target as HTMLElement | null;
    const cpath = el?.dataset?.cpath;
    const nAttr = el?.dataset?.slideIdx;
    if (!cpath || nAttr == null || !C?.S?.editing) return;
    const target = Number(nAttr);
    if (!Number.isFinite(target) || C.S.slide === target) return;
    C.S.slide = target;
    // Update the preview slide & thumbnails in place so the drawer scroll & cursor don't jump.
    const box = document.querySelector('.rdr .post-ig, .item .post-ig');
    const thumbs = box?.querySelectorAll<HTMLButtonElement>('.pv-th');
    const thumbImg = thumbs?.[target]?.querySelector('img');
    const mainImg = box?.querySelector<HTMLImageElement>('.slide.img > img');
    if (box && thumbs?.length && mainImg && thumbImg) {
      mainImg.src = thumbImg.src;
      mainImg.alt = `Slide ${target + 1} of ${thumbs.length}`;
      const navSpan = box.querySelector('.slide-n span');
      if (navSpan) navSpan.textContent = `${target + 1} / ${thumbs.length}`;
      thumbs.forEach((b, idx) => b.classList.toggle('on', idx === target));
    } else {
      C.h.render();
    }
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && (ui.stylePickItem || ui.styleModal || ui.musicModal || ui.clipModal || ui.createModal)) {
      ui.stylePickItem = ''; ui.stylePickSel = ''; ui.styleModal = null;
      ui.musicModal = null; ui.clipModal = null; ui.createModal = null;
      stopPreviewAudio();
      C?.h?.render();
      return;
    }
    if (ev.key === 'Enter') {
      const target = ev.target as HTMLInputElement | null;
      if (target?.id === 'soc-cr-mus-q' && ui.createModal) {
        ev.preventDefault();
        runCreateAudioSearch(target.value);
      } else if (target?.id === 'soc-mus-q' && ui.musicModal) {
        ev.preventDefault();
        runMusicModalSearch(target.value);
      }
    }
  });
  // Keep a Reel's <video> and its attached IG Audio API <audio> track playing in sync.
  const syncAudio = (v: HTMLVideoElement, act: 'play' | 'pause' | 'seek') => {
    const a = v.closest('.post-ig, .sd-pv-wrap')?.querySelector<HTMLAudioElement>('audio[data-reel-audio]');
    if (!a) return;
    if (act === 'pause') { a.pause(); return; }
    const d = Number.isFinite(a.duration) && a.duration > 0 ? a.duration : 0;
    if (d) a.currentTime = v.currentTime % d;
    if (act === 'play' || !v.paused) void a.play().catch(() => {});
  };
  document.addEventListener('play', (ev) => { const t = ev.target as HTMLVideoElement; if (t?.dataset?.reelSync) syncAudio(t, 'play'); }, true);
  document.addEventListener('pause', (ev) => { const t = ev.target as HTMLVideoElement; if (t?.dataset?.reelSync) syncAudio(t, 'pause'); }, true);
  document.addEventListener('seeked', (ev) => { const t = ev.target as HTMLVideoElement; if (t?.dataset?.reelSync) syncAudio(t, 'seek'); }, true);
}

let previewAud: HTMLAudioElement | null = null;
function stopPreviewAudio() {
  if (previewAud) { previewAud.pause(); previewAud = null; }
}
function togglePreviewAudio(url: string, onEnd: () => void) {
  if (previewAud && previewAud.src === url && !previewAud.paused) { stopPreviewAudio(); return false; }
  stopPreviewAudio();
  const a = new Audio(url);
  previewAud = a;
  a.addEventListener('ended', () => { if (previewAud === a) { previewAud = null; onEnd(); } });
  void a.play().catch(() => {});
  return true;
}

// ---------------------------------------------------------------- small helpers
const e = (s: unknown) => C.h.esc(String(s ?? ''));
const ic = (n: string, s = 13, cls = '') => C.h.icon(n, s, cls);
const pname = (p: string) => C.data?.purposes?.[p]?.name ?? p;
const pchip = (p: string, ending = '') => p ? `<span class="chip c-${PC[p] ?? 'gray'}">${e(pname(p))}${ending ? ` → ${e(pname(ending))}` : ''}</span>` : '';
function styleBadge(spec: string) {
  if (!spec) return '';
  if (spec === '@reel') return 'Any Reel';
  if (spec === '@post') return 'Any image';
  return (C.data?.styles ?? []).find((x: any) => x.id === spec)?.name ?? spec;
}
function styleSelectOpts(purpose: string, cur = '', autoLabel = 'Let Flash choose') {
  const all = ((C.data?.styles ?? []) as any[]).filter((s) => s.usable);
  const fit = purpose ? all.filter((s) => s.purposes.includes(purpose)) : all;
  const other = purpose ? all.filter((s) => !s.purposes.includes(purpose)) : [];
  const opt = (s: any) => `<option value="${e(s.id)}" ${cur === s.id ? 'selected' : ''}>${e(s.name)} (${s.kind === 'reel' ? 'Reel' : 'Post'})</option>`;
  return `<option value="" ${!cur ? 'selected' : ''}>${e(autoLabel)}</option>
    <option value="@reel" ${cur === '@reel' ? 'selected' : ''}>Any Reel (video)</option>
    <option value="@post" ${cur === '@post' ? 'selected' : ''}>Any image post</option>
    ${fit.length ? `<optgroup label="${purpose ? `Fits ${e(pname(purpose))}` : 'Ready styles'}">${fit.map(opt).join('')}</optgroup>` : ''}
    ${other.length ? `<optgroup label="Other styles">${other.map(opt).join('')}</optgroup>` : ''}`;
}
const fmtDur = (ms: number) => {
  const s = Math.round(ms / 1000);
  return s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '';
};
const fmtLabel = (f: string) => ({ reel: 'Reel', carousel: 'Carousel', single: 'Single' }[f] ?? f);
const dateOf = (d: string) => new Date(`${d}T12:00:00`);
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (d: string, n: number) => { const x = dateOf(d); x.setDate(x.getDate() + n); return ymd(x); };
const monday = (d: string) => addDays(d, -((dateOf(d).getDay() + 6) % 7));
const dayLabel = (d: string, o: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }) => dateOf(d).toLocaleDateString('en-GB', o);
const stamp = (t: string | null) => (t ? new Date(t).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const live = () => (C.S.activity ?? []).filter((r: any) => r.tool === T && LIVE.includes(r.status));
const busy = (step: string) => live().some((r: any) => r.step === step);
const posts = (st?: string) => [...(C.S.ready ?? []), ...(C.S.approved ?? [])].filter((r: any) => r.tool === T && r.kind === 'post' && (!st || r.status === st));
/** Posting is connected for this post: Instagram API + image host (or direct video for Reels). */
const postOn = (r?: any) => !!(C.h.conn('instagram_api')?.on && (r?.format === 'reel' || C.h.conn('imgbb')?.on));
const postTargets = (r?: any): ('instagram' | 'x')[] => Array.isArray(r?.targets) ? r.targets.filter((x: unknown): x is 'instagram' | 'x' => x === 'instagram' || x === 'x') : [];
const willAutoPost = (r?: any) => postOn(r) || postTargets(r).length > 0;
const agentShort = () => String(C.S?.agent?.short || 'Claude');
const agentReady = () => C.S?.agent?.browser === 'connected';
function postTargetRow(it: any) {
  if (!it || ['scheduled', 'posted'].includes(it.status)) return '';
  const agent = agentShort();
  const targets = postTargets(it);
  const open = C.S?.shareOpen === it.id;
  const apiIg = postOn(it) && !targets.includes('instagram');
  const chips = [
    ...targets.map((t) => `<button type="button" class="pw-chip" data-act="togglePostTarget" data-arg="${e(`${it.id}|${t}`)}" title="Remove ${t === 'instagram' ? 'Instagram' : 'X'}">${ic(t === 'instagram' ? 'instagram' : 'xBrand', 12)} ${t === 'instagram' ? 'Instagram' : 'X'} ${ic('x', 11)}</button>`),
    ...(apiIg ? ['<span class="pw-chip muted-chip">Instagram (API)</span>'] : []),
    ...(!targets.length && !apiIg ? ['<span class="muted sm-t">Manual (download &amp; copy)</span>'] : []),
  ].join('');
  const pop = open ? `<div class="pw-pop" role="group" aria-label="Choose where ${e(agent)} posts this"><div class="pw-pop-h"><b>Post with ${e(agent)} in Chrome</b><button type="button" class="icon-btn" data-act="togglePostPicker" data-arg="${e(it.id)}" aria-label="Close">${ic('x', 13)}</button></div><div class="pw-opts">${(['instagram', 'x'] as const).map((id) => {
    const on = targets.includes(id);
    const name = id === 'instagram' ? 'Instagram' : 'X';
    return `<button type="button" class="pw-opt${on ? ' on' : ''}" aria-pressed="${on}" data-act="togglePostTarget" data-arg="${e(`${it.id}|${id}`)}"><span class="pw-chk">${on ? ic('check', 12) : ''}</span>${ic(id === 'instagram' ? 'instagram' : 'xBrand', 14)}<span>${name}</span></button>`;
  }).join('')}</div>${!agentReady() ? '<p class="muted sm-t">Connect Chrome in <a href="#/agent">Settings → Agent and Chrome</a> before it posts.</p>' : ''}<p class="muted sm-t">Saved on this post. Approve to schedule it.</p></div>` : '';
  return `<p class="rd-l">Post to</p><div class="pw-wrap"><div class="pw-inline">${chips}<button type="button" class="btn sm${open ? ' on' : ''}" data-act="togglePostPicker" data-arg="${e(it.id)}" aria-expanded="${open}">${ic('sparkle', 13)} Post with ${e(agent)} ${ic('chevron', 11, open ? 'pw-up' : 'pw-down')}</button></div>${pop}</div>`;
}
const noProfile = () => !(C.S.biz ?? []).some((s: any) => s.facts?.length);
const num = (n: number | null | undefined) => (n == null ? '–' : n >= 10000 ? `${Math.round(n / 1000)}k` : n.toLocaleString());

/** Start a step (a manual one, or the dashboard's own `social/<what>` routes) and refresh when it ends. */
async function start(what: string, input: Record<string, unknown> = {}, done?: (r: any) => void) {
  try {
    const { run } = what === 'make' ? await C.h.call(T, 'make', input) : await C.h.runStep(T, what, input);
    await C.h.refresh(); C.h.render();
    C.h.watchRun(run, async (r) => {
      await C.h.refresh();
      if (done) done(r);
      else if (r.status === 'done') C.h.toast(e(r.summary), 'sparkle');
      else if (r.status === 'failed') C.h.toast(`Didn’t work: ${e(r.error)}`, 'alert');
      C.h.render();
    });
  } catch (er: any) { C.h.toast(`Couldn’t start: ${e(er.message)}`, 'alert'); }
}
async function call(name: string, body: unknown, ok?: string) {
  try {
    const r = await C.h.call(T, name, body);
    await C.h.refresh();
    if (ok) C.h.toast(ok, 'check');
    C.h.render();
    return r;
  } catch (er: any) { C.h.toast(e(er.message), 'alert'); return null; }
}
const runBtn = (what: string, label: string, icon: string, o: { primary?: boolean; off?: string; step?: string; arg?: string } = {}) =>
  o.off ? `<button class="btn sm" disabled title="${e(o.off)}">${ic(icon)} ${label}</button>`
    : busy(o.step ?? what) ? `<button class="btn sm" disabled><i class="rn-spin"></i> ${label}</button>`
    : `<button class="btn sm${o.primary ? ' primary' : ''}" data-act="socStart" data-arg="${e(o.arg ?? what)}">${ic(icon)} ${label}</button>`;
const runsCard = (steps?: string[]) => {
  // Queued future `publish` runs live in "Going up on Instagram" (with Take back), not in "Flash is working" with Stop.
  const l = live().filter((r: any) => (!steps || steps.includes(r.step)) && !(r.step === 'publish' && r.status === 'queued'));
  return l.length ? `<section class="card"><h3>Flash is working</h3>${l.map((r: any) => C.h.runCard({ run: r.id, kind: r.step, title: STEP[r.step] ?? r.step })).join('')}</section>` : '';
};

// ---------------------------------------------------------------- a post, small
function postThumb(item: any, slot: any, size: 'card' | 'mini' = 'card') {
  if (item?.images?.[0]) return `<img class="sp-img" src="${e(item.images[0])}" alt="" loading="lazy">`;
  const p = slot?.purpose ?? item?.purpose ?? '';
  const does = C.data?.purposes?.[p]?.does ?? '';
  return `<div class="sp-ph p-${PC[p] ?? 'gray'}">${size === 'card' ? `<b>${e(pname(p))}</b><span>${e(does)}</span>` : ''}</div>`;
}
// A post that waits on the business's settings, not on Flash: no spinner, and why (the full reason is its title).
const HELD: Record<string, string> = { quiet: 'Paused: quiet hours', paused: 'Paused', limit: 'Waits for tomorrow' };
const spin = (s: any) => (s.making && !s.held ? '<i class="rn-spin"></i> ' : '');
const heldTip = (s: any) => (s.making && s.held ? ` title="${e(s.held.reason)}"` : '');
function isMissed(r: any) {
  if (!r || r.status !== 'approved' || !r.missed?.at) return false;
  if (new Date(r.missed.at).getTime() > Date.now()) return false;
  const s = r.slot ? slotOf(String(r.slot)) : null;
  if (s && new Date(`${s.day}T${s.at}:00`).getTime() > Date.now() + 60_000) return false;
  return true;
}
function slotFutureAt(r: any) {
  const s = r?.slot ? slotOf(String(r.slot)) : null;
  return s && new Date(`${s.day}T${s.at}:00`).getTime() > Date.now() + 60_000 ? s : null;
}
function slotStatus(s: any) {
  const it = s.item;
  if (s.state === 'skipped') return ['Skipped', 'gray'];
  if (s.making && s.held) return [HELD[s.held.kind] ?? 'Waiting', 'gray'];
  if (s.making) return ['Making…', 'purple'];
  if (it) {
    if (isMissed(it)) return ['Missed time', 'orange'];
    return ({ ready: ['Waiting for you', 'orange'], approved: ['Approved', 'green'], scheduled: ['Scheduled', 'blue'], posted: ['Posted', 'green'], failed: ['Didn’t post', 'red'] } as any)[it.status] ?? [it.status, 'gray'];
  }
  if (s.day < C.data.today) return ['No post', 'gray'];
  return s.idea ? ['Idea ready', 'gray'] : ['Planned', 'gray'];
}
function slotCard(s: any) {
  const [st, col] = slotStatus(s);
  const stPin = !s.item && s.style ? styleBadge(s.style) : '';
  return `<button class="sp p-${PC[s.purpose] ?? 'gray'}${s.state === 'skipped' ? ' off' : ''}${ui.open === s.id ? ' on' : ''}" data-act="socOpen" data-arg="${s.id}" aria-label="${e(`${dayLabel(s.day)} ${s.at}: ${pname(s.purpose)}`)}">
      <span class="sp-top"><span class="sp-at">${e(s.at)}</span>${pchip(s.purpose, s.ending)}</span>
      ${postThumb(s.item, s)}
      <span class="sp-t">${e(s.item?.title ?? s.idea?.title ?? '')}</span>
      <span class="row wrap">${stPin ? `<span class="chip c-purple">${e(stPin)}</span>` : ''}<span class="chip c-${col}"${heldTip(s)}>${spin(s)}${e(st)}</span></span></button>`;
}

/** The posts on one day, in time order (skipped days left out), so the drawer steps only through that day. */
function daySlots(day: string) {
  return ((C.data?.slots ?? []) as any[])
    .filter((s) => s.day === day && s.state !== 'skipped')
    .sort((a, b) => String(a.at).localeCompare(String(b.at)) || a.id - b.id);
}
function drawerNav(s: any) {
  const list = daySlots(s.day);
  const i = list.findIndex((x) => x.id === s.id);
  return { prev: i > 0 ? list[i - 1] : null, next: i >= 0 && i < list.length - 1 ? list[i + 1] : null, n: i + 1, total: list.length };
}

// ---------------------------------------------------------------- Overview
// The weekly loop sits on top: it's what Social posts does for the owner. Eight stages; the one where the work is now
// is marked and open below, with this week's real proof (findings, ideas, posts, results). Under it: what Flash
// learned and what that changed in next week's plan. A new business sees its first week instead.
type St = 'done' | 'live' | 'you' | 'next' | 'idle';
type Stage = { id: string; name: string; who: string; what: string; now: string; short: string; st: St; link: string; icon: string };
function stages(): Stage[] {
  const p = C.data.pipeline;
  const posting = postOn();
  return [
    { id: 'research', name: 'Research', who: 'Flash', icon: 'search', link: 'ideas', what: 'Looks for what’s coming up, what your buyers say and what competitors post.',
      now: p.research.findings ? `${p.research.findings} findings this week` : p.research.last ? `Last ${stamp(p.research.last)}` : 'Not yet', short: p.research.findings ? `${p.research.findings} found` : p.research.last ? shortAt(p.research.last) : 'Not yet', st: p.research.findings ? 'done' : 'idle' },
    { id: 'plan', name: 'Plan', who: 'Flash', icon: 'calendar', link: 'plan', what: 'Lays out four weeks of posts. Each has a purpose: entertain, connect, show, prove, teach or sell.',
      now: p.plan.planned ? `${p.plan.planned} posts planned` : 'Nothing planned yet', short: p.plan.planned ? `${p.plan.planned} planned` : 'Not yet', st: p.plan.planned ? 'done' : 'idle' },
    { id: 'ideas', name: 'Ideas', who: 'Flash', icon: 'sparkle', link: 'ideas', what: 'Writes an idea for each day, built on the research.',
      now: p.ideas.open ? `${p.ideas.ready} ready, ${p.ideas.open} to write` : p.ideas.ready ? 'Next 9 days covered' : 'Not yet', short: p.ideas.open ? `${p.ideas.open} to write` : p.ideas.ready ? '9 days covered' : 'Not yet', st: p.ideas.open ? 'next' : p.ideas.ready ? 'done' : 'idle' },
    { id: 'make', name: 'Make', who: 'Flash', icon: 'edit', link: 'calendar', what: 'The day before, writes the post in a style that fits, draws the slides and checks them.',
      now: p.make.live ? `${p.make.live} being made now` : p.make.next ? `Next: ${dayLabel(p.make.next.day)}` : 'Nothing due', short: p.make.live ? 'Making now' : p.make.next ? dayLabel(p.make.next.day) : 'Nothing due', st: p.make.live ? 'live' : p.make.next ? 'next' : 'idle' },
    { id: 'you', name: 'You approve', who: 'You', icon: 'check', link: '', what: 'Nothing goes out until you say yes. Edit the words, try another style, or discard it with a reason.',
      now: p.you.waiting ? `${p.you.waiting} waiting for you` : 'Nothing waiting', short: p.you.waiting ? `${p.you.waiting} waiting` : 'All clear', st: p.you.waiting ? 'you' : 'done' },
    { id: 'post', name: 'Post', who: posting ? 'Automatic' : 'You', icon: 'send', link: 'calendar', what: posting ? 'Goes up on Instagram at its planned time.' : 'Download it and post it yourself, or connect Instagram and it goes up on its own.',
      now: p.post.next ? `Next ${stamp(p.post.next)}` : p.post.posted ? `${p.post.posted} posted` : 'Nothing yet', short: p.post.next ? shortAt(p.post.next) : p.post.posted ? `${p.post.posted} posted` : 'Nothing yet', st: p.post.next ? 'next' : p.post.posted ? 'done' : 'idle' },
    { id: 'measure', name: 'Measure', who: 'Automatic', icon: 'chart', link: 'results', what: 'Reads reach, saves, shares and comments 48 hours and 7 days after.',
      now: p.measure.posted ? `${p.measure.measured} of ${p.measure.posted} read` : 'After the first post', short: p.measure.posted ? `${p.measure.measured} of ${p.measure.posted} read` : 'After 1st post', st: p.measure.posted && p.measure.measured >= p.measure.posted ? 'done' : p.measure.posted ? 'next' : 'idle' },
    { id: 'learn', name: 'Learn', who: 'Flash', icon: 'book', link: 'results', what: 'Every Sunday, turns results and your choices into lessons, and changes next week’s mix of posts.',
      now: p.learn.last ? `Last ${stamp(p.learn.last)}` : 'First one on Sunday', short: p.learn.last ? shortAt(p.learn.last) : 'Sunday', st: p.learn.last ? 'done' : 'idle' },
  ];
}
/** Where the work is now: you (if posts wait), a stage being made, else the first stage that's next. */
function nowStage(list: Stage[]) {
  return (list.find((s) => s.st === 'you') ?? list.find((s) => s.st === 'live') ?? list.find((s) => s.st === 'next') ?? list.find((s) => s.st === 'idle') ?? list[list.length - 1]).id;
}
const shortAt = (t: string) => new Date(t).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
const stageHref = (s: Stage) => (s.id === 'you' ? '#/ready' : `#/tool/social/${s.link}`);
const thumbs = (list: any[], n = 4) => list.slice(0, n).map((r) => `<a class="lp-th" href="${r.status === 'ready' ? `#/ready/${e(r.id)}` : `#/tool/social/calendar`}" title="${e(r.title)}">${r.images?.[0] ? `<img src="${e(r.images[0])}" alt="" loading="lazy">` : `<span class="sp-ph p-${PC[r.purpose] ?? 'gray'}"></span>`}</a>`).join('');
const bestOf = (m: any) => m?.['7d'] ?? m?.['48h'] ?? null;
/** This week's proof for one stage. */
function stageProof(id: string) {
  const d = C.data;
  const p = d.pipeline;
  const ahead = (d.slots ?? []).filter((s: any) => s.day >= d.today && s.state !== 'skipped');
  const empty = (t: string) => `<p class="muted sm-t">${t}</p>`;
  if (id === 'research') {
    const found = (d.notes ?? []).filter((n: any) => n.kind !== 'result').slice(0, 3);
    return found.length ? `<ul class="lp-list">${found.map((n: any) => `<li><span class="lp-k">${e(KIND[n.kind] ?? n.kind)}</span>${e(n.text)}</li>`).join('')}</ul>
      ${d.week?.read ? `<p class="muted sm-t">Also read ${d.week.read} competitor posts this week.</p>` : ''}` : empty('No findings yet. The first research runs as soon as your business profile is ready.');
  }
  if (id === 'plan') {
    const counts = Object.entries(d.counts ?? {}).filter(([, n]) => Number(n) > 0);
    return counts.length ? `<div class="row wrap lp-mix">${counts.map(([k, n]) => `<span class="chip c-${PC[k] ?? 'gray'}">${n}× ${e(pname(k))}</span>`).join('')}</div>
      <p class="muted sm-t">${d.plan?.perWeek ?? ''} posts a week${d.plan?.by === 'me' ? ', in the mix you set' : `, mixed for your goal: ${e(d.goals?.[d.plan?.goal]?.name ?? '')}`}.</p>
      ${p.learn.changed ? `<p class="lp-changed">${ic('loop', 12)} Changed by results: ${e(p.learn.changed)}</p>` : ''}` : empty('Nothing planned yet.');
  }
  if (id === 'ideas') {
    const next = ahead.filter((s: any) => s.idea || s.item).slice(0, 3);
    return next.length ? `<ul class="lp-list">${next.map((s: any) => `<li><span class="lp-k">${e(dayLabel(s.day))}</span>${pchip(s.purpose)} ${e(s.item?.title ?? s.idea?.title ?? '')}</li>`).join('')}</ul>` : empty('No ideas yet. They come after the research.');
  }
  if (id === 'make') {
    const made = (d.slots ?? []).filter((s: any) => s.item?.images?.length).sort((a: any, b: any) => b.day.localeCompare(a.day)).map((s: any) => s.item);
    const nxt = p.make.next;
    return `${made.length ? `<div class="lp-ths">${thumbs(made)}</div>` : ''}${nxt ? `<p class="muted sm-t">Next to make: ${e(dayLabel(nxt.day))}, ${e(nxt.at)}.</p>` : made.length ? '' : empty('Nothing made yet.')}`;
  }
  if (id === 'you') {
    const w = posts('ready');
    return w.length ? `<div class="lp-ths">${thumbs(w)}</div><a class="btn sm primary" href="#/ready">Review ${w.length === 1 ? 'it' : `all ${w.length}`}</a>`
      : empty('Nothing waiting. This is your only job in the loop: a quick look and a yes.');
  }
  if (id === 'post') {
    const last = (d.posts ?? []).filter((r: any) => r.status === 'posted').sort((a: any, b: any) => String(b.done_at).localeCompare(String(a.done_at)))[0];
    return `${p.post.next ? `<p class="sm-t">Next goes up ${e(stamp(p.post.next))}.</p>` : ''}${last ? `<p class="muted sm-t">Last posted: “${e(last.title)}”, ${e(stamp(last.done_at))}${last.permalink ? ` · <a href="${e(last.permalink)}" target="_blank" rel="noopener">Open on Instagram</a>` : ''}.</p>` : ''}${!p.post.next && !last ? empty(postOn() ? 'Nothing posted yet.' : 'Nothing posted yet. Connect Instagram posting in Setup and approved posts go up on their own.') : ''}`;
  }
  if (id === 'measure') {
    const best = (d.posts ?? []).filter((r: any) => bestOf(r.metrics)).sort((a: any, b: any) => (bestOf(b.metrics).reach ?? 0) - (bestOf(a.metrics).reach ?? 0))[0];
    if (!best) return empty('Results come 48 hours after the first post goes up.');
    const m = bestOf(best.metrics);
    return `<div class="lp-best">${thumbs([best], 1)}<div><b>Best so far: “${e(best.title)}”</b>
      <p class="muted sm-t">${num(m.reach)} reached · ${num(m.saves)} saves · ${num(m.shares)} shares · ${num(m.comments)} comments</p></div></div>`;
  }
  return learnBody(true);
}
/** What Flash learned last, and what it changed: the loop closing. */
function learnBody(full = false) {
  const l = C.data.pipeline.learn;
  if (!l.lessons?.length) return `<p class="muted sm-t">Flash’s first lessons come once 2 posts have results. From then on, every Sunday it learns what worked and changes next week’s mix of posts.</p>`;
  const shown = full ? l.lessons : l.lessons.slice(0, 2);
  return `<ul class="lp-list">${shown.map((x: any) => `<li>${e(x.text)}</li>`).join('')}</ul>
    ${l.changed ? `<p class="lp-changed">${ic('loop', 12)} What it changed in your plan: ${e(l.changed)}</p>` : l.from === 'competitors' ? '<p class="muted sm-t">From competitors’ posts. Lessons from your own results come once 2 posts are measured.</p>' : ''}`;
}
/** One line of what this week's loop did, in counts (no estimates). */
function weekLine() {
  const w = C.data.week;
  if (!w) return '';
  const pl = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const flash = [w.found && `found ${pl(w.found, 'thing')} worth posting about`, w.read && `read ${pl(w.read, 'competitor post')}`,
    w.ideas && `wrote ${pl(w.ideas, 'idea')}`, w.made && `made ${pl(w.made, 'post')}`].filter(Boolean) as string[];
  const you = [w.approved && `you approved ${w.approved}`, w.posted && `${pl(w.posted, 'post')} went up`].filter(Boolean) as string[];
  if (!flash.length && !you.length) return '';
  return `<p class="lp-week"><b>This week</b> ${flash.length ? `Flash ${flash.join(', ')}` : ''}${flash.length && you.length ? '; ' : ''}${you.join(', ')}.</p>`;
}
/** A new business: what happens in its first week, by day. */
function firstWeek() {
  const p = C.data.pipeline;
  const first = p.make.next?.day as string | undefined;
  const sun = addDays(monday(C.data.today), 6);
  const rows: [string, string][] = [
    ['Today', 'Flash researches what’s coming up, what your buyers say and what competitors post, then writes ideas.'],
    [first ? dayLabel(addDays(first, -1)) : 'The day before', 'It makes your first post: words, slides and a check.'],
    [first ? dayLabel(first) : 'Its day', `You approve it, and it goes up${postOn() ? ' on Instagram on its own' : ' when you post it'}.`],
    [first ? dayLabel(addDays(first, 2)) : '2 days later', 'Flash reads how it did: reach, saves, shares, comments.'],
    [first && addDays(first, 2) <= sun ? dayLabel(sun) : 'Then every Sunday', 'Once 2 posts have results, it learns what worked and changes next week’s plan.'],
  ];
  return `<div class="lp-first"><b>Your first week</b><ol>${rows.map(([when, what]) => `<li><span class="lp-k">${e(when)}</span>${e(what)}</li>`).join('')}</ol></div>`;
}
function loopCard() {
  const p = C.data.pipeline;
  const list = stages();
  const now = nowStage(list);
  const sel = list.find((s) => s.id === ui.loop) ?? list.find((s) => s.id === now)!;
  const fresh = !p.post.posted && !p.you.waiting && !p.ideas.ready;
  const selI = list.indexOf(sel);
  return `<section class="card lp">
    <div class="sec-h"><h3>Your weekly loop</h3><a class="btn sm ghost" href="#/tool/social/plan">${ic('sliders')} Plan</a></div>
    <p class="lp-lead">Flash researches, plans, writes and makes your Instagram posts, reads how they did, and gets better every week. Your part is one step: say yes.</p>
    ${fresh ? '' : weekLine()}
    <ol class="lp-step" aria-label="The weekly loop">${list.map((s) => {
      const cls = ['lp-i', `lp-${s.st}`, s.id === sel.id && 'on', s.id === now && 'is-now', s.id === 'you' && 'is-you'].filter(Boolean).join(' ');
      return `<li class="${cls}"><button data-act="socLoop" data-arg="${s.id}" aria-pressed="${s.id === sel.id}" aria-label="${e(`${s.name}: ${s.now}`)}">
        <span class="lp-c" aria-hidden="true">${s.st === 'live' ? '<i class="rn-spin"></i>' : ic(s.icon, 14)}</span>
        <span class="lp-tx">${s.id === now ? '<span class="lp-now">Now</span>' : ''}<b>${e(s.name)}</b><span class="lp-st lp-sh">${e(s.short)}</span><span class="lp-st lp-lg">${e(s.now)}</span></span></button></li>`;
    }).join('')}</ol>
    <div class="lp-back"><span>${ic('loop', 12)} What Flash learns shapes next week’s plan</span></div>
    ${fresh ? firstWeek() : `<div class="lp-detail" style="--at:${((selI + 0.5) / list.length) * 100}%">
      <div class="lp-dh"><span class="lp-di">${ic(sel.icon, 14)}</span><div class="grow"><b>${e(sel.name)}</b> <span class="lp-who">${e(sel.who)}</span><p class="muted sm-t">${e(sel.what)}</p></div>
        <a class="btn sm ghost" href="${stageHref(sel)}">${sel.id === 'you' ? 'Ready for you' : 'Open'} ${ic('chevron', 12)}</a></div>
      ${stageProof(sel.id)}</div>`}
    ${fresh || sel.id === 'learn' ? '' : `<div class="lp-learn"><div class="lp-lh">${ic('book', 14)} <b>What Flash learned</b>${p.learn.last ? `<span class="muted sm-t">${e(stamp(p.learn.last))}</span>` : ''}</div>${learnBody()}</div>`}
  </section>`;
}
const takeBackBtn = (id: string) => {
  const busy = ui.unapproveBusy === id;
  return `<button class="btn sm ghost" data-act="socUnapprove" data-arg="${e(id)}" title="Move back to Ready for you" ${busy ? 'disabled' : ''}>${busy ? '<i class="rn-spin"></i> Taking back…' : 'Take back'}</button>`;
};
function postKit(r: any) {
  const dl = (i: number) => `${r.images[i]}?download=${encodeURIComponent(`${(r.title || 'post').toLowerCase().replace(/[^\w]+/g, '-').slice(0, 40)}-${i + 1}.png`)}`;
  const mine = `<button class="btn sm${r.status === 'failed' ? '' : ' primary'}" data-act="markPosted" data-arg="${e(r.id)}">${ic('check')} I posted it</button>`;
  const back = ['approved', 'scheduled', 'failed'].includes(r.status) ? takeBackBtn(r.id) : '';
  const missed = isMissed(r);
  const futureSlot = !missed ? slotFutureAt(r) : null;
  const state = r.status === 'scheduled' ? `<span class="chip c-blue">${ic('clock', 12)} ${r.run_at && new Date(r.run_at).getTime() > Date.now() ? `Goes up ${e(stamp(r.run_at))}` : 'Posting…'}</span>${back}`
    : r.status === 'approved' && willAutoPost(r) ? `<button class="btn sm primary" data-act="publishPost" data-arg="${e(r.id)}">${ic('send')} ${postTargets(r).length ? 'Post now' : 'Post on Instagram now'}</button>${missed ? `<button class="btn sm" data-act="socReschedule" data-arg="${e(r.id)}">${ic('clock')} Move to next open day</button>` : futureSlot ? `<button class="btn sm" data-act="socSchedule" data-arg="${e(r.id)}">${ic('clock')} Schedule for ${e(dayLabel(futureSlot.day))}, ${e(futureSlot.at)}</button>` : ''}<button class="btn sm" data-act="markPosted" data-arg="${e(r.id)}">${ic('check')} I posted it</button>${back}`
    : r.status === 'failed' ? `<button class="btn sm primary" data-act="retryPost" data-arg="${e(r.id)}">${ic('refresh')} Try again</button>${mine}${back}`
    : r.status === 'posted' ? `<span class="chip c-green">Posted</span>${r.permalink ? `<a class="btn sm" href="${e(r.permalink)}" target="_blank" rel="noopener">Open on Instagram</a>` : ''}` : `${mine}${back}`;
  const reel = r.video ? `<a class="kit-i" href="${e(`${r.video}?download=${encodeURIComponent(`${(r.title || 'reel').toLowerCase().replace(/[^\w]+/g, '-').slice(0, 40)}.mp4`)}`)}" download title="Download the Reel"><img src="${e(r.images?.[0] ?? '')}" alt="The Reel" loading="lazy"><span>${ic('download', 12)} ${r.seconds ? `${r.seconds}s ` : ''}Reel</span></a>` : '';
  return `<div class="kit"><div class="kit-imgs">${reel || (r.images ?? []).map((u: string, i: number) => `<a class="kit-i" href="${e(dl(i))}" download title="Download slide ${i + 1}"><img src="${e(u)}" alt="Slide ${i + 1}" loading="lazy"><span>${ic('download', 12)} ${i + 1}</span></a>`).join('')}</div>
    <div class="kit-c"><div class="caption sm">${e(r.text ?? '').replace(/\n/g, '<br>')}</div><div class="row wrap"><button class="btn sm" data-act="copyCaption" data-arg="${e(r.id)}">${ic('copy')} Copy caption</button>${state}</div></div></div>`;
}
function overview() {
  const waiting = posts('ready');
  const going = [...posts('scheduled'), ...posts('failed')];
  const approved = posts('approved');
  const off = noProfile() ? 'Create the business profile first' : '';
  const measuredN = (C.data.posts ?? []).filter((p: any) => p.status === 'posted' && (p.metrics?.['7d'] || p.metrics?.['48h'])).length;
  const anyAuto = approved.some((r: any) => willAutoPost(r));
  const anyManual = approved.some((r: any) => !willAutoPost(r));
  const appHead = anyAuto && !anyManual ? 'Approved: ready to post on Instagram' : anyAuto ? 'Approved: post now or download' : 'Approved: post these yourself';
  const appHelp = anyAuto && !anyManual
    ? 'Tap “Post on Instagram now” to send it immediately, or download the files to post from your phone and tap “I posted it”.'
    : `Download the slides, copy the caption, post from your phone, then tap “I posted it”.${!C.h.conn('instagram_api')?.on ? ' Or connect Instagram posting in <a href="#/tool/social/setup">Setup</a>.' : !C.h.conn('imgbb')?.on ? ' Connect <a href="#/tool/social/setup">ImgBB</a> to post picture carousels automatically.' : ''}`;
  const askNow = `<section class="card"><h3>Ask Flash now</h3><p class="muted sm-t">Flash does all of these on its own clock, or you can create an extra post any time.</p>
      <div class="row wrap">
        <button class="btn sm primary" data-act="socOpenCreate" ${off ? `disabled title="${e(off)}"` : ''}>${ic('plus')} Create post</button>
        ${runBtn('write', 'Make the next post', 'edit', { off, step: 'write_post', arg: 'make' })}
        ${runBtn('research', 'Research now', 'search', { off })}
        ${runBtn('ideas', 'Write ideas', 'sparkle', { off })}
        ${runBtn('study', 'Study competitors', 'eye', { off: C.h.conn('instagram')?.on ? '' : 'Connect Instagram in Chrome first' })}
        ${runBtn('photos', 'Collect product photos', 'image', { off: C.S.business?.site ? '' : 'Add your website first' })}
        ${runBtn('learn', 'Learn from results', 'book', { off: off || (measuredN < 2 ? 'Flash learns once 2 posts have results' : '') })}</div></section>`;
  return `${askNow}
    ${runsCard()}
    ${loopCard()}
    ${waiting.length ? `<section class="card"><h3>Waiting for you <span class="count">${waiting.length}</span></h3>${waiting.map((r: any) => `<a class="li-row" href="#/ready/${e(r.id)}">${r.images?.[0] ? `<img class="pt" src="${e(r.images[0])}" alt="" width="40" height="50" loading="lazy">` : ''}<div class="grow"><b>${e(r.title)}</b><span>${e(r.label ?? '')}${r.when ? ` · ${e(r.when)}` : ''}</span></div><span class="btn sm primary">Review</span></a>`).join('')}</section>` : ''}
    ${going.length ? `<section class="card"><h3>Going up on Instagram <span class="count soft">${going.length}</span></h3>${going.map((r: any) => `<div class="kit-row"><b>${e(r.title)}</b>${r.status === 'failed' ? `<p class="err-t">${ic('alert', 12)} ${e(r.error || 'Posting didn’t work.')}</p>` : ''}${postKit(r)}</div>`).join('')}</section>` : ''}
    ${approved.length ? `<section class="card"><h3>${appHead} <span class="count soft">${approved.length}</span></h3>
      <p class="muted sm-t">${appHelp}</p>
      ${approved.map((r: any) => `<div class="kit-row"><b>${e(r.title)}</b>${isMissed(r) ? `<p class="muted sm-t">${ic('clock', 12)} Missed ${e(stamp(r.missed.at))}${r.missed.reason ? `: ${e(r.missed.reason)}` : ''}</p>` : ''}${postKit(r)}</div>`).join('')}</section>` : ''}`;
}

// ---------------------------------------------------------------- Calendar
function slotDetail(s: any) {
  const d = C.data;
  const it = s.item;
  const made = !!it;
  const skipped = s.state === 'skipped';
  const opts = (list: string[], cur: string, none = '') => `${none ? `<option value="" ${cur ? '' : 'selected'}>${none}</option>` : ''}${list.map((p) => `<option value="${p}" ${p === cur ? 'selected' : ''}>${e(pname(p))}</option>`).join('')}`;
  const purposes = Object.keys(d.purposes);
  const missed = isMissed(it);
  const future = (s.day >= d.today || missed) && !['scheduled', 'posted'].includes(it?.status);
  const editable = future && !skipped;
  const imgs: string[] = it?.images ?? [];
  const slideIdx = Math.min(ui.sdSlide, Math.max(0, imgs.length - 1));
  const dlCur = it?.video
    ? `${it.video}?download=${encodeURIComponent(`${(it.title || 'reel').toLowerCase().replace(/[^\w]+/g, '-').slice(0, 40)}.mp4`)}`
    : imgs[slideIdx]
      ? `${imgs[slideIdx]}?download=${encodeURIComponent(`${(it.title || 'post').toLowerCase().replace(/[^\w]+/g, '-').slice(0, 40)}-${slideIdx + 1}.png`)}`
      : '';
  const baked = !!it?.audio?.baked;
  const legacySync = !!it?.audio?.download_url && !baked;
  const preview = it?.video
    ? `<div class="sd-pv-wrap"><video src="${e(it.video)}" poster="${e(imgs[0] ?? '')}" controls${baked ? '' : ' muted'} playsinline loop preload="metadata"${legacySync ? ' data-reel-sync="1"' : ''}></video>${legacySync ? `<audio data-reel-audio src="${e(it.audio.download_url)}" preload="metadata" loop></audio>` : ''}${it.audio?.title ? `<div class="mus-bar"><span>♪ <b>${e(it.audio.title)}</b>${it.audio.display_artist ? ` · ${e(it.audio.display_artist)}` : ''}</span></div>` : ''}</div>`
    : imgs.length
      ? `<div class="sd-pv-wrap"><a href="${it.status === 'ready' ? `#/ready/${e(it.id)}` : e(imgs[slideIdx])}" ${it.status === 'ready' ? '' : 'target="_blank" rel="noopener"'}><img src="${e(imgs[slideIdx])}" alt="Slide ${slideIdx + 1}"></a>
          ${imgs.length > 1 ? `<div class="sd-nav"><button class="btn sm ghost" data-act="socSdSlide" data-arg="-1" aria-label="Previous slide">${ic('chevron', 13, 'flip')}</button><span class="muted sm-t">${slideIdx + 1} / ${imgs.length}</span><button class="btn sm ghost" data-act="socSdSlide" data-arg="1" aria-label="Next slide">${ic('chevron', 13)}</button></div>` : ''}</div>`
      : postThumb(null, s);

  const [st, col] = slotStatus(s);
  const canAuto = willAutoPost(it);
  const acts = [
    it?.status === 'ready' ? `<a class="btn primary" href="#/ready/${e(it.id)}">Review</a>` : '',
    it?.status === 'approved' && canAuto ? `<button class="btn primary" data-act="publishPost" data-arg="${e(it.id)}">${ic('send')} Post now</button>` : '',
    missed && canAuto ? `<button class="btn" data-act="socReschedule" data-arg="${e(it.id)}">${ic('clock')} Move to next open day</button>` : !missed && it?.status === 'approved' && slotFutureAt(it) && canAuto ? `<button class="btn" data-act="socSchedule" data-arg="${e(it.id)}">${ic('clock')} Schedule for this time</button>` : '',
    it?.status === 'failed' ? `<button class="btn primary" data-act="retryPost" data-arg="${e(it.id)}">${ic('refresh')} Try again</button>` : '',
    ['approved', 'failed'].includes(it?.status) ? `<button class="btn" data-act="markPosted" data-arg="${e(it.id)}">${ic('check')} I posted it</button>` : '',
    it?.permalink ? `<a class="btn" href="${e(it.permalink)}" target="_blank" rel="noopener">${it?.postedTargets?.x?.ok && !it?.postedTargets?.instagram?.ok ? 'Open post' : 'Open on Instagram'}</a>` : '',
    !it && editable ? (s.making ? (s.held ? `<button class="btn" disabled>${ic(({ quiet: 'moon', paused: 'pause' } as any)[s.held.kind] ?? 'chart')} ${e(s.held.reason)}</button>` : `<button class="btn" disabled><i class="rn-spin"></i> Making…</button>`) : `<button class="btn primary" data-act="socMake" data-arg="${s.id}">${ic('edit')} Make it now</button>`) : '',
    future && skipped ? `<button class="btn primary" data-act="socSkip" data-arg="${s.id}:0">Bring it back</button>` : '',
  ].filter(Boolean);
  const minor = [
    it?.text ? `<button class="btn sm ghost" data-act="copyCaption" data-arg="${e(it.id)}">${ic('copy')} Copy caption</button>` : '',
    dlCur && it?.status !== 'ready' ? `<a class="btn sm ghost" href="${e(dlCur)}" download>${ic('download')} ${it?.video ? 'Reel' : imgs.length > 1 ? `Slide ${slideIdx + 1}` : 'Image'}</a>` : '',
    ['approved', 'scheduled', 'failed'].includes(it?.status) ? takeBackBtn(it.id) : '',
    future && !skipped ? `<button class="btn sm ghost" data-act="socSkip" data-arg="${s.id}:1">${ic('skip')} Skip this day</button>` : '',
  ].filter(Boolean);

  const nav = drawerNav(s);
  return `<div class="dr-back rd-back" data-act="socOpen" data-arg="0"></div>
  <aside class="rdr sdr" role="dialog" aria-modal="true" aria-labelledby="sd-t">
    <div class="rd-h"><div class="grow"><span class="muted sm-t">${e(dayLabel(s.day, { weekday: 'long', day: 'numeric', month: 'long' }))} · ${e(s.at)}</span>
      <h2 id="sd-t">${e(it?.title || s.idea?.title || pname(s.purpose))}</h2>
      <div class="row wrap sd-tags">${pchip(s.purpose, s.ending)}<span class="chip c-${col}"${heldTip(s)}>${spin(s)}${e(st)}</span>${it ? `<span class="muted sm-t">${e(it.styleName || '')}${it.format ? ` · ${e(fmtLabel(it.format))}${it.seconds ? ` (${it.seconds}s)` : ''}` : ''}${imgs.length > 1 ? ` · ${imgs.length} slides` : ''}</span>` : ''}</div></div>
      ${nav.prev || nav.next ? `<div class="sdr-nav" role="group" aria-label="Other posts">
        <button class="icon-btn" data-act="socOpenNav" data-arg="${nav.prev ? nav.prev.id : ''}" aria-label="Previous post"${nav.prev ? '' : ' disabled'}>${ic('chevron', 14, 'flip')}</button>
        <span class="muted sm-t">${nav.n} / ${nav.total}</span>
        <button class="icon-btn" data-act="socOpenNav" data-arg="${nav.next ? nav.next.id : ''}" aria-label="Next post"${nav.next ? '' : ' disabled'}>${ic('chevron', 14)}</button>
      </div>` : ''}
      <button class="icon-btn" data-act="socOpen" data-arg="0" aria-label="Close">${ic('x', 14)}</button></div>
    <div class="rd-b">
      <div class="sd-pv">${preview}</div>
      ${minor.length ? `<div class="row wrap sd-minor">${minor.join('')}</div>` : ''}
      ${skipped ? '<p class="muted sm-t">This day is skipped: no post will be made or sent.</p>' : ''}
      ${it?.status === 'failed' && it.error ? `<p class="err-t">${ic('alert', 12)} ${e(it.error)}</p>` : ''}
      ${missed ? `<p class="muted sm-t">${ic('clock', 12)} Missed ${e(stamp(it.missed.at))}${it.missed.reason ? `: ${e(it.missed.reason)}` : ''}</p>` : ''}
      ${it?.text ? `<p class="rd-l">Caption</p><div class="sd-idea"><span class="caption sm">${e(it.text).replace(/\n/g, '<br>')}</span></div>` : ''}
      ${postTargetRow(it)}
      ${made ? '' : `<p class="rd-l">The idea</p><div class="sd-idea">${s.idea ? `<b>${e(s.idea.title)}</b>${s.idea.angle ? `<span>${e(s.idea.angle)}</span>` : ''}${s.idea.why ? `<span class="muted sm-t">${ic('sparkle', 11)} ${e(s.idea.why)}</span>` : ''}`
        : '<span class="muted sm-t">No idea yet. Flash writes one a few days before, from this week’s research. Or give it yours:</span>'}
        ${editable ? `<form class="rv-add" data-form="socIdea"><input type="hidden" name="slot" value="${s.id}"><input class="in" name="title" placeholder="${s.idea ? 'Use your own idea instead' : 'Your idea for this day'}" autocomplete="off" aria-label="Your idea"><button class="btn sm" type="submit">${ic('plus')} Use</button></form>` : ''}</div>`}
      <p class="rd-l">When and what it’s for</p>
      <div class="sd-f two">
        <label>Day<input class="in" type="date" min="${e(d.today)}" value="${e(s.day)}" data-change="socSlotDay" data-arg="${s.id}" ${!editable ? 'disabled' : ''}></label>
        <label>Time<input class="in" type="time" value="${e(s.at)}" data-change="socSlotAt" data-arg="${s.id}" ${!editable ? 'disabled' : ''}></label>
        <label>What it’s for<select class="in" data-change="socSlotPurpose" data-arg="${s.id}" ${made || !editable ? 'disabled' : ''}>${opts(purposes, s.purpose)}</select></label>
        <label>Ends with<select class="in" data-change="socSlotEnding" data-arg="${s.id}" ${made || !editable || s.purpose === 'connect' || s.purpose === 'sell' ? 'disabled' : ''}>${opts(['sell', 'connect', 'show'].filter((x) => x !== s.purpose), s.ending, 'Nothing extra')}</select></label>
        <label>Style<select class="in" data-change="socSlotStyle" data-arg="${s.id}" ${made || !editable ? 'disabled' : ''}>${styleSelectOpts(s.purpose, s.style || '')}</select></label>
        <label>Direction / note<input class="in" value="${e(s.note || '')}" placeholder="e.g. upbeat vibe, mention ₹69 pack" data-change="socSlotNote" data-arg="${s.id}" ${made || !editable ? 'disabled' : ''}></label>
      </div>
      ${made && it.status === 'ready' ? '<p class="muted sm-t">To change what it’s for, discard the post in Ready for you first.</p>' : ''}
    </div>
    ${acts.length ? `<div class="rd-f"><span class="grow"></span>${acts.join('')}</div>` : ''}
  </aside>`;
}
function calendar() {
  escOnce();
  const d = C.data;
  const byDay = new Map<string, any[]>();
  for (const s of d.slots) (byDay.get(s.day) ?? byDay.set(s.day, []).get(s.day)!).push(s);
  const first = monday(addDays(d.today, ui.week * 7));
  const open = d.slots.find((s: any) => s.id === ui.open);
  const atMin = ui.view === 'week' ? ui.week <= -3 : ui.month <= -1;
  const atMax = ui.view === 'week' ? ui.week >= 5 : ui.month >= 2;
  const head = `<div class="cal-h"><div class="seg" role="tablist"><button class="${ui.view === 'week' ? 'on' : ''}" data-act="socView" data-arg="week">Week</button><button class="${ui.view === 'month' ? 'on' : ''}" data-act="socView" data-arg="month">Month</button></div>
      <div class="row"><button class="btn sm ghost cal-nav-b" data-act="socNav" data-arg="-1" aria-label="Earlier"${atMin ? ' disabled' : ''}>${ic('chevron', 14, 'flip')}</button>
      <b class="cal-r">${ui.view === 'week' ? `${e(dayLabel(first, { day: 'numeric', month: 'short' }))} – ${e(dayLabel(addDays(first, 6), { day: 'numeric', month: 'short' }))}` : e(monthTitle())}</b>
      <button class="btn sm ghost cal-nav-b" data-act="socNav" data-arg="1" aria-label="Later"${atMax ? ' disabled' : ''}>${ic('chevron', 14)}</button>
      ${(ui.view === 'week' ? ui.week : ui.month) ? '<button class="btn sm ghost" data-act="socNav" data-arg="0">Today</button>' : ''}</div>
      <div class="row wrap"><button class="btn sm primary" data-act="socOpenCreate">${ic('plus')} Create post</button>
        <form class="rv-add cal-add" data-form="socAdd"><input class="in" type="date" name="day" min="${e(d.today)}" value="${e(d.today)}" aria-label="Day"><select class="in" name="purpose" aria-label="What it’s for">${Object.keys(d.purposes).map((p) => `<option value="${p}">${e(pname(p))}</option>`).join('')}</select><select class="in" name="style" aria-label="Style">${styleSelectOpts('', '', 'Style: Auto')}</select><button class="btn sm" type="submit">${ic('plus')} Add slot</button></form></div></div>`;
  let grid = '';
  if (ui.view === 'week') {
    grid = `<div class="wk">${[0, 1, 2, 3, 4, 5, 6].map((i) => {
      const day = addDays(first, i);
      const list = byDay.get(day) ?? [];
      return `<div class="wk-d${day === d.today ? ' today' : ''}${day < d.today ? ' past' : ''}"><div class="wk-h"><span>${WD[i]}</span><b>${dateOf(day).getDate()}</b></div>
        ${list.length ? list.map(slotCard).join('') : '<span class="wk-none">No post</span>'}</div>`;
    }).join('')}</div>`;
  } else {
    const m0 = monthStart();
    const start = monday(ymd(m0));
    const month = m0.getMonth();
    const cells: string[] = [];
    for (let i = 0; i < 42; i++) {
      const day = addDays(start, i);
      if (i % 7 === 0 && i >= 28 && dateOf(day).getMonth() !== month) break;
      if (dateOf(day).getMonth() !== month) { cells.push('<div class="mt out" aria-hidden="true"></div>'); continue; }
      const list = (byDay.get(day) ?? []) as any[];
      const n = dateOf(day).getDate();
      const cls = `${day === d.today ? ' today' : ''}${day < d.today ? ' past' : ''}`;
      if (!list.length) { cells.push(`<div class="mt${cls}"><span class="mt-n">${n}</span></div>`); continue; }
      const firstOpen = list.findIndex((x) => x.state !== 'skipped');
      let pick = ui.dayPick[day] ?? (firstOpen >= 0 ? firstOpen : 0);
      pick = ((pick % list.length) + list.length) % list.length;
      const s = list[pick];
      const [st, col] = slotStatus(s);
      const img = s.item?.images?.[0];
      const tip = `${dayLabel(day)}, ${s.at} · ${pname(s.purpose)}${s.ending ? ` → ${pname(s.ending)}` : ''}: ${st}${s.item?.title ? ` · ${s.item.title}` : s.idea?.title ? ` · ${s.idea.title}` : ''}`;
      cells.push(`<div class="mt has p-${PC[s.purpose] ?? 'gray'}${img ? ' img' : ''}${s.state === 'skipped' ? ' off' : ''}${list.some((x) => x.id === ui.open) ? ' on' : ''}${list.length > 1 ? ' multi' : ''}${cls}">
        ${img ? `<img src="${e(img)}" alt="" loading="lazy">` : `<span class="mt-p">${e(pname(s.purpose))}</span>`}
        <span class="mt-n">${n}</span>
        ${list.length > 1 ? `<div class="mt-nav" role="group" aria-label="${list.length} posts this day"><button class="mt-nav-b" data-act="socDayPick" data-arg="${day}:-1" aria-label="Previous post">${ic('chevron', 10, 'flip')}</button><span class="mt-nav-n">${pick + 1}/${list.length}</span><button class="mt-nav-b" data-act="socDayPick" data-arg="${day}:1" aria-label="Next post">${ic('chevron', 10)}</button></div>` : ''}
        ${s.item?.status !== 'posted' ? `<i class="mt-dot c-${col}" aria-hidden="true"></i>` : ''}
        <button class="mt-hit" data-act="socOpen" data-arg="${s.id}" title="${e(tip)}" aria-label="${e(tip)}"></button></div>`);
    }
    const inMonth = (x: any) => dateOf(x.day).getMonth() === month && dateOf(x.day).getFullYear() === m0.getFullYear();
    const mine = (d.slots as any[]).filter(inMonth);
    const postedN = mine.filter((x) => x.item?.status === 'posted').length;
    const planN = mine.filter((x) => x.day >= d.today && x.state !== 'skipped' && x.item?.status !== 'posted').length;
    grid = `<div class="mt-h"><h3>${e(m0.toLocaleDateString('en-GB', { month: 'long' }))}</h3><span>${postedN} post${postedN === 1 ? '' : 's'} published${planN ? ` · ${planN} coming up` : ''}</span></div>
      <div class="mtg">${WD.map((w) => `<div class="mt-w">${w}</div>`).join('')}${cells.join('')}</div>`;
  }
  return `${runsCard(['write_post', 'ideas'])}<section class="card">${head}<div class="cal-wrap"><div class="cal-main">${grid}</div></div>${open ? slotDetail(open) : ''}
    <p class="muted sm-t">${ic('clock', 12)} Flash makes each post the day before it goes up, and it waits in <a href="#/ready">Ready for you</a>. The plan fills 4 weeks ahead from <a href="#/tool/social/plan">Plan</a>.</p></section>`;
}
let escOn = false;
/** Escape closes the day drawer. Added the first time the Calendar draws (never at import: the build has no document). */
function escOnce() {
  if (escOn || typeof document === 'undefined') return;
  escOn = true;
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && ui.open) { ui.open = 0; renderNow(); } });
}
function monthStart() { const m = dateOf(C.data.today); m.setDate(1); m.setMonth(m.getMonth() + ui.month); return m; }
function monthTitle() { return monthStart().toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }); }

// ---------------------------------------------------------------- Plan
// What the posts are for and when they go up. The week comes first, drawn from the draft, so every change shows at
// once; the controls sit under it. How posts look (the brand) is on the Styles tab.
const DAYS_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
/** The goals, in what the owner gets (plan.ts keeps the mix). */
const GOAL_SAYS: Record<string, string> = {
  followers: 'Posts people share and comment on, so new people find you.',
  signups: 'Show the product working and proof that it works, with the link in bio.',
  sales: 'Proof, offers and prices, so followers buy.',
};
/** How posts end, as three presets over `endings` (sell / show a week); anything else is "Custom". */
const END_PRESETS: { id: string; name: string; d: string; f: (n: number) => { sell: number; show: number } }[] = [
  { id: 'talk', name: 'Mostly questions', d: 'Build a community: most posts ask something for the comments.', f: () => ({ sell: 0, show: 0 }) },
  { id: 'balanced', name: 'Balanced', d: 'Some point to the link in bio, the rest ask a question.', f: (n) => ({ sell: Math.round(n * 0.2), show: Math.round(n * 0.2) }) },
  { id: 'link', name: 'Push to the link', d: 'Many end with the offer and the link in bio.', f: (n) => ({ sell: Math.round(n * 0.4), show: Math.round(n * 0.2) }) },
];
const presetOf = (p: PlanSettings) => END_PRESETS.find((x) => { const v = x.f(p.perWeek); return v.sell === p.endings.sell && v.show === p.endings.show; })?.id ?? 'custom';
const ENDS: Record<string, string> = { sell: 'Ends with the offer and the link in bio', show: 'Ends pointing to the link in bio', connect: 'Ends with a question' };
const endText = (x: { purpose: string; ending: string }) => ENDS[x.ending] ?? (x.purpose === 'connect' ? 'Is a question itself' : x.purpose === 'sell' ? 'Is the offer itself' : '');

function draft(): PlanSettings {
  if (!ui.draft) ui.draft = JSON.parse(JSON.stringify(C.data.plan));
  if (!ui.draft.days) ui.draft.days = [0, 1, 2, 3, 4, 5, 6];
  return ui.draft;
}
/** The plan without the brand (the brand is saved from Styles). */
const planPart = (p: any) => { const { brand: _b, ...rest } = p ?? {}; return JSON.stringify({ ...rest, days: rest.days ?? [0, 1, 2, 3, 4, 5, 6] }); };
function counts(p: any) {
  const d = C.data;
  const keys = Object.keys(d.purposes);
  if (p.by === 'me' && p.counts) {
    const c = { ...p.counts };
    let total = keys.reduce((a, k) => a + (c[k] ?? 0), 0);
    while (total > p.perWeek) { const k = keys.reduce((a, b) => ((c[b] ?? 0) > (c[a] ?? 0) ? b : a)); c[k]--; total--; }
    return { c, filled: p.perWeek - total };
  }
  const mix: any = { ...d.goals[p.goal].mix };
  for (const k of keys) mix[k] = Math.max(0, (mix[k] ?? 0) + (p.nudges?.[k] ?? 0));
  const sum = keys.reduce((a, k) => a + mix[k], 0) || 1;
  const raw = keys.map((k) => [k, (mix[k] / sum) * p.perWeek] as [string, number]);
  const c: any = Object.fromEntries(raw.map(([k, v]) => [k, Math.floor(v)]));
  let left = p.perWeek - raw.reduce((a, [k]) => a + c[k], 0);
  for (const [k] of [...raw].sort((a, b) => (b[1] % 1) - (a[1] % 1))) { if (left <= 0) break; c[k]++; left--; }
  return { c, filled: 0 };
}
const dayList = (days: number[]) => days.length === 7 ? 'every day' : days.length === 5 && days.every((x) => x < 5) ? 'weekdays' : days.length === 2 && days[0] === 5 ? 'weekends' : days.map((x) => WD[x]).join(', ');
function planSummary(p: PlanSettings, week: any[]) {
  const d = C.data;
  const sell = week.filter((x) => x.ending === 'sell').length;
  const show = week.filter((x) => x.ending === 'show').length;
  const asks = week.filter((x) => x.ending === 'connect' || x.purpose === 'connect').length;
  const ends = [sell && `${sell} end${sell === 1 ? 's' : ''} with the offer`, show && `${show} point${show === 1 ? 's' : ''} to the link in bio`, asks && `${asks} ask${asks === 1 ? 's' : ''} a question`].filter(Boolean).join(', ');
  return `<p class="pw-sum"><b>${p.perWeek} post${p.perWeek === 1 ? '' : 's'} a week, ${e(dayList(p.days))}</b>, ${p.by === 'flash' ? `aimed at ${e(String(d.goals[p.goal]?.name ?? '').toLowerCase())}` : 'in the mix you set'}.
    ${ends ? `${e(ends)}.` : ''} You’ll approve about ${p.perWeek} a week.</p>`;
}
function weekView(p: PlanSettings, week: any[], changed: boolean) {
  const d = C.data;
  return `<div class="pw">${WD.map((name, i) => {
    const on = p.days.includes(i);
    const posts = week.filter((x) => x.weekday === i);
    return `<div class="pw-d${on ? '' : ' off'}">
      <button class="pw-h" data-act="socDay" data-arg="${i}" aria-pressed="${on}" title="${on ? `Stop posting on ${DAYS_LONG[i]}s` : `Post on ${DAYS_LONG[i]}s`}"><b>${name}</b><span>${on ? ic('check', 11) : 'Off'}</span></button>
      <div class="pw-ps">${posts.length ? posts.map((x) => `<div class="pw-p p-${PC[x.purpose] ?? 'gray'}">
          <span class="pw-at">${e(x.at)}</span><b>${e(pname(x.purpose))}</b>
          <span class="pw-earn">${e(d.purposes[x.purpose]?.does ?? '')}</span>
          <span class="pw-gets">${ic('star', 10)} ${e(d.purposes[x.purpose]?.earns ?? '')}</span>
          ${endText(x) ? `<span class="pw-end">${e(endText(x))}</span>` : ''}</div>`).join('')
        : `<div class="pw-none">${on ? 'No post' : 'Day off'}</div>`}</div></div>`;
  }).join('')}</div>
  <p class="muted sm-t">${changed ? 'A preview: save to plan the next 4 weeks this way. ' : ''}Tap a day to turn it on or off. Days that already have an idea or a post keep it. Which purpose lands on which day turns each week.</p>`;
}
function plan() {
  const d = C.data;
  const p = draft();
  const keys = Object.keys(d.purposes) as Purpose[];
  const { c, filled } = counts(p);
  const changed = planPart(p) !== planPart(d.plan);
  const week = weekPattern(p, weekNo(mondayOf(addDateDays(new Date(), 7))));
  const maxWeek = Math.min(14, p.days.length * 2);
  const nudges = Object.entries(d.plan.nudges ?? {}).filter(([, v]) => v);
  const measured = (d.posts ?? []).filter((r: any) => r.metrics?.['48h'] || r.metrics?.['7d']).length;
  const preset = presetOf(p);
  const saveBtns = changed ? `<div class="row"><button class="btn sm ghost" data-act="socPlanReset" ${ui.savingPlan ? 'disabled' : ''}>Discard</button>
    <button class="btn sm primary" data-act="socPlanSave" ${ui.savingPlan ? 'disabled' : ''}>${ui.savingPlan ? '<i class="rn-spin"></i> Saving…' : `${ic('check')} Save the plan`}</button></div>` : '';
  const bar = `<div class="mixbar">${keys.filter((k) => c[k]).map((k) => `<span class="p-${PC[k]}" style="flex:${c[k]}" title="${e(`${pname(k)}: ${d.purposes[k].does}. Earns ${d.purposes[k].earns.toLowerCase()}.`)}">${c[k]} ${e(pname(k))}</span>`).join('')}</div>
    <div class="pl-earns">${keys.filter((k) => c[k]).map((k) => `<span><i class="dot p-${PC[k]}"></i>${e(pname(k))} earns <b>${e(d.purposes[k].earns.toLowerCase())}</b></span>`).join('')}</div>`;
  const tune = p.by === 'me'
    ? `<div class="pl-tune">${ic('sliders', 14)}<div class="grow">You set the mix, so Flash keeps it as it is. How posts did still shows in <a href="#/tool/social/results">Results</a>.</div></div>`
    : nudges.length
      ? `<div class="pl-tune on">${ic('loop', 14)}<div class="grow"><b>Flash tuned this from your results:</b> ${nudges.map(([k, v]: any) => `${e(pname(k))} ${v > 0 ? '+' : ''}${v}`).join(', ')}<span class="muted sm-t">${e(d.plan.nudgeWhy)}</span></div><button class="btn sm ghost" data-act="socPlan" data-arg="nudges:clear">Undo</button></div>`
      : `<div class="pl-tune">${ic('loop', 14)}<div class="grow">Every Sunday Flash checks how posts did and shifts this mix toward what works. ${measured >= 2 ? 'No change needed so far.' : `First change once 2 posts have results (${measured} so far).`}</div></div>`;
  return `${changed ? `<div class="pl-dirty">${ic('alert', 15)}<div class="grow"><b>Unsaved changes to your plan.</b> <span class="muted sm-t">Save to update the next 4 weeks on your calendar.</span></div>${saveBtns}</div>` : ''}
    <section class="card"><div class="sec-h"><h3>Your week ${changed ? '<span class="chip c-orange">Preview</span>' : ''}</h3>${saveBtns}</div>
      ${planSummary(p, week)}
      ${weekView(p, week, changed)}</section>
    <section class="card"><h3>What the posts are for</h3>
      <div class="seg big"><button class="${p.by === 'flash' ? 'on' : ''}" data-act="socPlan" data-arg="by:flash"><b>Let Flash balance it <span class="chip c-green">Recommended</span></b><span>Pick a goal. Flash mixes the posts for it, and tunes the mix from your results.</span></button>
        <button class="${p.by === 'me' ? 'on' : ''}" data-act="socPlan" data-arg="by:me"><b>I’ll set the mix</b><span>Choose how many posts of each kind a week.</span></button></div>
      ${p.by === 'flash' ? `<div class="goals">${Object.entries(d.goals).map(([id, g]: any) => `<button class="goal${p.goal === id ? ' on' : ''}" data-act="socPlan" data-arg="goal:${id}"><b>${e(g.name)}</b><span>${e(GOAL_SAYS[id] ?? g.d)}</span></button>`).join('')}</div>` : ''}
      <div class="pl-row"><label for="pw">Posts a week</label><input id="pw" type="range" min="1" max="${maxWeek}" value="${p.perWeek}" data-input="socPlanN" data-change="socPlanNSet" data-arg="perWeek"><output id="pw-o">${p.perWeek}</output></div>
      <div class="pl-row"><label for="rt">Reels a week <span class="muted sm-t">Optional target</span></label>
        <select id="rt" class="in" data-change="socPlanReels" aria-label="Reels a week"><option value="" ${p.reelsTarget == null ? 'selected' : ''}>Auto (Flash decides)</option>${Array.from({ length: p.perWeek + 1 }, (_, n) => `<option value="${n}" ${p.reelsTarget === n ? 'selected' : ''}>${n === 0 ? '0 (no Reels)' : `${n} Reel${n === 1 ? '' : 's'} a week`}</option>`).join('')}</select></div>
      ${p.by === 'me' ? `<div class="sliders">${keys.map((k) => `<div class="pl-row"><label for="c-${k}"><span class="dot p-${PC[k]}"></span>${e(pname(k))} <span class="muted sm-t">${e(d.purposes[k].does)}</span></label>
          <input id="c-${k}" type="range" min="0" max="${p.perWeek}" value="${p.counts?.[k] ?? 0}" data-input="socPlanN" data-change="socPlanNSet" data-arg="${k}"><output id="${k}-o">${p.counts?.[k] ?? 0} of ${p.perWeek}</output></div>`).join('')}</div>
        ${filled ? `<p class="muted sm-t">${filled} more a week to fill: Flash fills ${filled === 1 ? 'it' : 'them'} from the goal’s mix.</p>` : ''}` : ''}
      <h4>The mix</h4>${bar}
      ${tune}
    </section>
    <div class="two">
      <section class="card"><h3>Days and times</h3>
        <div class="pl-days">${WD.map((n, i) => `<button class="pl-day${p.days.includes(i) ? ' on' : ''}" data-act="socDay" data-arg="${i}" aria-pressed="${p.days.includes(i)}" title="${DAYS_LONG[i]}">${n}</button>`).join('')}</div>
        <div class="pl-row"><label for="t0">Posts go up at</label><input id="t0" class="in" type="time" value="${e(p.times[0])}" data-change="socPlanTime" data-arg="0"></div>
        ${p.perWeek > p.days.length ? `<div class="pl-row"><label for="t1">Second post, on days with two</label><input id="t1" class="in" type="time" value="${e(p.times[1])}" data-change="socPlanTime" data-arg="1"></div>
          <p class="muted sm-t">${p.perWeek - p.days.length} day${p.perWeek - p.days.length === 1 ? ' has' : 's have'} two posts: ${p.perWeek} posts on ${p.days.length} day${p.days.length === 1 ? '' : 's'}.</p>`
          : `<p class="muted sm-t">One post a day at most. With more posts than days, some days get a second one.</p>`}</section>
      <section class="card"><h3>How posts end</h3><p class="muted sm-t">The last slide and the caption’s last line: a question for the comments, or a nudge to the link in bio.</p>
        <div class="pl-ends">${END_PRESETS.map((x) => `<button class="goal${preset === x.id ? ' on' : ''}" data-act="socEnds" data-arg="${x.id}"><b>${e(x.name)}</b><span>${e(x.d)}</span></button>`).join('')}</div>
        <details class="pl-fine"${preset === 'custom' ? ' open' : ''}><summary>Fine-tune${preset === 'custom' ? ' (custom)' : ''}</summary>
          <div class="pl-row"><label for="es">End with the offer</label><input id="es" type="range" min="0" max="${p.perWeek}" value="${Math.min(p.endings.sell, p.perWeek)}" data-input="socPlanN" data-change="socPlanNSet" data-arg="endings.sell"><output id="endings.sell-o">${Math.min(p.endings.sell, p.perWeek)}</output></div>
          <div class="pl-row"><label for="eh">Point to the link in bio</label><input id="eh" type="range" min="0" max="${p.perWeek}" value="${Math.min(p.endings.show, p.perWeek)}" data-input="socPlanN" data-change="socPlanNSet" data-arg="endings.show"><output id="endings.show-o">${Math.min(p.endings.show, p.perWeek)}</output></div>
          <p class="sm-t">Posts that may end with the offer:</p>
          <div class="row wrap">${keys.filter((k) => k !== 'sell' && k !== 'connect').map((k) => `<label class="tick"><input type="checkbox" ${p.sellOn.includes(k as any) ? 'checked' : ''} data-change="socSellOn" data-arg="${k}"> ${e(pname(k))}</label>`).join('')}</div>
        </details></section>
    </div>`;
}
// ---------------------------------------------------------------- Your brand (on the Styles tab)
const PALETTES: { name: string; bg: string; ink: string; accent: string }[] = [
  { name: 'Midnight', bg: '#0E1630', ink: '#FFF6EA', accent: '#FF8A3D' },
  { name: 'Paper', bg: '#F6F1E7', ink: '#1C1B19', accent: '#D9480F' },
  { name: 'Forest', bg: '#14342B', ink: '#F1F7EE', accent: '#F2C14E' },
  { name: 'Blush', bg: '#FBE7E4', ink: '#3A1F2B', accent: '#C2185B' },
  { name: 'Ocean', bg: '#0B3C5D', ink: '#F4F9FC', accent: '#3FD0C9' },
  { name: 'Mono', bg: '#111111', ink: '#FAFAFA', accent: '#FFE14D' },
];
function brandDraft() {
  if (!ui.brand) ui.brand = { ...C.data.plan.brand };
  return ui.brand;
}
function brand() {
  const b = brandDraft();
  const changed = JSON.stringify(b) !== JSON.stringify(C.data.plan.brand);
  const pal = paletteOf(b.bg, b.ink, b.accent);
  const ratio = contrast(b.ink, b.bg);
  const low = ratio < 4.5;
  const head = b.font === 'serif' ? "'Instrument Serif', serif" : 'inherit';
  const handle = b.handle || C.h.conn('instagram')?.account || '@yourbrand';
  const logo = C.data.logo as { url: string; from: string; src: string; tone: string } | null;
  const chipBg = logo?.tone === 'light' ? ' style="background:#0F1419"' : '';
  const sw = (k: 'bg' | 'ink' | 'accent', label: string) => `<label class="bd-c"><span class="bd-sw"><input type="color" value="${e(b[k])}" data-change="socBrand" data-arg="${k}" aria-label="${label} colour"></span><span class="bd-cl"><b>${label}</b><code>${e(b[k].toUpperCase())}</code></span></label>`;
  const same = (x: typeof PALETTES[number]) => x.bg.toLowerCase() === b.bg.toLowerCase() && x.ink.toLowerCase() === b.ink.toLowerCase() && x.accent.toLowerCase() === b.accent.toLowerCase();
  return `<section class="card bd"><div class="sec-h"><div><h3>Your brand on the slides</h3><p class="muted sm-t">Every post Flash draws uses these colours, this headline font, your logo and your handle.</p></div>
      ${changed ? `<div class="row"><button class="btn sm ghost" data-act="socBrandReset" ${ui.savingPlan ? 'disabled' : ''}>Discard</button><button class="btn sm primary" data-act="socBrandSave" ${ui.savingPlan ? 'disabled' : ''}>${ui.savingPlan ? '<i class="rn-spin"></i> Saving…' : `${ic('check')} Save and redraw previews`}</button></div>` : ''}</div>
    <div class="bd-wrap">
      <div class="bd-form">
        <div class="bd-f"><span class="bd-lab">Start from a palette</span>
          <div class="bd-pals">${PALETTES.map((x, i) => `<button class="bd-pal${same(x) ? ' on' : ''}" data-act="socPalette" data-arg="${i}" title="${e(x.name)}"><span style="background:${x.bg}"><i style="background:${x.ink}"></i><i style="background:${x.accent}"></i></span>${e(x.name)}</button>`).join('')}</div></div>
        <div class="bd-f"><span class="bd-lab">Colours</span><div class="bd-cs">${sw('bg', 'Background')}${sw('ink', 'Text')}${sw('accent', 'Accent')}</div>
          <p class="bd-ctr ${low ? 'is-bad' : 'is-ok'}">${ic(low ? 'alert' : 'check', 13)} <span>${low
            ? `Text on background is hard to read (${ratio.toFixed(1)}:1). Slides switch the text to ${pal.ink === '#FFFFFF' ? 'white' : 'near-black'} so it stays readable.`
            : `Easy to read: ${ratio.toFixed(1)}:1 contrast.`}</span></p></div>
        <div class="bd-f"><span class="bd-lab">Headline font</span>
          <div class="bd-fonts">${(['sans', 'serif'] as const).map((f) => `<button class="bd-font${b.font === f ? ' on' : ''}" data-act="socBrandFont" data-arg="${f}"><span style="font-family:${f === 'serif' ? "'Instrument Serif', serif" : 'inherit'}">Aa</span>${f === 'serif' ? 'Serif · Instrument Serif' : 'Sans · Inter'}</button>`).join('')}</div></div>
        <div class="bd-f"><span class="bd-lab">Logo</span>
          <div class="bd-logo">${logo ? `<span class="bd-lchip"${chipBg}><img src="${e(logo.url)}" alt="Your logo"></span><span class="muted sm-t">${logo.from === 'you' ? 'Uploaded by you' : 'Found on your website'}</span>` : `<span class="muted sm-t">${busy('logo') ? 'Looking on your website…' : 'No logo yet: posts show your name instead.'}</span>`}</div>
          <div class="row"><label class="btn sm ph-up">${ic('upload', 13)} ${logo ? 'Replace' : 'Upload logo'}<input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" data-change="socUploadLogo"></label>
            ${C.S.business?.site ? runBtn('logo', 'Find on my website', 'search') : ''}
            ${logo ? `<button class="btn sm ghost" data-act="socDelLogo">${ic('x', 12)} Remove</button>` : ''}</div>
          <p class="muted sm-t">On the first slide of every post and on the last screen. Flash adds it on top; it never goes into AI pictures.</p></div>
        <div class="bd-f"><label class="bd-lab" for="bd-h">Handle on the slides</label><input id="bd-h" class="in" value="${e(b.handle)}" placeholder="${e(C.h.conn('instagram')?.account || '@yourhandle')}" data-change="socBrand" data-arg="handle"></div>
      </div>
      <div class="bd-pv">
        <div class="bd-s" style="background:${e(backdropCss(pal, 'mesh'))};color:${e(pal.ink)}">
          ${logo ? `<span class="bd-mk"${chipBg}><img src="${e(logo.url)}" alt=""></span>` : `<span class="bd-mk bd-mk-n" style="font-family:${head}">${e(C.S.business?.name ?? '')}</span>`}<small>${e(handle)}</small><b style="font-family:${head}">5 things nobody tells you</b><span class="bd-pill" style="background:${e(pal.accent)};color:${e(pal.onAccent)}">Swipe ›</span><em>Cover</em></div>
        <div class="bd-s" style="background:${e(backdropCss(pal, 'plain'))};color:${e(pal.ink)}">
          <span class="bd-n" style="color:${e(pal.accent)};font-family:${head}">2</span><b style="font-family:${head}">Start small.</b><span class="bd-t">One clear line on each slide, in your colours.</span>
          <span class="bd-pill" style="background:${e(pal.accent)};color:${e(pal.onAccent)}">Link in bio</span><em>Inside</em></div>
      </div>
    </div></section>`;
}

// ---------------------------------------------------------------- Ideas & Research
function parseLessons(md: string) {
  const sections: { title: string; items: string[] }[] = [];
  let cur: { title: string; items: string[] } | null = null;
  for (const line of String(md ?? '').split('\n')) {
    const h = /^##\s+(.+)$/.exec(line);
    if (h) { cur = { title: h[1].trim(), items: [] }; sections.push(cur); continue; }
    if (cur && line.startsWith('- ') && !line.includes('(none yet)')) cur.items.push(line.slice(2).trim());
  }
  return sections;
}
function ideas() {
  const d = C.data;
  const S = C.S;
  const notes = d.notes ?? [];
  const soon = d.slots.filter((s: any) => s.day > d.today && s.day <= addDays(d.today, 14) && s.state !== 'skipped');
  const list = (S.ideas ?? []).filter((i: any) => (i.status === 'new' || i.status === 'liked') && !d.slots.some((s: any) => s.idea?.id === i.id));
  const dropped = (S.ideas ?? []).filter((i: any) => i.status === 'dropped');
  const host = (u: string) => u.replace(/^https?:\/\/(www\.)?/, '').split(/[/?#]/)[0];
  const source = (ev: string) => !ev ? '' : /^https?:/.test(ev) ? `<a href="${e(ev)}" target="_blank" rel="noopener">${e(host(ev))}</a>` : e(ev.slice(0, 60));
  const idea = (i: any) => {
    const iStyle = d.ideaStyles?.[i.id] ?? '';
    return `<div class="li-row idea ${i.status}">
      <button class="star ${i.status === 'liked' ? 'on' : ''}" data-act="likeIdea" data-arg="${i.id}" aria-label="${i.status === 'liked' ? 'Unstar' : 'Star: use this one first'}" ${i.status === 'dropped' ? 'disabled' : ''}>${ic('star', 15)}</button>
      <div class="grow"><b>${e(i.title)}</b>${i.angle ? `<span class="ir-clamp">${e(i.angle)}</span>` : ''}</div>
      ${pchip(i.purpose)}${i.source === 'you' ? '<span class="chip c-gray">yours</span>' : ''}
      ${i.status === 'dropped' ? `<button class="btn sm ghost" data-act="ideaBack" data-arg="${i.id}">Bring back</button>`
        : `<select class="in sm-sel" data-change="socIdeaStyle" data-arg="${i.id}" aria-label="Style for ${e(i.title)}">${styleSelectOpts(i.purpose || '', iStyle, 'Style: Auto')}</select>${busy('write_post') ? `<button class="btn sm" disabled><i class="rn-spin"></i> Making…</button>` : `<button class="btn sm" data-act="socMakeIdea" data-arg="${i.id}">Make it</button>`}<button class="btn sm ghost" data-act="dropIdea" data-arg="${i.id}" aria-label="Drop this idea">${ic('x')}</button>`}</div>`;
  };

  // One day in the next two weeks: the idea in a line, what it's based on (folded), and the one action that fits.
  const day = (s: any) => {
    const [st, col] = slotStatus(s);
    const based = (s.idea?.notes ?? []).map((id: number) => notes.find((n: any) => n.id === id)).filter(Boolean);
    const open = ui.openIdea === s.id;
    const action = s.item?.status === 'ready' ? `<a class="btn sm primary" href="#/ready/${e(s.item.id)}">Review</a>`
      : !s.idea && !s.item && !s.making ? runBtn('ideas', 'Write ideas', 'sparkle', { off: noProfile() ? 'Create the business profile first' : '' })
      : `<button class="btn sm ghost" data-act="socGoSlot" data-arg="${s.id}">Open</button>`;
    return `<div class="ir-day${s.idea || s.item ? '' : ' empty'}">
      <div class="up-d"><b>${e(dayLabel(s.day, { weekday: 'short' }))}</b><span>${dateOf(s.day).getDate()}</span></div>
      <div class="grow ir-m"><b>${e(s.item?.title ?? s.idea?.title ?? 'No idea yet')}</b>
        ${s.idea?.angle && !s.item ? `<span class="ir-clamp">${e(s.idea.angle)}</span>` : ''}
        ${based.length ? `<button class="ir-based${open ? ' on' : ''}" data-act="socIdeaOpen" data-arg="${s.id}" aria-expanded="${open}">${ic('search', 11)} Based on ${based.length} finding${based.length === 1 ? '' : 's'} ${ic('chevronDown', 11)}</button>`
          : s.idea?.why ? `<span class="muted sm-t ir-clamp">${ic('sparkle', 11)} ${e(s.idea.why)}</span>` : ''}
        ${open ? `<ul class="ir-notes">${based.map((n: any) => `<li><span class="lp-k">${e(KIND[n.kind] ?? n.kind)}</span>${e(n.text)}${n.evidence ? ` <span class="ir-src">${source(n.evidence)}</span>` : ''}</li>`).join('')}</ul>` : ''}</div>
      <div class="ir-tags">${s.making || s.item ? `<span class="chip c-${col}"${heldTip(s)}>${spin(s)}${e(st)}</span>` : ''}${pchip(s.purpose, s.ending)}</div>
      <div class="ir-act">${action}</div></div>`;
  };

  // What Flash found: one kind at a time, five at first. Competitors also lists the posts Flash read.
  const rp = S.rivalPosts ?? [];
  const kinds = Object.keys(KIND).filter((k) => k !== 'result' && (notes.some((n: any) => n.kind === k) || (k === 'competitor' && rp.length)));
  const kind = kinds.includes(ui.noteKind) ? ui.noteKind : kinds[0];
  const ofKind = notes.filter((n: any) => n.kind === kind);
  const shown = ui.notesAll ? ofKind : ofKind.slice(0, 5);
  const last = d.pipeline?.research?.last;
  // A moment's text often starts with its own date ("16 Dec: …"); the day is shown in front already.
  const noDate = (t: string) => t.replace(/^\d{1,2}(\s*[–-]\s*\d{1,2})?\s+[A-Z][a-z]+(\s+\d{4})?\s*:\s*/, '');
  const finding = (n: any) => `<div class="ir-f${n.status === 'used' ? ' used' : ''}"><div class="grow"><span>${n.day ? `<b>${e(dayLabel(n.day))}</b> · ${e(noDate(n.text))}` : e(n.text)}</span>${n.evidence ? `<span class="ir-src">${source(n.evidence)}</span>` : ''}</div>
      ${n.status === 'used' ? `<span class="ir-used" title="An idea is built on this">${ic('check', 12)} Used</span>` : ''}${pchip(n.purpose)}
      <button class="btn sm ghost" data-act="socDropNote" data-arg="${n.id}" aria-label="Drop this finding" title="Wrong or not useful: drop it">${ic('x')}</button></div>`;
  const rivalPosts = kind === 'competitor' ? `<div class="ir-rp"><div class="sec-h"><h4>Posts Flash read <span class="count soft">${rp.length}</span></h4>${runBtn('study', 'Study competitors', 'eye', { off: C.h.conn('instagram')?.on ? '' : 'Connect Instagram in Chrome first' })}</div>
      ${rp.length ? `<div class="rp">${rp.map((p: any) => `<a class="rp-row" href="${e(p.url)}" target="_blank" rel="noopener"><b>${e(p.competitor)}</b><span>${e(p.shows)}</span><span class="rp-n">${p.likes != null ? `${p.likes.toLocaleString()} likes` : ''}${p.comments != null ? ` · ${p.comments.toLocaleString()} comments` : ''}${p.posted ? ` · ${e(p.posted)}` : ''}</span></a>`).join('')}</div>`
        : `<p class="oc-empty">${C.h.conn('instagram')?.on ? 'Flash reads their recent posts once a week.' : 'Connect Instagram in Chrome (Setup) and Flash reads your competitors’ recent posts every week.'}</p>`}</div>` : '';

  const docs = (S.docs ?? []).filter((x: any) => ['social', 'competitors', 'business'].includes(x.module));
  const MOD: Record<string, string> = { social: 'Social posts', competitors: 'Competitors', business: 'Your business' };
  const routeDoc = S.params[1] === 'research' && S.params[2] ? Number(S.params[2]) : 0;
  const openId = ui.docId || routeDoc;
  const openDoc = openId ? C.h.doc(openId) : null;

  return `${runsCard(['research', 'ideas', 'study'])}
    <section class="card"><div class="sec-h"><div><h3>The next two weeks</h3><p class="muted sm-t">The idea for each planned day. Flash makes each post the day before.</p></div><div class="row wrap"><button class="btn sm primary" data-act="socOpenCreate">${ic('plus')} Create post</button>${runBtn('ideas', 'Write ideas', 'sparkle', { off: noProfile() ? 'Create the business profile first' : '' })}</div></div>
      ${soon.length ? `<div class="ir-days">${soon.map(day).join('')}</div>` : '<p class="oc-empty">Nothing planned yet. Set up the Plan and the calendar fills.</p>'}</section>
    <section class="card"><h3>Ideas on the list <span class="count soft">${list.length}</span></h3>
      <p class="muted sm-t">Your own ideas and starred ones go to the next day they fit.</p>
      <form class="rv-add" data-form="socIdea"><input class="in" name="title" placeholder="Add your own: “Behind the scenes at the studio”" autocomplete="off" aria-label="Your idea">
        <select class="in" name="purpose" aria-label="What it’s for"><option value="">Any purpose</option>${Object.keys(d.purposes).map((p) => `<option value="${p}">${e(pname(p))}</option>`).join('')}</select>
        <select class="in" name="style" aria-label="Style">${styleSelectOpts('', '', 'Style: Auto')}</select><button class="btn sm" type="submit">${ic('plus')} Add</button></form>
      ${list.length ? list.map(idea).join('') : '<p class="oc-empty">No spare ideas. Flash writes an idea for each day on the calendar; add your own here.</p>'}
      ${dropped.length ? `<details class="dropped"><summary>Dropped (${dropped.length})</summary>${dropped.map(idea).join('')}</details>` : ''}</section>
    <section class="card"><div class="sec-h"><div><h3>What Flash found</h3><p class="muted sm-t">Each week Flash looks for moments coming up, what buyers say, trends and what competitors do. Ideas are built on these. Drop the ones that are wrong.${last ? ` Last research: ${e(stamp(last))}.` : ''}</p></div>${runBtn('research', 'Research now', 'search', { off: noProfile() ? 'Create the business profile first' : '' })}</div>
      ${kinds.length ? `<div class="seg ir-tabs">${kinds.map((k) => `<button class="${k === kind ? 'on' : ''}" data-act="socNoteKind" data-arg="${k}">${e(KIND[k])} <span class="count soft">${notes.filter((n: any) => n.kind === k).length}</span></button>`).join('')}</div>
        ${shown.length ? `<div class="ir-fs">${shown.map(finding).join('')}</div>` : ''}
        ${ofKind.length > 5 ? `<button class="btn sm ghost" data-act="socNotesAll">${ui.notesAll ? 'Show fewer' : `Show all ${ofKind.length}`}</button>` : ''}
        ${rivalPosts}`
        : '<p class="oc-empty">Nothing yet. Flash researches once a week, from Thursday, before next week’s ideas.</p>'}</section>
    <section class="card"><details${openId ? ' open' : ''}><summary style="cursor:pointer;font-weight:620">Flash’s research logs & drafts (${docs.length})</summary>
      ${openId ? `<div class="doc-v" style="margin-top:12px;padding-bottom:12px;border-bottom:1px solid var(--border)"><div class="sec-h"><h3>${e(openDoc?.title ?? 'Opening…')}</h3><button class="btn sm ghost" data-act="socDoc" data-arg="0">${ic('x')} Close</button></div>
        ${openDoc ? `<div class="md">${C.h.md(openDoc.body)}</div>` : '<p class="muted">Loading…</p>'}</div>` : ''}
      <div style="margin-top:10px">${docs.length ? docs.map((x: any) => `<button class="li-row doc ${x.id === openId ? 'on' : ''}" style="width:100%;text-align:left;background:none;border-left:0;border-right:0;border-bottom:0;cursor:pointer" data-act="socDoc" data-arg="${x.id}">${ic(x.kind === 'lessons' ? 'bookmark' : x.kind === 'post' ? 'image' : 'file', 15)}<div class="grow"><b>${e(x.title)}</b><span>${e(MOD[x.module] ?? x.module)} · ${e(stamp(x.updated_at))}${x.summary ? ` · ${e(x.summary)}` : ''}</span></div>${ic('chevron', 14, 'muted')}</button>`).join('')
        : '<p class="oc-empty">Nothing yet. Each time Flash researches, makes a post or learns, it writes what it did here.</p>'}</div>
    </details></section>`;
}
/** What Flash learned and your rules (on Results): rules you can add and remove, lessons, and the log of your choices folded away. */
function lessonsCard() {
  const d = C.data;
  const secs = parseLessons(d.lessons ?? '');
  const sec = (t: string) => secs.find((x) => x.title === t)?.items ?? [];
  const rules = sec('Your rules');
  const fromResults = sec('From results');
  const fromRivals = sec('From competitors’ posts');
  // The log: newest first, each line once.
  const log = [...new Set(sec('From your choices'))].reverse();
  const nudges = Object.entries(d.plan?.nudges ?? {}).filter(([, v]) => v);
  const measured = (d.posts ?? []).filter((p: any) => p.status === 'posted' && (p.metrics?.['7d'] || p.metrics?.['48h'])).length;
  const lessonsTxt = ui.lessonsEdit !== null ? ui.lessonsEdit : (d.lessons ?? '');
  const list = (items: string[]) => `<ul class="lp-list">${items.map((x) => `<li>${e(x)}</li>`).join('')}</ul>`;
  return `<section class="card"><div class="sec-h"><div><h3>What Flash learned & your rules</h3><p class="muted sm-t">Flash reads all of this before it writes every idea and post. Your rules count more than its lessons.</p></div>${runBtn('learn', 'Learn from results', 'book', { off: measured < 2 ? 'Flash learns once 2 posts have results' : '' })}</div>
    <div class="lr">
      <div class="lr-c"><h4>Your rules <span class="count soft">${rules.length}</span></h4>
        ${rules.length ? `<div class="lr-rules">${rules.map((r) => `<div class="lr-rule"><span class="grow">${e(r)}</span><button class="btn sm ghost" data-act="socRuleRemove" data-arg="${e(r)}" aria-label="Remove this rule">${ic('x')}</button></div>`).join('')}</div>` : '<p class="muted sm-t">No rules yet.</p>'}
        <form class="rv-add" data-form="socLessonAdd"><input class="in" name="rule" placeholder="“Never mention discounts on Monday”" autocomplete="off" aria-label="A new rule"><button class="btn sm" type="submit">${ic('plus')} Add rule</button></form></div>
      <div class="lr-c"><h4>From your results</h4>
        ${nudges.length ? `<p class="lp-changed">${ic('loop', 12)} Changed your plan: ${e(d.plan.nudgeWhy)}</p>` : ''}
        ${fromResults.length ? list(fromResults) : `<p class="muted sm-t">${measured >= 2 ? 'Nothing yet: Flash learns on Sunday.' : `Once 2 posts have results (${measured} so far), Flash learns what worked every Sunday.`}</p>`}
        ${fromRivals.length ? `<h4>From competitors’ posts</h4>${list(fromRivals)}` : ''}</div>
    </div>
    ${log.length ? `<details class="dropped"><summary>History of your choices (${log.length})</summary><ul class="lr-log">${log.map((x) => `<li>${e(x)}</li>`).join('')}</ul></details>` : ''}
    <details class="dropped"><summary>Edit everything directly</summary>
      <textarea class="ta" rows="8" data-input="socLessonsInput" style="margin-top:8px">${e(lessonsTxt)}</textarea>
      <div class="row" style="margin-top:8px"><button class="btn sm primary" data-act="socLessonsSave" ${ui.savingLessons ? 'disabled' : ''}>${ui.savingLessons ? '<i class="rn-spin"></i> Saving…' : `${ic('check')} Save lessons`}</button></div>
    </details></section>`;
}

// ---------------------------------------------------------------- Styles
function styles() {
  const d = C.data;
  const all: any[] = d.styles;
  const groups: Record<string, { kind: string; name: string; d: string }> = d.groups ?? {};
  const f = ui.lib;
  const pass = (s: any) => (f.kind === 'all' || s.kind === f.kind) && (f.state === 'all' || (f.state === 'ready') === !!s.usable) && (f.purpose === 'all' || s.purposes.includes(f.purpose)) && (!f.group || f.group === 'all' || s.group === f.group);
  // How each style has done: posts made with it, and the best reach among them.
  const use = new Map<string, { n: number; best: number | null }>();
  for (const p of d.posts ?? []) {
    if (!p.style) continue;
    const u = use.get(p.style) ?? { n: 0, best: null };
    const r = (p.metrics?.['7d'] ?? p.metrics?.['48h'])?.reach;
    use.set(p.style, { n: u.n + 1, best: r != null ? Math.max(u.best ?? 0, r) : u.best });
  }
  const used = (id: string) => { const u = use.get(id); return u ? `Used ${u.n}×${u.best != null ? ` · best ${num(u.best)} reached` : ''}` : 'Not used yet'; };
  const ready = all.filter((s) => s.usable).length;
  const fmt = (s: any) => ({ reel: 'Reel', single: 'Single', carousel: 'Carousel' } as Record<string, string>)[s.format] ?? 'Single or carousel';
  const seg = (key: 'kind' | 'state', opts: [string, string][]) => `<div class="seg">${opts.map(([k, t]) => `<button class="${f[key] === k ? 'on' : ''}" data-act="socLib" data-arg="${key}:${k}">${t}</button>`).join('')}</div>`;

  // Warn if any scheduled purpose in the weekly plan has 0 active non-fallback styles.
  const activeCounts = d.counts ?? {};
  const uncovered = Object.keys(d.purposes).filter((p) => (activeCounts[p] ?? 0) > 0 && !all.some((s) => s.usable && s.on && s.id !== 'designed' && s.id !== 'free' && s.purposes.includes(p)));

  const card = (s: any) => s.usable ? `<div class="sty-c${s.on ? '' : ' off'}">
        <button class="sty-pv-btn" data-act="socStyleModal" data-arg="${e(s.id)}" title="Preview all slides">
          <div class="sty-pv${s.kind === 'reel' ? ' is-reel' : ''}">${s.preview ? `<img src="${e(s.preview)}" alt="${e(s.name)} preview" loading="lazy">` : `<div class="sp-ph p-gray"><b>${e(s.name)}</b><span>${s.maker === 'html' ? 'Flash designs it each time' : 'Preview coming'}</span></div>`}${s.id !== 'designed' && s.id !== 'free' ? '<span class="sty-zoom">Preview slides</span>' : ''}</div>
        </button>
        <div class="sty-b"><div class="row"><b class="grow">${e(s.name)}</b><label class="sty-on"><span>${s.on ? 'In use' : 'Off'}</span><span class="sw"><input type="checkbox" ${s.on ? 'checked' : ''} data-change="socStyle" data-arg="${e(s.id)}" aria-label="Flash can use ${e(s.name)}"><span></span></span></label></div>
          <span class="muted sm-t">${e(s.desc)}</span>
          <div class="row wrap">${s.purposes.map((p: string) => pchip(p)).join('')}</div>
          <span class="sty-st is-ready">${ic('check', 11)} Ready · ${e(fmt(s))}</span>
          <span class="sty-use${use.has(s.id) ? ' on' : ''}">${ic('chart', 11)} ${e(used(s.id))}</span>
          ${s.honest ? `<span class="muted sm-t">${ic('alert', 11)} ${e(s.honest)}</span>` : ''}</div></div>`
    : `<div class="sty-c soon">
        <div class="sty-pv${s.kind === 'reel' ? ' is-reel' : ''}">${s.example?.video ? `<video class="sty-vid" data-pv data-src="${e(s.example.video)}" poster="${e(s.example.poster)}" muted loop playsinline preload="none" aria-label="${e(s.name)} example"></video>`
          : s.example ? `<img src="${e(s.example.poster)}" alt="${e(s.name)} example" loading="lazy" referrerpolicy="no-referrer">`
          : `<div class="sty-cm">${ic(s.kind === 'reel' ? 'play' : 'image', 30)}<b>${e(s.name)}</b><span>${s.kind === 'reel' ? 'Reel' : 'Picture post'}</span></div>`}${s.example ? '<span class="sty-ex">Example</span>' : ''}</div>
        <div class="sty-b"><b>${e(s.name)}</b>
          <span class="muted sm-t">${e(s.desc)}</span>
          <div class="row wrap">${s.purposes.map((p: string) => pchip(p)).join('')}</div>
          <span class="sty-st${s.next ? ' next' : ''}">${s.next ? `${ic('clock', 11)} Next up` : s.status === 'ready' ? 'Needs setup' : 'Coming'} · ${e(s.makerName)}${s.need ? ` · ${e(s.need)}` : ''}</span>
          ${s.honest ? `<span class="muted sm-t">${ic('alert', 11)} ${e(s.honest)}</span>` : ''}</div></div>`;
  const kinds: [string, string, string][] = [['post', 'Picture posts', 'Single pictures and carousels. Flash draws the ready ones today.'], ['reel', 'Reels', 'Video styles. They arrive in stages, starting with Reels made from slides.']];
  // One grid per format (the group is a filter now); styles still to come follow the ready ones: as cards with their
  // example previews in debug (FF_DEBUG=1), otherwise as a short folded list.
  const soonRow = (s: any) => `<div class="sty-soon"><div class="grow"><b>${e(s.name)}</b><span class="muted sm-t">${e(s.desc)}</span></div>
      <div class="row wrap">${s.purposes.slice(0, 3).map((p: string) => pchip(p)).join('')}</div>
      <span class="sty-st${s.next ? ' next' : ''}">${s.next ? `${ic('clock', 11)} Next up` : s.status === 'ready' ? 'Needs setup' : 'Coming'}${s.need ? ` · ${e(s.need)}` : ''}</span></div>`;
  const body = kinds.filter(([k]) => f.kind === 'all' || f.kind === k).map(([k, title, sub]) => {
    const l = all.filter((s) => s.kind === k && pass(s));
    if (!l.length) return '';
    const readyL = l.filter((s) => s.usable);
    const soonL = l.filter((s) => !s.usable).sort((a, b) => Number(!!b.next) - Number(!!a.next));
    const cards = f.state === 'coming' ? soonL : readyL;
    return `<div class="sty-k"><h3>${title}</h3><span class="muted sm-t">${sub}</span></div>
      ${cards.length ? `<div class="sty">${cards.map(card).join('')}</div>` : ''}
      ${f.state === 'all' && soonL.length ? (soonL.some((s) => s.example)
        // Debug builds have example previews (videos): show them as cards, open.
        ? `<div class="sty-k sty-k2"><h4>Coming later <span class="count soft">${soonL.length}</span></h4></div><div class="sty">${soonL.map(card).join('')}</div>`
        : `<details class="sty-later"><summary>Coming later (${soonL.length})</summary><div class="sty-soons">${soonL.map(soonRow).join('')}</div></details>`) : ''}`;
  }).join('');
  const groupOpts = Object.entries(groups).filter(([, g]) => f.kind === 'all' || g.kind === f.kind);

  const modalStyle = ui.styleModal ? all.find((s) => s.id === ui.styleModal!.id) : null;
  const modal = ui.styleModal && modalStyle ? `<div class="soc-modal-wrap">
    <div class="soc-modal-bg" data-act="socCloseModal"></div>
    <div class="soc-modal" role="dialog" aria-modal="true">
      <div class="soc-modal-h"><div class="grow"><h3>${e(modalStyle.name)}</h3><span class="muted sm-t">${e(modalStyle.desc)} · ${e(fmt(modalStyle))}</span></div>
        <label class="sw"><input type="checkbox" ${modalStyle.on ? 'checked' : ''} data-change="socStyle" data-arg="${e(modalStyle.id)}" aria-label="Use ${e(modalStyle.name)}"><span></span></label>
        <button class="icon-btn" data-act="socCloseModal" aria-label="Close">${ic('x', 14)}</button></div>
      <div class="soc-modal-b">
        <div class="row wrap">${modalStyle.purposes.map((p: string) => pchip(p)).join('')}</div>
        ${ui.styleModal.loading ? `<p class="muted sm-t"><i class="rn-spin"></i> Drawing all sample slides in your brand…</p>` : ''}
        ${ui.styleModal.error ? `<p class="err-t">${ic('alert', 13)} ${e(ui.styleModal.error)}</p>` : ''}
        <div class="stym-slides${modalStyle.kind === 'reel' ? ' is-reel' : ''}">${(ui.styleModal.images.length ? ui.styleModal.images : modalStyle.preview ? [modalStyle.preview] : []).map((u: string, i: number) => `<img src="${e(u)}" alt="Sample slide ${i + 1}">`).join('')}</div>
      </div>
    </div></div>` : '';

  return `${brand()}<section class="card"><div class="sec-h"><h3>Styles</h3>${runBtn('previews', 'Redraw previews', 'refresh')}</div>
      <p class="muted sm-t">A style carries the idea: how the post looks. Flash picks a ready one that fits each post’s purpose, and varies them. Click any ready style to inspect all slides in your brand.</p>
      <div class="sty-f">${seg('state', [['ready', `Ready ${ready}`], ['coming', `Coming ${all.length - ready}`], ['all', `All ${all.length}`]])}${seg('kind', [['all', 'All formats'], ['post', 'Picture posts'], ['reel', 'Reels']])}
        <select class="in" data-change="socLibGroup" aria-label="Look"><option value="all">Any look</option>${groupOpts.map(([id, g]) => `<option value="${e(id)}" ${f.group === id ? 'selected' : ''}>${e(g.name)}</option>`).join('')}</select>
        <select class="in" data-change="socLibPurpose" aria-label="Good for"><option value="all">Good for any purpose</option>${Object.keys(d.purposes).map((p) => `<option value="${p}" ${f.purpose === p ? 'selected' : ''}>Good for ${e(pname(p))}</option>`).join('')}</select></div>
      ${uncovered.length ? `<p class="err-t" style="margin-top:10px">${ic('alert', 13)} No active styles fit <b>${uncovered.map((p) => e(pname(p))).join(', ')}</b> in your weekly plan: Flash will fall back to free-form design until you switch one on.</p>` : ''}</section>
    ${body || '<section class="card"><p class="oc-empty">No styles match these filters.</p></section>'}${modal}`;
}

// ---------------------------------------------------------------- Results
function results() {
  const d = C.data;
  const done = d.posts.filter((p: any) => p.status === 'posted');
  const m = (p: any) => p.metrics['7d'] ?? p.metrics['48h'];
  const measured = done.filter(m);
  const apiOn = !!C.h.conn('instagram_api')?.on;
  // The summary: plain numbers (no chart: a handful of posts doesn't make a trend).
  const reach = measured.reduce((a: number, p: any) => a + (m(p).reach ?? 0), 0);
  const best = [...measured].sort((a: any, b: any) => (m(b).reach ?? 0) - (m(a).reach ?? 0))[0];
  const week = done.filter((p: any) => p.done_at && String(p.done_at).slice(0, 10) >= monday(d.today)).length;
  const tile = (label: string, value: string, sub: string, img = '') => `<div class="rs-t">${img}<div><span class="rs-l">${label}</span><b class="rs-v">${value}</b><span class="rs-s">${sub}</span></div></div>`;
  const summary = done.length ? `<div class="rs">
      ${tile('Posts up', String(done.length), week ? `${week} this week` : 'None yet this week')}
      ${tile('People reached', num(reach), measured.length ? `across ${measured.length} post${measured.length === 1 ? '' : 's'} with results` : 'Results come 48 hours after a post')}
      ${best ? tile('Best post', `${num(m(best).reach)} reached`, e(best.title), best.images?.[0] ? `<img src="${e(best.images[0])}" alt="" loading="lazy">` : '') : tile('Best post', '–', 'Once a post has results')}
      ${tile('Results read', `${measured.length} of ${done.length}`, 'At 48 hours and 7 days')}</div>` : '';
  const COMPARE = 6;

  const by = (key: 'purpose' | 'styleName') => {
    const g = new Map<string, any[]>();
    const none = key === 'purpose' ? 'before' : 'free';
    for (const p of measured) (g.get(p[key] || none) ?? g.set(p[key] || none, []).get(p[key] || none)!).push(p);
    return [...g.entries()].map(([k, l]) => {
      const avg = (f: string) => { const v = l.map((p) => m(p)[f]).filter((x: any) => x != null); return v.length ? Math.round(v.reduce((a: number, b: number) => a + b, 0) / v.length) : null; };
      return `<tr><td>${k === 'before' ? '<span class="chip c-gray" title="Posted before the Plan gave posts a purpose">Before the plan</span>' : k === 'free' ? '<span class="muted">Free design</span>' : key === 'purpose' ? pchip(k) : e(k)}</td><td>${l.length}</td><td>${num(avg('reach'))}</td><td>${num(avg('views'))}</td><td>${num(avg('likes'))}</td><td>${num(avg('saves'))}</td><td>${num(avg('shares'))}</td><td>${num(avg('comments'))}</td></tr>`;
    }).join('');
  };
  const head = '<tr><th></th><th>Posts</th><th>Reach</th><th>Views</th><th>Likes</th><th>Saves</th><th>Shares</th><th>Comments</th></tr>';
  return `${runsCard(['learn', 'measure'])}
    ${summary}
    <section class="card"><div class="sec-h"><h3>Posted <span class="count soft">${done.length}</span></h3></div>
      <p class="muted sm-t">${apiOn ? 'Numbers come from Instagram 48 hours and 7 days after a post goes up. For a post you put up yourself, log its numbers.' : 'Instagram posting isn’t connected, so log each post’s numbers after you post it.'} The highlighted number is what that post is for: saves for Teach, shares for Entertain, comments for Connect.</p>
      ${done.length ? `<div class="res">${done.map((p: any) => {
        const x = m(p);
        const pri = PRIMARY_METRIC[p.purpose]?.key ?? 'reach';
        const cell = (k: string, lbl: string, val: any) => `<span class="${pri === k ? 'pri' : ''}"><b>${num(val)}</b>${lbl}</span>`;
        const canManual = !apiOn || !p.igMedia;
        return `<div class="res-r">${p.images?.[0] ? `<img src="${e(p.images[0])}" alt="" loading="lazy">` : '<span></span>'}
        <div class="grow"><b>${e(p.title)}</b><span class="muted sm-t">${pchip(p.purpose, p.ending)} ${e(p.styleName)}${p.format ? ` · ${e(fmtLabel(p.format))}` : ''} · ${e(stamp(p.done_at))}</span></div>
        ${x ? `<div class="res-n">${cell('reach', 'reach', x.reach)}${p.format === 'reel' || x.views != null ? cell('views', 'views', x.views) : ''}${cell('likes', 'likes', x.likes)}${cell('saves', 'saves', x.saves)}${cell('shares', 'shares', x.shares)}${cell('comments', 'comments', x.comments)}</div><em class="res-when">${p.metrics['7d'] ? '7 days' : '48 hours'}</em>`
          : `<span class="muted sm-t">${!canManual ? 'Waiting for 48h insights' : 'No numbers yet'}</span>`}
        ${canManual ? `<button class="btn sm${x ? ' ghost' : ''}" data-act="socMetricOpen" data-arg="${e(p.id)}">${x ? 'Update numbers' : `${ic('plus', 12)} Log numbers`}</button>` : ''}
        ${p.permalink ? `<a class="btn sm ghost" href="${e(p.permalink)}" target="_blank" rel="noopener" aria-label="Open on Instagram">${ic('link')}</a>` : ''}
        ${ui.metricOpen === p.id ? `<form class="res-mform" data-form="socMetric"><input type="hidden" name="item" value="${e(p.id)}">
          <input class="in" type="number" min="0" name="reach" placeholder="Reach" value="${x?.reach ?? ''}">
          <input class="in" type="number" min="0" name="views" placeholder="Views" value="${x?.views ?? ''}">
          <input class="in" type="number" min="0" name="likes" placeholder="Likes" value="${x?.likes ?? ''}">
          <input class="in" type="number" min="0" name="saves" placeholder="Saves" value="${x?.saves ?? ''}">
          <input class="in" type="number" min="0" name="shares" placeholder="Shares" value="${x?.shares ?? ''}">
          <input class="in" type="number" min="0" name="comments" placeholder="Comments" value="${x?.comments ?? ''}">
          <button class="btn sm primary" type="submit">Save</button><button class="btn sm ghost" type="button" data-act="socMetricOpen" data-arg="">Cancel</button></form>` : ''}
      </div>`; }).join('')}</div>`
        : '<p class="oc-empty">Posts that go up show here, with how they did.</p>'}
      ${done.length && measured.length < COMPARE ? `<p class="muted sm-t">${ic('chart', 12)} Comparisons by purpose and by style appear once ${COMPARE} posts have results (${measured.length} so far).</p>` : ''}</section>
    ${lessonsCard()}
    ${measured.length >= COMPARE ? `<div class="two"><section class="card"><h3>By purpose</h3><div class="u-scroll"><table class="tbl">${head}${by('purpose')}</table></div></section><section class="card"><h3>By style</h3><div class="u-scroll"><table class="tbl">${head}${by('styleName')}</table></div></section></div>` : ''}`;
}

// ---------------------------------------------------------------- Setup & Product Photos
function setup() {
  const d = C.data;
  const photos: any[] = d.pictures?.list ?? [];
  const tracks: string[] = d.musicList ?? [];
  const on = (id: string) => !!C.h.conn(id)?.on;
  // One line on top: what Flash can do on its own with what's connected, and the next thing to connect.
  const maker = !!d.pictures?.maker;
  const auto = on('instagram_api') && on('imgbb');
  const can = [maker ? 'makes the pictures' : '', auto ? 'posts on Instagram on its own' : on('instagram_api') ? 'posts Reels on Instagram on its own' : '', on('instagram') ? 'studies competitors’ Instagram' : ''].filter(Boolean);
  const next = !maker ? 'Connect an image maker so Flash can draw pictures.' : !on('instagram_api') ? 'Connect Instagram posting and approved posts go up by themselves.' : !on('imgbb') ? 'Connect ImgBB so picture posts go up by themselves too.' : !on('instagram') ? 'Connect Instagram in Chrome so Flash can study competitors.' : '';
  const status = `<div class="su-st ${next ? 'part' : 'all'}">${ic(next ? 'alert' : 'check', 15)}<div><b>${can.length ? `Flash ${can.length > 1 ? `${can.slice(0, -1).join(', ')} and ${can[can.length - 1]}` : can[0]}.` : 'Flash can’t make posts yet.'}</b>${next ? ` <span>${next}</span>` : ' <span>Everything is connected.</span>'}</div></div>`;
  const sel = ui.phSel;
  return `${runsCard(['photos', 'previews'])}
    <section class="card"><h3>Connections</h3>${status}${C.needs}</section>
    <section class="card"><div class="sec-h"><div><h3>Product photos <span class="count soft">${photos.length}</span></h3><p class="muted sm-t">Flash uses your real photos in posts${d.pictures?.maker ? ', and as references for AI scenes' : ''}. Remove logos, banners and anything off-brand.</p></div>
        <div class="row">${sel ? `<button class="btn sm ghost" data-act="socPhSel" data-arg="">Cancel</button><button class="btn sm danger" data-act="socPhDel" ${sel.length ? '' : 'disabled'}>${ic('x', 12)} Remove ${sel.length || ''}</button>`
          : `${photos.length ? `<button class="btn sm ghost" data-act="socPhSel" data-arg="on">Select</button>` : ''}<label class="btn sm ph-up">${ic('upload', 13)} Upload photo<input type="file" accept="image/png,image/jpeg,image/webp" data-change="socUploadPhoto"></label>
          ${runBtn('photos', 'Collect from website', 'image', { off: C.S.business?.site ? '' : 'Add your website first' })}`}</div></div>
      ${photos.length ? `<div class="ph-grid${sel ? ' selecting' : ''}">${photos.map((ph) => {
        const picked = !!sel?.includes(ph.file);
        return `<div class="ph-c${picked ? ' picked' : ''}" title="${e(ph.title)}">${sel ? `<button class="ph-pick" data-act="socPhPick" data-arg="${e(ph.file)}" aria-pressed="${picked}" aria-label="${picked ? 'Unselect' : 'Select'} ${e(ph.title)}"></button>` : ''}
          <img src="${e(ph.url)}" alt="${e(ph.title)}" loading="lazy">${sel ? `<span class="ph-tick">${picked ? ic('check', 12) : ''}</span>` : `<button class="ph-del" data-act="socDelPhoto" data-arg="${e(ph.file)}" title="Remove photo" aria-label="Remove ${e(ph.title)}">${ic('x', 12)}</button>`}</div>`;
      }).join('')}</div>`
        : '<p class="oc-empty">No product photos yet. Collect them from your website or upload your own.</p>'}</section>
    <section class="card"><div class="sec-h"><h3>Video & audio (Reels)</h3>
        <label class="btn sm ph-up">${ic('upload', 13)} Upload track<input type="file" accept=".mp3,.m4a,.aac,.wav,audio/*" data-change="socUploadMusic"></label></div>
      <div class="li-row"><span class="${d.ffmpeg ? 'ok' : 'todo'}">${d.ffmpeg ? ic('check', 13) : ''}</span><div class="grow"><b>Video engine (ffmpeg)</b><span>${d.ffmpeg ? 'Installed: Reel styles can make MP4s' : 'Not found on this computer. Install ffmpeg to make Reels.'}</span></div></div>
      <div class="li-row"><span class="${d.igAudio || tracks.length ? 'ok' : 'todo'}">${d.igAudio || tracks.length ? ic('check', 13) : ''}</span><div class="grow"><b>Background music</b><span>${d.igAudio ? `Instagram Audio API connected: Reels auto-pick commercial-safe music.${tracks.length ? ` ${tracks.length} uploaded fallback track${tracks.length === 1 ? '' : 's'} for downloads.` : ''}` : tracks.length ? `${tracks.length} royalty-free track${tracks.length === 1 ? '' : 's'} for Reels` : 'Connect Unified Instagram login for Audio API, or upload a track below'}</span></div></div>
      ${tracks.length ? `<div class="mus-list">${tracks.map((tr) => `<div class="mus-row"><span class="grow">${e(tr)}</span><button class="btn sm ghost" data-act="socDelMusic" data-arg="${e(tr)}" aria-label="Remove ${e(tr)}">${ic('x', 12)}</button></div>`).join('')}</div>` : ''}
    </section>`;
}

// ---------------------------------------------------------------- Ready for you: preview + review
function slideIdxFor(path: string, content: any): number {
  const m = /^(slides|pages|tweets|points|messages)\.(\d+)/.exec(path);
  if (!m) return 0;
  const idx = Number(m[2]);
  if (m[1] === 'points' && (content?.hook || content?.title)) return idx + 1;
  return idx;
}
function postPreview(r: any, c: FlowCtx) {
  C = { ...C, S: c.S, data: c.data, h: c.h };
  syncBiz(c.S.business?.id);
  const imgs: string[] = r.images ?? [];
  const i = Math.min(c.S.slide, Math.max(0, imgs.length - 1));
  if (!c.S.editing) { ui.captionItem = ''; ui.captionDraft = ''; }
  else if (ui.captionItem !== r.id) { ui.captionItem = r.id; ui.captionDraft = String(r.text ?? ''); }
  const capVal = c.S.editing ? ui.captionDraft : String(r.text ?? '');
  const capCount = capVal.length;
  const text = c.S.editing
    ? `<div class="rv-fh"><b>Caption</b><span class="char-c${capCount > 2100 ? ' warn' : ''}">${capCount} / 2200</span></div><textarea class="ta" id="edit-text" data-input="socEditCaption" rows="10">${e(capVal)}</textarea>`
    : `<div class="caption">${e(r.text ?? '').replace(/\n/g, '<br>')}</div>`;
  const posting = postOn(r);
  const targets = postTargets(r);
  const auto = posting || targets.length > 0;
  const thumbs = imgs.length > 1 ? `<div class="pv-thumbs">${imgs.map((u: string, idx: number) => `<button class="pv-th${idx === i ? ' on' : ''}" data-act="socSlide" data-arg="${idx}" aria-label="Show slide ${idx + 1}"><img src="${e(u)}" alt=""></button>`).join('')}</div>` : '';
  const audio = r.audio?.audio_id ? r.audio : null;
  const legacySync = !!(audio?.download_url && !audio?.baked);
  const audioNote = r.video ? `<div class="reel-badge">${ic('play', 12)} ${r.seconds ? `${r.seconds}s Reel` : 'Reel'} · ${audio ? `♪ ${e(audio.title)}${audio.display_artist ? ` · ${e(audio.display_artist)}` : ''}` : c.data?.music || r.style === 'green-screen-meme-reel' || r.style === 'tweet-reaction-reel' ? 'Audio included (unmute player to listen)' : 'Silent track (pick Instagram music or upload audio in Setup)'}</div>` : '';
  const redrawBanner = ui.rewriteBusy === r.id ? `<div class="pl-dirty" style="margin-bottom:10px"><i class="rn-spin"></i><div class="grow"><b>Redrawing slides with your words…</b> <span class="muted sm-t">Takes a few seconds.</span></div></div>` : '';
  const whenTxt = r.slot && r.when ? `at its time (${e(r.when.replace(/^Goes up /, ''))}), or at once if that’s passed` : 'within a minute';
  const targetTxt = targets.length
    ? `${e(agentShort())} posts it in Chrome to ${targets.map((t) => (t === 'instagram' ? 'Instagram' : 'X')).join(' and ')}${!targets.includes('instagram') && posting ? ' (and Instagram via API)' : ''}`
    : `FlashForward posts it on Instagram${c.h.conn('instagram_api')?.account ? ` (${e(c.h.conn('instagram_api').account)})` : ''}`;

  return `${redrawBanner}<div class="post-ig">
    <div>
      <div class="slide img">${r.video ? `<video src="${e(r.video)}" poster="${e(imgs[0] ?? '')}" controls${audio?.baked ? '' : ' muted'} playsinline loop preload="metadata"${legacySync ? ' data-reel-sync="1"' : ''} aria-label="The Reel${r.seconds ? `, ${e(r.seconds)} seconds` : ''}"></video>${legacySync ? `<audio data-reel-audio src="${e(audio.download_url)}" preload="metadata" loop></audio>` : ''}` : `<img src="${e(imgs[i] ?? '')}" alt="Slide ${i + 1} of ${imgs.length}">`}
        ${!r.video && imgs.length > 1 ? `<div class="slide-n"><button data-act="slide" data-arg="-1" aria-label="Previous slide">${ic('chevron', 14, 'flip')}</button><span>${i + 1} / ${imgs.length}</span><button data-act="slide" data-arg="1" aria-label="Next slide">${ic('chevron', 14)}</button></div>` : ''}</div>
      ${thumbs}${audioNote}${legacySync ? `<div class="mus-bar"><button class="btn sm ghost" data-act="socPreviewAudioToggle">${ic('play', 12)} Play / pause with music</button><span class="muted sm-t">${fmtDur(audio.duration_in_ms || 0)}</span></div>` : ''}
    </div>
    <div>${text}<p class="muted sm-t">${auto ? `${ic('send', 12)} When you approve it, ${targetTxt} ${whenTxt}.`
      : `${ic('download', 12)} After you approve it, download the ${r.video ? 'Reel' : 'slides'} and copy the caption from <a href="#/tool/social/overview">Social posts → Overview</a>, or pick a site under <b>Post with ${e(agentShort())}</b>.${c.h.conn('instagram_api')?.on && !posting ? ` Auto-posting via API also needs <a href="#" data-act="connect" data-arg="imgbb">ImgBB</a>.` : ''}`}</p></div></div>`;
}

/** The words on the slides, as fields: every text in the content except picture names. */
function fields(content: any, path: string[] = [], out: { path: string; label: string; value: string; long: boolean; softMax: number }[] = []) {
  if (typeof content === 'string') {
    const key = path.at(-1) ?? '';
    if (!IMG.test(content) && !['picture', 'from', 'clip'].includes(key) && !/^pictures?\.\d+$/.test(path.slice(-2).join('.'))) {
      const label = path.map((p) => (/^\d+$/.test(p) ? String(Number(p) + 1) : PART[p] ?? p)).join(' ').replace(/ (\d+) /g, ' $1 · ');
      const softMax = key === 'title' || key === 'hook' || key === 'top' || key === 'bottom' ? 85 : 180;
      out.push({ path: path.join('.'), label, value: content, long: content.length > 60, softMax });
    }
  } else if (Array.isArray(content)) content.forEach((x, i) => fields(x, [...path, String(i)], out));
  else if (content && typeof content === 'object') for (const [k, v] of Object.entries(content)) fields(v, [...path, k], out);
  return out;
}
function setPath(obj: any, path: string, value: string) {
  const ks = path.split('.');
  let o = obj;
  for (const k of ks.slice(0, -1)) o = o[/^\d+$/.test(k) ? Number(k) : k];
  o[ks.at(-1)!] = value;
}
function clampScale(v: unknown): number {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return 1;
  return Math.round(Math.min(1.5, Math.max(0.75, n)) * 100) / 100;
}
function review(r: any, c: ViewCtx) {
  C = c;
  syncBiz(c.S.business?.id);
  if (r.tool !== T || r.kind !== 'post' || !r.style) return null;
  const d = c.data;
  const making = (d?.live ?? []).some((x: any) => x.step === 'write_post' && String(x.input?.replace ?? '') === r.id);
  const busy = ui.rewriteBusy === r.id || ui.redoBusy === r.id || making || (ui.clipModal?.itemId === r.id && !!ui.clipModal?.busyClip);
  const busyLabel = ui.rewriteBusy === r.id ? 'Redrawing slides with your edits… Approve & schedule and Discard stay paused until it finishes.'
    : ui.clipModal?.itemId === r.id && ui.clipModal?.busyClip ? 'Swapping clip and rendering video… Approve & schedule and Discard stay paused until it finishes.'
    : 'Making the updated version… Approve & schedule and Discard stay paused until it finishes.';
  if (!c.S.editing) { ui.editItem = ''; ui.edits = {}; ui.textScale = 1; }
  else if (ui.editItem !== r.id) { ui.editItem = r.id; ui.edits = {}; ui.textScale = clampScale(r.textScale); }
  if (c.S.editing) {
    const f = r.style === 'designed' || r.style === 'free' ? [] : fields(r.content ?? {});
    const scalePct = Math.round(ui.textScale * 100);
    const presets: [number, string][] = [[0.85, 'Small'], [1, 'Normal'], [1.15, 'Large'], [1.3, 'XL']];
    return {
      busy: ui.rewriteBusy === r.id,
      busyLabel,
      html: `<section class="rv-ed">
        <div class="rv-fs">
          <div class="rv-fh"><span>Slide text size</span><b class="rv-fs-val" id="soc-font-val">${scalePct}%</b></div>
          <div class="rv-fs-bar">
            <button type="button" class="btn sm" data-act="socEditFontStep" data-arg="-0.05" aria-label="Decrease text size"${scalePct <= 75 ? ' disabled' : ''}>A−</button>
            <input type="range" class="rv-fs-range" id="soc-font-range" min="75" max="150" step="5" value="${scalePct}" data-input="socEditFontRange" aria-label="Slide text size percentage">
            <button type="button" class="btn sm" data-act="socEditFontStep" data-arg="0.05" aria-label="Increase text size"${scalePct >= 150 ? ' disabled' : ''}>A+</button>
          </div>
          <div class="rv-fs-presets">${presets.map(([s, lbl]) => `<button type="button" class="btn sm${Math.abs(ui.textScale - s) < 0.01 ? ' primary' : ''}" data-act="socEditFontSet" data-arg="${s}">${lbl} (${Math.round(s * 100)}%)</button>`).join('')}</div>
        </div>
        <h4>Words on the slides</h4>${f.length ? f.map((x) => {
        const val = ui.edits[x.path] ?? x.value;
        const sIdx = slideIdxFor(x.path, r.content);
        const fid = `ed-${x.path.replace(/[^a-z0-9_-]/gi, '_')}`;
        return `<label class="rv-f"><span class="rv-fh"><span>${e(x.label)}</span><span class="char-c${val.length > x.softMax ? ' warn' : ''}" id="cc-${fid}">${val.length} / ~${x.softMax}</span></span>
          ${x.long ? `<textarea class="ta" id="${fid}" rows="3" data-cpath="${e(x.path)}" data-slide-idx="${sIdx}" data-soft-max="${x.softMax}" data-input="socEditField">${e(val)}</textarea>`
            : `<input class="in" id="${fid}" data-cpath="${e(x.path)}" data-slide-idx="${sIdx}" data-soft-max="${x.softMax}" data-input="socEditField" value="${e(val)}">`}</label>`;
      }).join('')
        : '<p class="muted sm-t">Slides designed freely by Flash can’t be edited word by word. Edit the caption above, change text size, or try another style.</p>'}
        <p class="muted sm-t">${ic('refresh', 12)} Save &amp; redraw renders the slides with your words and text size at once. Flash learns from what you changed.</p></section>`,
      save: () => {
        if (ui.rewriteBusy) return;
        const content = JSON.parse(JSON.stringify(r.content ?? {}));
        document.querySelectorAll<HTMLInputElement>('[data-cpath]').forEach((el) => setPath(content, el.dataset.cpath!, el.value));
        const caption = (document.getElementById('edit-text') as HTMLTextAreaElement | null)?.value ?? ui.captionDraft ?? r.text;
        const textScale = clampScale(ui.textScale);
        c.S.editing = false; ui.edits = {}; ui.editItem = ''; ui.textScale = 1; ui.captionItem = ''; ui.captionDraft = '';
        ui.rewriteBusy = r.id;
        c.h.toast('Redrawing the slides…', 'refresh');
        c.h.render();
        void c.h.call(T, 'rewrite', { item: r.id, content, caption, textScale }).then(async () => {
          ui.rewriteBusy = '';
          await c.h.refresh();
          c.h.toast('Saved and redrawn. Flash writes closer to this next time.', 'sparkle');
          c.h.render();
        }).catch((er: any) => {
          ui.rewriteBusy = '';
          c.h.toast(`Couldn’t save: ${e(er.message)}`, 'alert');
          c.h.render();
        });
      },
    };
  }
  const fit = (d?.styles ?? []).filter((s: any) => s.usable && s.id !== r.style && s.purposes.includes(r.purpose));
  const others = (d?.styles ?? []).filter((s: any) => s.usable && s.id !== r.style && !s.purposes.includes(r.purpose));
  const check = r.check;
  const pickOpen = ui.stylePickItem === r.id;
  const pickedStyle = pickOpen && ui.stylePickSel ? (d?.styles ?? []).find((s: any) => s.id === ui.stylePickSel) : null;
  const picker = pickOpen ? `<div class="soc-modal-wrap">
    <div class="soc-modal-bg" data-act="socCloseModal"></div>
    <div class="soc-modal" role="dialog" aria-modal="true">
      <div class="soc-modal-h"><div class="grow"><h3>Try another style</h3><span class="muted sm-t">Pick a style to remake “${e(r.title)}”. Flash will keep the idea and redraw it.</span></div>
        <button class="icon-btn" data-act="socCloseModal" aria-label="Close">${ic('x', 14)}</button></div>
      <div class="soc-modal-b">
        ${pickedStyle ? `<div class="pl-dirty" style="margin-bottom:0"><div class="grow"><b>Remake in “${e(pickedStyle.name)}”?</b> <span class="muted sm-t">Replaces the current version in Ready for you.</span></div>
          <button class="btn sm ghost" data-act="socPickSel" data-arg="">Back</button>
          <button class="btn sm primary" data-act="socRedoConfirm" data-arg="${e(`${r.id}|${pickedStyle.id}`)}" ${ui.redoBusy ? 'disabled' : ''}>${ui.redoBusy ? '<i class="rn-spin"></i> Starting…' : `${ic('layers', 13)} Remake now`}</button></div>` : ''}
        ${fit.length ? `<h4>Fits ${e(pname(r.purpose))}</h4><div class="spick-grid">${fit.map((s: any) => `<button class="spick${s.kind === 'reel' ? ' is-reel' : ''}" data-act="socPickSel" data-arg="${e(s.id)}">${s.preview ? `<img src="${e(s.preview)}" alt="">` : `<div class="sp-ph p-gray"><b>${e(s.name)}</b></div>`}<div class="spick-b"><b>${e(s.name)}</b><span>${e(s.format)}</span></div></button>`).join('')}</div>` : ''}
        ${others.length ? `<h4>Other styles</h4><div class="spick-grid">${others.map((s: any) => `<button class="spick${s.kind === 'reel' ? ' is-reel' : ''}" data-act="socPickSel" data-arg="${e(s.id)}">${s.preview ? `<img src="${e(s.preview)}" alt="">` : `<div class="sp-ph p-gray"><b>${e(s.name)}</b></div>`}<div class="spick-b"><b>${e(s.name)}</b><span>${e(s.format)}</span></div></button>`).join('')}</div>` : ''}
      </div>
    </div></div>` : '';

  const curStyle = (d?.styles ?? []).find((s: any) => s.id === r.style);
  const canSwapClip = curStyle && CLIP_MAKERS.includes(curStyle.maker);
  const canMusic = r.format === 'reel' && !!d?.igAudio;

  return {
    busy,
    busyLabel,
    html: `<section class="rv-chain">
      <div class="chain"><span><em>For</em>${pchip(r.purpose, r.ending)}</span><span><em>Idea</em><b>${e(r.hook ?? r.title)}</b></span><span><em>Style</em><b>${e(r.styleName)}</b></span></div>
      ${check ? `<p class="sm-t ${check.ok === false && !check.fixed ? 'err-t' : 'muted'}">${ic(check.ok ? 'check' : 'eye', 12)} ${check.ok === null ? e(check.problems?.[0] ?? 'Not checked.') : check.ok ? 'Flash looked over the slides: they read right.' : check.fixed ? `Flash fixed: ${e(check.problems.join(' '))}` : `Flash spotted: ${e(check.problems.join(' '))}`}</p>` : ''}
      ${altClipsHtml(r)}${r.otherIdeas?.length ? `<p class="muted sm-t">${ic('sparkle', 12)} Other ideas Flash weighed: ${r.otherIdeas.map((x: any) => e(x.title)).join(' · ')}</p>` : ''}
      ${making ? `<p class="sm-t"><i class="rn-spin"></i> Making it again. The new version replaces this one here.</p>` : `<div class="row wrap">
        <button class="btn sm" data-act="socOpenPicker" data-arg="${e(r.id)}" ${ui.redoBusy === r.id ? 'disabled' : ''}>${ui.redoBusy === r.id ? '<i class="rn-spin"></i> Remaking…' : `${ic('layers', 13)} Try another style…`}</button>
        ${canMusic ? `<button class="btn sm" data-act="socOpenMusic" data-arg="${e(r.id)}">${ic('play', 12)} ${r.audio?.title ? 'Change music…' : 'Add music…'}</button>` : ''}
        ${canSwapClip ? `<button class="btn sm" data-act="socOpenClips" data-arg="${e(`${r.id}|${curStyle.maker}`)}">${ic('refresh', 12)} Swap clip…</button>` : ''}
        ${r.purpose === 'connect' || r.purpose === 'sell' ? '' : `<label class="pick">${ic('target', 13)}<select class="in" data-change="socRedoEnding" data-arg="${e(r.id)}" aria-label="Ending" ${ui.redoBusy === r.id ? 'disabled' : ''}><option value="-" selected>Ends with: ${r.ending ? e(pname(r.ending)) : 'nothing extra'}</option>${['', 'sell', 'connect', 'show'].filter((x) => x !== r.ending && x !== r.purpose).map((x) => `<option value="${x}">${x ? `End with ${e(pname(x))}` : 'No ending'}</option>`).join('')}</select></label>`}
      </div>`}
      ${picker}${musicModalHtml(r)}${clipModalHtml(r)}
    </section>`,
  };
}

/** The other clips Flash shortlisted for this idea: one click swaps the clip, keeping the words (no agent run). */
function altClipsHtml(r: any) {
  const alts = (Array.isArray(r.altClips) ? r.altClips : []).filter((x: any) => x?.file && x.file !== r.content?.clip);
  if (!alts.length) return '';
  const busy = ui.clipModal?.itemId === r.id && ui.clipModal?.busyClip;
  return `<div class="alt-clips"><p class="muted sm-t">${ic('refresh', 12)} Flash also shortlisted these clips for this idea:</p>
    <div class="alt-clips-row">${alts.map((x: any) => `<div class="alt-clip">
      ${x.url ? `<video src="${e(x.url)}" muted loop playsinline autoplay preload="metadata"></video>` : ''}
      <div class="alt-clip-b"><span class="sm-t">${e(x.why || x.desc || x.file)}</span>
        <button type="button" class="btn sm" data-act="socAltClip" data-arg="${e(`${r.id}|${x.file}`)}" ${busy ? 'disabled' : ''}>${busy === x.file ? '<i class="rn-spin"></i> Swapping…' : 'Use this clip'}</button></div>
    </div>`).join('')}</div></div>`;
}

const AUDIO_MOOD_CHIPS = ['upbeat', 'chill', 'warm', 'energetic', 'festive', 'acoustic'];
function musicModalHtml(r?: any) {
  const m = ui.musicModal;
  if (!m || (r && m.itemId !== r.id)) return '';
  const curId = r?.audio?.audio_id ?? '';
  return `<div class="soc-modal-wrap">
    <div class="soc-modal-bg" data-act="socCloseModal"></div>
    <div class="soc-modal" role="dialog" aria-modal="true">
      <div class="soc-modal-h"><div class="grow"><h3>Choose Instagram music</h3><span class="muted sm-t">Commercial-safe tracks from Instagram’s library: mixed straight into your Reel.</span></div>
        <button class="icon-btn" data-act="socCloseModal" aria-label="Close">${ic('x', 14)}</button></div>
      <div class="soc-modal-b">
        <div class="row wrap"><input class="in grow" id="soc-mus-q" value="${e(m.query)}" placeholder="Search mood or keyword (e.g. upbeat, chill, acoustic)" data-input="socMusicQuery">
          <button class="btn sm primary" data-act="socMusicSearch" ${m.saving ? 'disabled' : ''}>${ic('search', 13)} Search</button>
          ${curId ? `<button class="btn sm ghost" data-act="socSetAudio" data-arg="-1" ${m.saving ? 'disabled' : ''}>Remove music</button>` : ''}</div>
        <div class="row wrap">${AUDIO_MOOD_CHIPS.map((md) => `<button class="btn sm ${m.query.toLowerCase() === md ? 'primary' : 'ghost'}" data-act="socMusicMood" data-arg="${md}" ${m.saving ? 'disabled' : ''}>${md}</button>`).join('')}</div>
        ${m.loading ? '<p class="muted sm-t"><i class="rn-spin"></i> Searching Instagram’s library…</p>' : ''}
        ${m.saving ? '<p class="muted sm-t"><i class="rn-spin"></i> Mixing track into your Reel…</p>' : ''}
        ${m.error ? `<p class="err-t">${ic('alert', 13)} ${e(m.error)}</p>` : ''}
        <div class="mus-pick-list">${m.tracks.map((tr: any, idx: number) => {
          const playing = m.playingUrl === tr.download_url;
          const active = curId === tr.audio_id;
          return `<div class="mus-pick-row${active ? ' on' : ''}">
            <button class="icon-btn" data-act="socMusicPlay" data-arg="${idx}" aria-label="${playing ? 'Pause' : 'Play'} ${e(tr.title)}">${ic(playing ? 'pause' : 'play', 13)}</button>
            <div class="grow"><b>${e(tr.title)}</b><span class="muted sm-t">${e(tr.display_artist || 'Instrumental')} · ${fmtDur(tr.duration_in_ms || 0)}</span></div>
            ${active ? '<span class="chip c-green">Selected</span>' : `<button class="btn sm" data-act="socSetAudio" data-arg="${idx}" ${m.saving ? 'disabled' : ''}>Use track</button>`}
          </div>`;
        }).join('') || (!m.loading ? '<p class="muted sm-t">No tracks found. Try another mood word.</p>' : '')}</div>
      </div>
    </div></div>`;
}

function clipModalHtml(r?: any) {
  const m = ui.clipModal;
  if (!m || (m as any).inline || (r && m.itemId !== r.id)) return '';
  const curClip = String(r?.content?.clip ?? '');
  const q = m.query.trim().toLowerCase();
  const list = q ? m.clips.filter((c: any) => c.file.toLowerCase().includes(q) || c.mood.toLowerCase().includes(q) || c.desc.toLowerCase().includes(q)) : m.clips;
  return `<div class="soc-modal-wrap">
    <div class="soc-modal-bg" data-act="socCloseModal"></div>
    <div class="soc-modal" role="dialog" aria-modal="true">
      <div class="soc-modal-h"><div class="grow"><h3>Swap background clip</h3><span class="muted sm-t">Re-renders only the video in ~2 seconds, keeping your text and music.</span></div>
        <button class="icon-btn" data-act="socCloseModal" aria-label="Close">${ic('x', 14)}</button></div>
      <div class="soc-modal-b">
        <input class="in" value="${e(m.query)}" placeholder="Filter by mood or description (e.g. walking, surprised, excited)" data-input="socClipQuery">
        ${m.loading ? '<p class="muted sm-t"><i class="rn-spin"></i> Loading clips…</p>' : ''}
        ${m.error ? `<p class="err-t">${ic('alert', 13)} ${e(m.error)}</p>` : ''}
        ${m.busyClip ? `<p class="muted sm-t"><i class="rn-spin"></i> Re-rendering Reel with ${e(m.busyClip)}…</p>` : ''}
        <div class="clip-pick-grid">${list.slice(0, 36).map((cl: any) => {
          const active = curClip === cl.file;
          const isVid = /\.(mp4|mov|webm|m4v)$/i.test(cl.file);
          return `<div class="clip-pick${active ? ' on' : ''}">
            ${cl.url ? (isVid ? `<video src="${e(cl.url)}" muted loop playsinline preload="none" data-pv></video>` : `<img src="${e(cl.url)}" alt="${e(cl.file)}" loading="lazy">`) : ''}
            <div class="clip-pick-b"><b>${e(cl.mood)}</b><span class="muted sm-t">${e(cl.desc || cl.file)}</span>
              ${active ? '<span class="chip c-green">Current</span>' : `<button class="btn sm" data-act="socSwapClip" data-arg="${e(cl.file)}" ${m.busyClip ? 'disabled' : ''}>Use clip</button>`}</div>
          </div>`;
        }).join('')}</div>
      </div>
    </div></div>`;
}

/** Create post, style first (decided 2026-12-17): 1. pick a style from its previews; 2. its clip (random, or chosen) and
 *  anything to steer it, all optional. Flash then comes up with the idea for that style (lib/compose.ts). */
const CLIP_MAKERS = ['clip', 'ugc-clip', 'hook-clip', 'scene-clip'];
function createStyleCard(s: any, m: any) {
  const on = m.picked && m.style === s.id;
  const refs: string[] = ui.refs?.[s.id] ?? [];
  // A style with reference posts cycles through them after its own preview (in your brand).
  const frames = [...(s.preview ? [s.preview] : []), ...refs].slice(0, 5);
  const pv = frames.length > 1 ? `<div class="cyc n${frames.length}">${frames.map((src, i) => `<img src="${e(src)}" alt="" style="animation-delay:${i * 2.5}s"${i >= (s.preview ? 1 : 0) ? ' class="ref"' : ''}>`).join('')}${refs.length ? '<span class="cyc-tag">+ examples</span>' : ''}</div>`
    : s.preview ? `<img src="${e(s.preview)}" alt="${e(s.name)}" loading="lazy">`
    : `<div class="sty-cm">${ic(s.id === '' ? 'refresh' : s.kind === 'reel' ? 'play' : 'sparkle', 26)}<b>${e(s.name)}</b><span>${s.id === '' ? 'Any of the styles below' : s.maker === 'html' ? 'Flash designs every slide' : 'No preview yet'}</span></div>`;
  return `<button type="button" class="cr-sty${on ? ' on' : ''}${s.usable ? '' : ' off'}" data-act="socCreatePickStyle" data-arg="${e(s.id)}" ${s.usable ? '' : 'disabled'}>
    <div class="sty-pv${s.kind === 'reel' ? ' is-reel' : ''}">${pv}</div>
    <div class="cr-sty-b"><b>${e(s.name)}</b><span class="chip ${s.kind === 'reel' ? 'c-purple' : 'c-gray'}">${s.kind === 'reel' ? 'Reel' : 'Post'}</span>
      <span class="muted sm-t">${e(s.usable ? s.desc : s.makerName)}</span></div>
  </button>`;
}
function createModalHtml() {
  const m = ui.createModal;
  if (!m) return '';
  const d = C.data;
  const all = ((d.styles ?? []) as any[]).filter((s) => s.usable || s.status === 'ready');
  const sel = all.find((s: any) => s.id === m.style);
  const head = (title: string, sub: string) => `<div class="soc-modal-h"><div class="grow"><h3>${title}</h3><span class="muted sm-t">${sub}</span></div>
        <button class="icon-btn" data-act="socCloseModal" aria-label="Close">${ic('x', 14)}</button></div>`;

  if (m.step === 'style') {
    const list = all.filter((s: any) => m.kind === 'all' || s.kind === m.kind);
    const own = list.filter((s: any) => s.id === 'free');
    const rest = list.filter((s: any) => s.id !== 'free').sort((a: any, b: any) => Number(b.usable) - Number(a.usable));
    const auto = { id: '', name: 'Let Flash pick', desc: 'One of the styles that fit, at random', kind: m.kind === 'reel' ? 'reel' : 'post', usable: true, maker: 'html', preview: '' };
    return `<div class="soc-modal-wrap">
    <div class="soc-modal-bg" data-act="socCloseModal"></div>
    <div class="soc-modal soc-modal-lg" role="dialog" aria-modal="true">
      ${head('Create a post', 'Step 1 of 2: pick how it looks. Flash comes up with the post for that style.')}
      <div class="soc-modal-b">
        <div class="seg" role="tablist">${([['all', 'All'], ['post', 'Posts'], ['reel', 'Reels']] as const).map(([k, t]) => `<button class="${m.kind === k ? 'on' : ''}" data-act="socCreateKind" data-arg="${k}">${t}</button>`).join('')}</div>
        <div class="cr-stys">${[...own, auto, ...rest].map((s) => createStyleCard(s, m)).join('')}</div>
      </div>
    </div></div>`;
  }

  const purposes = Object.keys(d.purposes);
  const savedIdeas = (C.S.ideas ?? []).filter((i: any) => i.status === 'new' || i.status === 'liked').slice(0, 30);
  const isReel = sel?.kind === 'reel';
  const showMusic = !!d.igAudio && (isReel || !m.style);
  const isClip = !!sel && CLIP_MAKERS.includes(sel.maker);
  const q = m.clipQuery.trim().toLowerCase();
  const clips = q ? m.clips.filter((c: any) => `${c.file} ${c.mood} ${c.desc}`.toLowerCase().includes(q)) : m.clips;
  const picked = m.clips.find((c: any) => c.file === m.clip);
  const clipSec = isClip ? `<div class="brief-sec">
          <h4>The clip</h4>
          <p class="muted sm-t">Flash thinks of the idea, shortlists 3 clips that fit it, looks at them and builds the post on the best one.</p>
          <div class="seg" role="tablist">
            <button class="${!m.clipOpen && !m.clip ? 'on' : ''}" data-act="socCreateClip" data-arg="">Flash picks</button>
            <button class="${m.clipOpen || m.clip ? 'on' : ''}" data-act="socCreateClipOpen">Choose a clip</button>
          </div>
          ${m.clip ? `<p class="sm-t">Chosen: <b>${e(picked?.desc || m.clip)}</b> <button type="button" class="btn sm ghost" data-act="socCreateClipOpen">Change</button></p>` : ''}
          ${m.clipOpen ? `<input class="in" value="${e(m.clipQuery)}" placeholder="${sel?.maker === 'hook-clip' ? 'Filter (stunt, wait for it, near miss…)' : sel?.maker === 'scene-clip' ? 'Filter (shock, confused, utha le…)' : 'Filter (surprised, walking, happy…)'}" data-input="socCreateClipQuery">
            ${m.clipsLoading ? '<p class="muted sm-t"><i class="rn-spin"></i> Loading clips…</p>' : ''}
            <div class="clip-pick-grid">${clips.slice(0, 48).map((cl: any) => {
              const isVid = /\.(mp4|mov|webm|m4v)$/i.test(cl.file);
              return `<div class="clip-pick${m.clip === cl.file ? ' on' : ''}">
                ${cl.url ? (isVid ? `<video src="${e(cl.url)}" muted loop playsinline preload="none" data-pv></video>` : `<img src="${e(cl.url)}" alt="${e(cl.file)}" loading="lazy">`) : cl.poster ? `<img src="${e(cl.poster)}" alt="${e(cl.file)}" loading="lazy">` : ''}
                <div class="clip-pick-b"><b>${e(cl.mood)}</b><span class="muted sm-t">${e(cl.desc || cl.file)}</span>
                  ${m.clip === cl.file ? '<span class="chip c-green">Chosen</span>' : `<button type="button" class="btn sm" data-act="socCreateClip" data-arg="${e(cl.file)}">Use this clip</button>`}</div>
              </div>`;
            }).join('')}</div>` : ''}
        </div>` : '';

  return `<div class="soc-modal-wrap">
    <div class="soc-modal-bg" data-act="socCloseModal"></div>
    <div class="soc-modal soc-modal-lg" role="dialog" aria-modal="true">
      ${head('Create a post', 'Step 2 of 2: everything here is optional. Leave it and Flash decides.')}
      <div class="soc-modal-b">
        <div class="cr-sel">${sel?.preview ? `<img src="${e(sel.preview)}" alt="">` : `<span class="cr-sel-ic">${ic(sel?.kind === 'reel' ? 'play' : 'sparkle', 18)}</span>`}
          <div class="grow"><b>${e(sel?.name ?? 'Let Flash pick')}</b><span class="muted sm-t">${e(sel?.desc ?? 'One of the styles that fit, at random')}</span></div>
          <button type="button" class="btn sm ghost" data-act="socCreateBack">← Change style</button></div>

        ${clipSec}

        <div class="brief-sec">
          <h4>Steer it</h4>
          <input class="in" value="${e(m.ideaTitle)}" placeholder="A topic or idea, e.g. “our new weekend menu” (empty: Flash decides)" data-input="socCreateInput" data-arg="ideaTitle">
          ${savedIdeas.length ? `<select class="in" data-change="socCreatePickIdea"><option value="0">Or start from a saved idea…</option>${savedIdeas.map((i: any) => `<option value="${i.id}" ${m.ideaId === i.id ? 'selected' : ''}>${e(i.title)}</option>`).join('')}</select>` : ''}
          <div class="sd-f two">
            <label>What it’s for<select class="in" data-change="socCreateInput" data-arg="purpose"><option value="" ${!m.purpose ? 'selected' : ''}>Let Flash decide</option>${purposes.map((p) => `<option value="${p}" ${m.purpose === p ? 'selected' : ''}>${e(pname(p))}</option>`).join('')}</select></label>
            <label>Ends with<select class="in" data-change="socCreateInput" data-arg="ending" ${!m.purpose || m.purpose === 'connect' || m.purpose === 'sell' ? 'disabled' : ''}>
              <option value="" ${!m.ending ? 'selected' : ''}>Nothing extra</option>
              ${['sell', 'connect', 'show'].filter((x) => x !== m.purpose).map((x) => `<option value="${x}" ${m.ending === x ? 'selected' : ''}>${e(pname(x))}</option>`).join('')}</select></label>
          </div>
          <input class="in" value="${e(m.note)}" placeholder="A note for Flash (optional), e.g. “in Hinglish”, “mention the free trial”" data-input="socCreateInput" data-arg="note">
        </div>

        ${showMusic ? `<div class="brief-sec">
          <h4>Music</h4>
          <div class="row wrap"><input class="in grow" id="soc-cr-mus-q" value="${e(m.audioQuery)}" placeholder="Search mood (upbeat, chill, warm…)" data-input="socCreateInput" data-arg="audioQuery">
            <button type="button" class="btn sm" data-act="socCreateAudioSearch" ${m.audioLoading ? 'disabled' : ''}>${m.audioLoading ? '<i class="rn-spin"></i>' : ic('search', 13)} Find tracks</button>
            ${m.audio ? `<button type="button" class="btn sm ghost" data-act="socCreateAudioPick" data-arg="-1">Reset to Auto</button>` : ''}</div>
          <div class="row wrap">${AUDIO_MOOD_CHIPS.map((md) => `<button type="button" class="btn sm ${m.audioQuery.trim().toLowerCase() === md ? 'primary' : 'ghost'}" data-act="socCreateAudioMood" data-arg="${md}" ${m.audioLoading ? 'disabled' : ''}>${md}</button>`).join('')}</div>
          ${m.audio ? `<p class="sm-t">Selected: <b>♪ ${e(m.audio.title)}</b>${m.audio.display_artist ? ` · ${e(m.audio.display_artist)}` : ''}</p>` : '<p class="muted sm-t">Auto: Flash picks a mood-matched Instagram track when making a Reel.</p>'}
          ${m.audioLoading ? '<p class="muted sm-t"><i class="rn-spin"></i> Searching Instagram’s library…</p>' : ''}
          ${m.audioError ? `<p class="err-t">${ic('alert', 13)} ${e(m.audioError)}</p>` : ''}
          ${m.audioTracks.length ? `<div class="mus-pick-list">${m.audioTracks.slice(0, 5).map((tr: any, idx: number) => {
            const sel = m.audio?.audio_id === tr.audio_id;
            const playing = m.playingUrl === tr.download_url;
            return `<div class="mus-pick-row${sel ? ' on' : ''}">
              <button type="button" class="icon-btn" data-act="socCreateAudioPlay" data-arg="${idx}">${ic(playing ? 'pause' : 'play', 12)}</button>
              <div class="grow"><b>${e(tr.title)}</b><span class="muted sm-t">${e(tr.display_artist || 'Instrumental')} · ${fmtDur(tr.duration_in_ms || 0)}</span></div>
              ${sel ? '<span class="chip c-green">Selected</span>' : `<button type="button" class="btn sm ghost" data-act="socCreateAudioPick" data-arg="${idx}">Use</button>`}
            </div>`;
          }).join('')}</div>` : (m.audioSearched && !m.audioLoading && !m.audioError ? '<p class="muted sm-t">No tracks found. Try another mood word.</p>' : '')}
        </div>` : ''}

        <div class="brief-sec">
          <h4>When to publish</h4>
          <div class="seg" role="tablist">
            <button class="${m.when === 'now' ? 'on' : ''}" data-act="socCreateWhen" data-arg="now">Today (post after approval)</button>
            <button class="${m.when === 'custom' ? 'on' : ''}" data-act="socCreateWhen" data-arg="custom">Pick day & time</button>
            <button class="${m.when === 'plan' ? 'on' : ''}" data-act="socCreateWhen" data-arg="plan">Next open planned day</button>
          </div>
          ${m.when === 'custom' ? `<div class="sd-f two">
            <label>Day<input class="in" type="date" min="${e(d.today)}" value="${e(m.day)}" data-change="socCreateInput" data-arg="day"></label>
            <label>Time<input class="in" type="time" value="${e(m.at)}" data-change="socCreateInput" data-arg="at"></label>
          </div>` : ''}
        </div>

        <div class="row wrap"><button type="button" class="btn ghost" data-act="socCreateBack">← Back</button><span class="grow"></span>
          <button type="button" class="btn ghost" data-act="socCloseModal">Cancel</button>
          <button type="button" class="btn primary" data-act="socCreateSubmit" data-arg="make" ${m.busy ? 'disabled' : ''}>${m.busy ? '<i class="rn-spin"></i> Making…' : `${ic('sparkle')} Make post`}</button>
        </div>
      </div>
    </div></div>`;
}

// ---------------------------------------------------------------- the page
function view(c: ViewCtx) {
  C = c;
  syncBiz(c.S.business?.id);
  if (!c.data) return '<section class="card"><p class="muted">Loading…</p></section>';
  const page = c.tab === 'calendar' ? calendar() : c.tab === 'plan' ? plan() : c.tab === 'ideas' || c.tab === 'research' ? ideas()
    : c.tab === 'styles' ? styles() : c.tab === 'results' ? results() : c.tab === 'setup' ? setup() : overview();
  // Room at the end so the floating "Ask Flash" button never covers the last row.
  return `${page}${createModalHtml()}<div class="soc-end" aria-hidden="true"></div>`;
}

/** Posts a week changed: endings follow the preset they were on (or are capped), and your own mix is trimmed to fit. */
function setPerWeek(p: any, v: number, preset: string) {
  p.perWeek = v;
  const x = END_PRESETS.find((y) => y.id === preset);
  p.endings = x ? x.f(v) : { sell: Math.min(p.endings.sell, v), show: Math.min(p.endings.show, v) };
  if (p.counts) { const { c } = counts({ ...p, by: 'me' }); p.counts = c; }
}
function slotOf(id: string) { return C.data?.slots?.find((s: any) => s.id === Number(id)); }
function renderNow() {
  const modalBody = typeof document !== 'undefined' ? document.querySelector<HTMLElement>('.soc-modal-b') : null;
  const ideaList = typeof document !== 'undefined' ? document.querySelector<HTMLElement>('.cr-ideas') : null;
  const drawerBody = typeof document !== 'undefined' ? document.querySelector<HTMLElement>('.sdr .rd-b') : null;
  const content = typeof document !== 'undefined' ? document.querySelector<HTMLElement>('.content') : null;
  const mTop = modalBody?.scrollTop ?? 0;
  const iTop = ideaList?.scrollTop ?? 0;
  const dTop = drawerBody?.scrollTop ?? 0;
  const cTop = content?.scrollTop ?? 0;
  const wTop = typeof window !== 'undefined' ? window.scrollY : 0;
  const hadModal = !!modalBody;
  C.h.render();
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => {
      if (hadModal) {
        const mb = document.querySelector<HTMLElement>('.soc-modal-b');
        const il = document.querySelector<HTMLElement>('.cr-ideas');
        if (mb) mb.scrollTop = mTop;
        if (il) il.scrollTop = iTop;
      }
      const db = document.querySelector<HTMLElement>('.sdr .rd-b');
      if (db && drawerBody) db.scrollTop = dTop;
      const ct = document.querySelector<HTMLElement>('.content');
      if (ct && content) ct.scrollTop = cTop;
      if (typeof window !== 'undefined') window.scrollTo(0, wTop);
    });
  }
}
function runMusicModalSearch(query: string) {
  const m = ui.musicModal; if (!m) return;
  const id = m.itemId;
  const req = (m.req = (m.req ?? 0) + 1);
  stopPreviewAudio();
  m.playingUrl = ''; m.query = query; m.loading = true; m.error = ''; renderNow();
  void C.h.call(T, 'searchMusic', { query }).then((res) => {
    if (ui.musicModal?.itemId !== id || ui.musicModal?.req !== req) return;
    ui.musicModal.loading = false; ui.musicModal.tracks = res?.tracks ?? [];
    if (res?.connected === false) ui.musicModal.error = 'Connect Instagram posting with Unified login to browse Instagram’s library.';
    renderNow();
  }).catch((er: any) => {
    if (ui.musicModal?.itemId === id && ui.musicModal?.req === req) {
      ui.musicModal.loading = false; ui.musicModal.error = er?.message || 'Couldn’t search music.'; renderNow();
    }
  });
}
function runCreateAudioSearch(query?: string) {
  const m = ui.createModal; if (!m) return;
  const domVal = typeof document !== 'undefined' ? (document.getElementById('soc-cr-mus-q') as HTMLInputElement | null)?.value : undefined;
  const q = query !== undefined ? query : (domVal ?? m.audioQuery);
  const req = (m.audioReq = (m.audioReq ?? 0) + 1);
  stopPreviewAudio();
  m.playingUrl = ''; m.audioQuery = q; m.audioLoading = true; m.audioError = ''; renderNow();
  void C.h.call(T, 'searchMusic', { query: q }).then((res) => {
    if (!ui.createModal || ui.createModal.audioReq !== req) return;
    ui.createModal.audioLoading = false;
    ui.createModal.audioSearched = true;
    ui.createModal.audioTracks = res?.tracks ?? [];
    if (res?.connected === false) ui.createModal.audioError = 'Connect Instagram posting with Unified login to browse Instagram’s library.';
    renderNow();
  }).catch((er: any) => {
    if (ui.createModal && ui.createModal.audioReq === req) {
      ui.createModal.audioLoading = false;
      ui.createModal.audioSearched = true;
      ui.createModal.audioError = er?.message || 'Couldn’t search music.';
      renderNow();
    }
  });
}

register(T, {
  view,
  review,
  previews: { post: postPreview },
  // Posts being made right now (each write_post run ends in a post to approve): tiles with a loader in Ready for you.
  making: (c) => (c.S.activity ?? []).filter((r: any) => r.tool === T && r.step === 'write_post' && LIVE.includes(r.status))
    .sort((a: any, b: any) => a.id - b.id).map((r: any) => ({ run: r.id, title: String(r.why || 'A post') })),
  actions: {
    socStart: (a) => { void (a === 'make' ? start('make', {}, (r) => { if (r.status === 'done') C.h.toast(`${e(r.summary)}${r.output?.item ? ` <a href="#/ready/${e(r.output.item)}">Review it</a>` : ''}`, 'edit'); else if (r.status === 'failed') C.h.toast(`Didn’t work: ${e(r.error)}`, 'alert'); }) : start(a, a === 'ideas' ? { now: true } : a === 'logo' ? { again: true } : {})); },
    socMake: (a) => { void start('make', { slot: Number(a) }, (r) => { if (r.status === 'done') C.h.toast(`${e(r.summary)}${r.output?.item ? ` <a href="#/ready/${e(r.output.item)}">Review it</a>` : ''}`, 'edit'); else C.h.toast(`Didn’t work: ${e(r.error)}`, 'alert'); }); },
    socMakeIdea: (a) => { void start('make', { idea: Number(a) }, (r) => { if (r.status === 'done') C.h.toast(`${e(r.summary)}${r.output?.item ? ` <a href="#/ready/${e(r.output.item)}">Review it</a>` : ''}`, 'edit'); else C.h.toast(`Didn’t work: ${e(r.error)}`, 'alert'); }); },
    socView: (a) => { ui.view = a as any; renderNow(); },
    socLib: (a) => { const [k, v] = String(a).split(':'); (ui.lib as any)[k] = v; if (k === 'kind') ui.lib.group = 'all'; renderNow(); },
    socLibPurpose: (a) => { ui.lib.purpose = String(a); renderNow(); },
    socLibGroup: (a) => { ui.lib.group = String(a); renderNow(); },
    socPhSel: (a) => { ui.phSel = a ? [] : null; renderNow(); },
    socPhPick: (a) => { if (!ui.phSel) return; ui.phSel = ui.phSel.includes(a) ? ui.phSel.filter((x) => x !== a) : [...ui.phSel, a]; renderNow(); },
    socPhDel: () => {
      const files = ui.phSel ?? [];
      if (!files.length) return;
      void (async () => {
        let n = 0;
        for (const f of files) { try { await C.h.call(T, 'deletePhoto', { file: f }); n++; } catch { /* keep going */ } }
        ui.phSel = null; await C.h.refresh(); C.h.toast(`${n} photo${n === 1 ? '' : 's'} removed.`, 'check'); C.h.render();
      })();
    },
    socNav: (a) => {
      const n = Number(a);
      if (ui.view === 'week') ui.week = n === 0 ? 0 : Math.max(-3, Math.min(5, ui.week + n));
      else ui.month = n === 0 ? 0 : Math.max(-1, Math.min(2, ui.month + n));
      renderNow();
    },
    socIdeaOpen: (a) => { const id = Number(a); ui.openIdea = ui.openIdea === id ? 0 : id; renderNow(); },
    socNoteKind: (a) => { ui.noteKind = String(a); ui.notesAll = false; renderNow(); },
    socNotesAll: () => { ui.notesAll = !ui.notesAll; renderNow(); },
    socRuleRemove: (a) => { void call('lessons', { remove: String(a) }, 'Rule removed.').then(() => { ui.lessonsEdit = null; }); },
    socLoop: (a) => { ui.loop = String(a); renderNow(); },
    socOpen: (a) => { const id = Number(a); ui.open = ui.open === id ? 0 : id; ui.sdSlide = 0; renderNow(); },
    socOpenNav: (a) => { const id = Number(a); if (id) { ui.open = id; ui.sdSlide = 0; renderNow(); } },
    socDayPick: (a) => {
      const [day, d] = String(a).split(':');
      const list = (C.data?.slots ?? []).filter((s: any) => s.day === day);
      if (!list.length) return;
      const firstOpen = list.findIndex((s: any) => s.state !== 'skipped');
      const cur = ui.dayPick[day] ?? (firstOpen >= 0 ? firstOpen : 0);
      ui.dayPick[day] = cur + Number(d);
      renderNow();
    },
    socSdSlide: (a) => {
      const s = C.data?.slots?.find((x: any) => x.id === ui.open);
      const n = s?.item?.images?.length ?? 0;
      if (n > 1) { ui.sdSlide = (ui.sdSlide + Number(a) + n) % n; renderNow(); }
    },
    socGoSlot: (a) => {
      const s = slotOf(a);
      if (s) { ui.view = 'week'; ui.week = Math.round((new Date(`${monday(s.day)}T12:00:00`).getTime() - new Date(`${monday(C.data.today)}T12:00:00`).getTime()) / (7 * 864e5)); ui.open = s.id; ui.sdSlide = 0; }
      location.hash = '#/tool/social/calendar';
    },
    socSlotDay: (a, el) => { if ((el as HTMLInputElement).value) void call('slot', { id: Number(a), day: (el as HTMLInputElement).value }, 'Moved to the new day.'); },
    socSlotPurpose: (a, el) => { void call('slot', { id: Number(a), purpose: (el as HTMLSelectElement).value }, 'Changed. The day gets a new idea for it.'); },
    socSlotEnding: (a, el) => { void call('slot', { id: Number(a), ending: (el as HTMLSelectElement).value }, 'Changed.'); },
    socSlotStyle: (a, el) => { void call('slot', { id: Number(a), style: (el as HTMLSelectElement).value }, 'Style preference saved.'); },
    socSlotNote: (a, el) => { void call('slot', { id: Number(a), note: (el as HTMLInputElement).value }, 'Direction saved.'); },
    socSlotAt: (a, el) => { if ((el as HTMLInputElement).value) void call('slot', { id: Number(a), at: (el as HTMLInputElement).value }, 'Time changed.'); },
    socIdeaStyle: (a, el) => { void call('ideaStyle', { id: Number(a), style: (el as HTMLSelectElement).value }, 'Style preference saved.'); },
    socPlanReels: (_a, el) => { const v = (el as HTMLSelectElement).value; draft().reelsTarget = v === '' ? null : Number(v); renderNow(); },
    socSkip: (a) => { const [id, on] = a.split(':'); void call('slot', { id: Number(id), skip: on === '1' }, on === '1' ? 'Skipped. No post that day.' : 'Back on the calendar.'); },
    socDropNote: (a) => { void call('note', { id: Number(a), status: 'dropped' }, 'Dropped. Ideas won’t use it.'); },
    socStyle: (a, el) => { void call('style', { id: a, on: (el as HTMLInputElement).checked }, (el as HTMLInputElement).checked ? 'Flash can use it again.' : 'Flash won’t use it.'); },

    // Plan
    socPlan: (a) => {
      const p = draft() as any;
      const [k, v] = a.split(':');
      if (k === 'by') { p.by = v; if (v === 'me' && !p.counts) p.counts = counts({ ...p, by: 'flash' }).c; }
      if (k === 'goal') p.goal = v;
      if (k === 'nudges') { void call('plan', { nudges: {}, nudgeWhy: '' }, 'Back to your goal’s own mix.').then(() => { ui.draft = null; renderNow(); }); return; }
      renderNow();
    },
    socPlanN: (a, el) => {
      const v = Number((el as HTMLInputElement).value);
      const o = document.getElementById(`${a === 'perWeek' ? 'pw' : a}-o`);
      if (o) o.textContent = a === 'perWeek' || a.startsWith('endings') ? String(v) : `${v} of ${draft().perWeek}`;
    },
    socPlanNSet: (a, el) => {
      const p = draft() as any;
      const v = Number((el as HTMLInputElement).value);
      const keys = Object.keys(C.data.purposes);
      if (a === 'perWeek') {
        setPerWeek(p, v, presetOf(p));
      } else if (a.startsWith('endings.')) {
        p.endings[a.split('.')[1]] = v;
      } else {
        p.counts = { ...(p.counts ?? {}), [a]: v };
        let over = keys.reduce((s, k) => s + (p.counts[k] ?? 0), 0) - p.perWeek;
        while (over > 0) { const k = keys.filter((x) => x !== a).reduce((x, y) => ((p.counts[y] ?? 0) > (p.counts[x] ?? 0) ? y : x)); if (!p.counts[k]) break; p.counts[k]--; over--; }
      }
      renderNow();
    },
    socSellOn: (a, el) => { const p = draft(); const on = (el as HTMLInputElement).checked; p.sellOn = (on ? [...new Set([...p.sellOn, a])] : p.sellOn.filter((x: string) => x !== a)) as any; renderNow(); },
    socPlanTime: (a, el) => { const v = (el as HTMLInputElement).value; if (/^\d\d:\d\d$/.test(v)) { draft().times[Number(a)] = v; renderNow(); } },
    socBrand: (a, el) => { brandDraft()[a] = (el as HTMLInputElement).value; renderNow(); },
    socBrandFont: (a) => { brandDraft().font = a; renderNow(); },
    socPalette: (a) => { const x = PALETTES[Number(a)]; if (x) Object.assign(brandDraft(), { bg: x.bg, ink: x.ink, accent: x.accent }); renderNow(); },
    socBrandReset: () => { ui.brand = null; renderNow(); },
    socBrandSave: () => {
      if (ui.savingPlan) return;
      ui.savingPlan = true; renderNow();
      void call('plan', { brand: brandDraft() }).then((r) => {
        ui.savingPlan = false;
        if (r) { ui.brand = null; C.h.toast('Saved. Redrawing style previews in your brand…', 'check'); void start('previews'); }
        renderNow();
      });
    },
    socDay: (a) => {
      const p = draft();
      const i = Number(a);
      const on = p.days.includes(i);
      if (on && p.days.length === 1) { C.h.toast('Keep at least one day.', 'alert'); return; }
      const was = presetOf(p);
      p.days = on ? p.days.filter((x) => x !== i) : [...p.days, i].sort();
      if (p.perWeek > p.days.length * 2) setPerWeek(p, p.days.length * 2, was);
      renderNow();
    },
    socEnds: (a) => { const p = draft(); const x = END_PRESETS.find((y) => y.id === a); if (x) p.endings = x.f(p.perWeek); renderNow(); },
    socPlanReset: () => { ui.draft = null; renderNow(); },
    socPlanSave: () => {
      if (ui.savingPlan) return;
      const p = draft();
      const body = { goal: p.goal, perWeek: p.perWeek, by: p.by, counts: p.by === 'me' ? p.counts : C.data.plan.counts, endings: p.endings, sellOn: p.sellOn, times: p.times, days: p.days, reelsTarget: p.reelsTarget ?? null };
      ui.savingPlan = true; renderNow();
      void call('plan', body).then((r) => {
        ui.savingPlan = false;
        if (!r) { renderNow(); return; }
        ui.draft = null;
        C.h.toast(r.added ? `Saved. ${r.added} day${r.added === 1 ? '' : 's'} planned again; days with an idea or a post kept theirs.` : 'Saved.', 'check');
        renderNow();
      });
    },
    socUnapprove: (a) => {
      if (ui.unapproveBusy) return;
      ui.unapproveBusy = a; renderNow();
      void call('unapprove', { item: a }, 'Back in Ready for you. It won’t go out.')
        .finally(() => { ui.unapproveBusy = ''; renderNow(); });
    },
    socReschedule: (a) => {
      void call('reschedule', { item: a }).then((r) => {
        if (r?.slot) {
          C.h.toast(`Moved to ${e(dayLabel(r.slot.day))}, ${e(r.slot.at)}.`, 'clock');
          if (ui.open) ui.open = r.slot.id;
          renderNow();
        }
      });
    },
    socSchedule: (a) => {
      void call('schedule', { item: a }, 'Scheduled for its planned time.');
    },

    // Review & Editing
    socSlide: (a) => { C.S.slide = Number(a); renderNow(); },
    socEditCaption: (_a, el) => { ui.captionDraft = (el as HTMLTextAreaElement).value; const cc = el.previousElementSibling?.querySelector('.char-c'); if (cc) { cc.textContent = `${ui.captionDraft.length} / 2200`; cc.classList.toggle('warn', ui.captionDraft.length > 2100); } },
    socEditField: (_a, el) => {
      const inp = el as HTMLInputElement | HTMLTextAreaElement;
      const p = inp.dataset.cpath;
      if (p) ui.edits[p] = inp.value;
      const cc = document.getElementById(`cc-${inp.id}`);
      const sm = Number(inp.dataset.softMax || 0);
      if (cc && sm) { cc.textContent = `${inp.value.length} / ~${sm}`; cc.classList.toggle('warn', inp.value.length > sm); }
    },
    socEditFontRange: (_a, el) => {
      ui.textScale = clampScale(Number((el as HTMLInputElement).value) / 100);
      const val = document.getElementById('soc-font-val');
      if (val) val.textContent = `${Math.round(ui.textScale * 100)}%`;
      document.querySelectorAll<HTMLButtonElement>('.rv-fs-presets [data-act="socEditFontSet"]').forEach((btn) => {
        btn.classList.toggle('primary', Math.abs(ui.textScale - Number(btn.dataset.arg)) < 0.01);
      });
    },
    socEditFontStep: (a) => { ui.textScale = clampScale(ui.textScale + Number(a)); renderNow(); },
    socEditFontSet: (a) => { ui.textScale = clampScale(a); renderNow(); },
    socOpenPicker: (a) => { ui.stylePickItem = a; ui.stylePickSel = ''; renderNow(); },
    socPickSel: (a) => { ui.stylePickSel = a; renderNow(); },
    socCloseModal: () => { ui.stylePickItem = ''; ui.stylePickSel = ''; ui.styleModal = null; ui.musicModal = null; ui.clipModal = null; ui.createModal = null; stopPreviewAudio(); renderNow(); },
    socOpenCreate: () => {
      const p = C.data?.plan ?? {};
      stopPreviewAudio();
      if (!ui.refs) void C.h.call(T, 'refs', {}).then((r) => { ui.refs = r?.refs ?? {}; renderNow(); }).catch(() => { ui.refs = {}; });
      ui.createModal = {
        step: 'style', kind: 'all', picked: false, clip: '', clipOpen: false, clips: [], clipsLoading: false, clipQuery: '',
        ideaId: 0, ideaTitle: '',
        purpose: '', ending: '', style: '', note: '',
        when: 'now', day: C.data?.today ?? '', at: p.times?.[0] ?? '19:30',
        audio: null, audioQuery: 'upbeat', audioTracks: [], audioLoading: false, audioSearched: false, audioError: '', audioReq: 0, playingUrl: '', busy: false,
      };
      renderNow();
    },
    socCreateKind: (a) => { if (ui.createModal) { ui.createModal.kind = a as any; renderNow(); } },
    socCreatePickStyle: (a) => {
      const m = ui.createModal; if (!m) return;
      if (m.style !== a) { m.clip = ''; m.clipOpen = false; m.clips = []; }
      m.style = a; m.picked = true; m.step = 'details'; renderNow();
    },
    socCreateBack: () => { if (ui.createModal) { ui.createModal.step = 'style'; renderNow(); } },
    socCreateClip: (a) => { const m = ui.createModal; if (!m) return; m.clip = a; m.clipOpen = false; renderNow(); },
    socCreateClipOpen: () => {
      const m = ui.createModal; if (!m) return;
      const maker = ((C.data?.styles ?? []) as any[]).find((s) => s.id === m.style)?.maker ?? '';
      m.clipOpen = true;
      if (!m.clips.length) {
        m.clipsLoading = true;
        void C.h.call(T, 'clips', { maker }).then((res) => {
          if (!ui.createModal) return;
          ui.createModal.clipsLoading = false; ui.createModal.clips = res?.clips ?? []; renderNow();
        }).catch((er: any) => { if (ui.createModal) { ui.createModal.clipsLoading = false; C.h.toast(e(er.message), 'alert'); renderNow(); } });
      }
      renderNow();
    },
    socCreateClipQuery: (_a, el) => { if (ui.createModal) { ui.createModal.clipQuery = (el as HTMLInputElement).value; renderNow(); } },
    socCreatePickIdea: (_a, el) => {
      const m = ui.createModal; if (!m) return;
      const id = Number((el as HTMLSelectElement).value) || 0;
      const it = (C.S.ideas ?? []).find((x: any) => x.id === id);
      m.ideaId = id;
      if (it) { m.ideaTitle = ''; if (it.purpose) m.purpose = it.purpose; }
      renderNow();
    },
    socCreateInput: (a, el) => {
      const m = ui.createModal as any; if (!m) return;
      m[a] = (el as HTMLInputElement | HTMLSelectElement).value;
      if (a === 'ideaTitle' && m.ideaTitle.trim()) m.ideaId = 0;
      if (a === 'purpose' && (!m.purpose || m.ending === m.purpose || m.purpose === 'connect' || m.purpose === 'sell')) m.ending = '';
      if (a === 'purpose') renderNow();
    },
    socCreateWhen: (a) => { if (ui.createModal) { ui.createModal.when = a as any; renderNow(); } },
    socCreateAudioSearch: () => runCreateAudioSearch(),
    socCreateAudioMood: (a) => runCreateAudioSearch(a),
    socCreateAudioPlay: (a) => {
      const m = ui.createModal; const tr = m?.audioTracks[Number(a)];
      if (!m || !tr?.download_url) return;
      const on = togglePreviewAudio(tr.download_url, () => { if (ui.createModal) { ui.createModal.playingUrl = ''; renderNow(); } });
      m.playingUrl = on ? tr.download_url : ''; renderNow();
    },
    socCreateAudioPick: (a) => {
      const m = ui.createModal; if (!m) return;
      const idx = Number(a);
      m.audio = idx < 0 ? null : (m.audioTracks[idx] ?? null);
      renderNow();
    },
    socCreateSubmit: () => {
      const m = ui.createModal; if (!m || m.busy) return;
      const payload: Record<string, unknown> = {
        ...(m.ideaId ? { ideaId: m.ideaId } : { ideaTitle: m.ideaTitle.trim() }),
        purpose: m.purpose, ending: m.ending, style: m.style, note: m.note, ...(m.clip ? { clip: m.clip } : {}),
        when: m.when, day: m.day, at: m.at,
        ...(m.audio ? { audio: m.audio } : {}),
      };
      m.busy = true; stopPreviewAudio(); renderNow();
      void C.h.call(T, 'create', payload).then(async (res) => {
        ui.createModal = null;
        await C.h.refresh(); renderNow();
        C.h.watchRun(res.run, async (r) => {
          await C.h.refresh();
          if (r.status === 'done') C.h.toast(`${e(r.summary)}${r.output?.item ? ` <a href="#/ready/${e(r.output.item)}">Review it</a>` : ''}`, 'edit');
          else if (r.status === 'failed') C.h.toast(`Didn’t work: ${e(r.error)}`, 'alert');
          renderNow();
        });
      }).catch((er: any) => { if (ui.createModal) ui.createModal.busy = false; C.h.toast(e(er.message), 'alert'); renderNow(); });
    },
    socPreviewAudioToggle: (_a, el) => {
      const wrap = el.closest('.post-ig, .sd-pv-wrap');
      const v = wrap?.querySelector<HTMLVideoElement>('video');
      const a = wrap?.querySelector<HTMLAudioElement>('audio[data-reel-audio]');
      if (!v) return;
      if (v.paused) { void v.play().catch(() => {}); if (a) void a.play().catch(() => {}); }
      else { v.pause(); a?.pause(); }
    },
    socOpenMusic: (a) => {
      const r = posts('ready').find((x: any) => x.id === a);
      const q = String(r?.audio?.mood || 'upbeat');
      ui.musicModal = { itemId: a, query: q, tracks: [], loading: true, error: '', playingUrl: '' };
      runMusicModalSearch(q);
    },
    socMusicQuery: (_a, el) => { if (ui.musicModal) ui.musicModal.query = (el as HTMLInputElement).value; },
    socMusicMood: (a) => runMusicModalSearch(a),
    socMusicSearch: () => {
      if (!ui.musicModal) return;
      const domVal = typeof document !== 'undefined' ? (document.getElementById('soc-mus-q') as HTMLInputElement | null)?.value : undefined;
      runMusicModalSearch(domVal ?? ui.musicModal.query);
    },
    socMusicPlay: (a) => {
      const m = ui.musicModal; const tr = m?.tracks[Number(a)];
      if (!m || !tr?.download_url) return;
      const on = togglePreviewAudio(tr.download_url, () => { if (ui.musicModal) { ui.musicModal.playingUrl = ''; renderNow(); } });
      m.playingUrl = on ? tr.download_url : '';
      renderNow();
    },
    socSetAudio: (a) => {
      const m = ui.musicModal; if (!m || m.saving) return;
      const idx = Number(a);
      const audio = idx < 0 ? null : m.tracks[idx];
      stopPreviewAudio();
      m.saving = true; m.error = ''; renderNow();
      void call('setAudio', { item: m.itemId, audio }, audio ? `Music mixed: “${audio.title}”.` : 'Removed Instagram music.')
        .then(() => { ui.musicModal = null; renderNow(); })
        .catch((er: any) => { if (ui.musicModal) { ui.musicModal.saving = false; ui.musicModal.error = er?.message || 'Could not update music.'; renderNow(); } });
    },
    socOpenClips: (a) => {
      const [itemId, maker] = String(a).split('|');
      ui.clipModal = { itemId, maker, query: '', clips: [], loading: true, error: '', busyClip: '' };
      renderNow();
      void C.h.call(T, 'clips', { maker }).then((res) => {
        if (ui.clipModal?.itemId !== itemId) return;
        ui.clipModal.loading = false; ui.clipModal.clips = res?.clips ?? []; renderNow();
      }).catch((er: any) => { if (ui.clipModal?.itemId === itemId) { ui.clipModal.loading = false; ui.clipModal.error = er.message; renderNow(); } });
    },
    socAltClip: (a) => {
      const [itemId, file] = String(a).split('|');
      if (ui.clipModal?.busyClip) return;
      ui.clipModal = { itemId, maker: '', query: '', clips: [], loading: false, error: '', busyClip: file, inline: true } as any;
      renderNow();
      void call('swapClip', { item: itemId, clip: file }, 'Reel updated with the new clip.').then(() => { ui.clipModal = null; renderNow(); });
    },
    socClipQuery: (_a, el) => { if (ui.clipModal) { ui.clipModal.query = (el as HTMLInputElement).value; renderNow(); } },
    socSwapClip: (a) => {
      const m = ui.clipModal; if (!m || m.busyClip) return;
      m.busyClip = a; renderNow();
      void call('swapClip', { item: m.itemId, clip: a }, 'Reel updated with the new clip.').then((r) => {
        if (r) ui.clipModal = null;
        else if (ui.clipModal) ui.clipModal.busyClip = '';
        renderNow();
      });
    },
    socRedoConfirm: (a) => {
      const [id, styleId] = a.split('|');
      const name = C.data.styles.find((s: any) => s.id === styleId)?.name ?? styleId;
      ui.redoBusy = id; ui.stylePickItem = ''; ui.stylePickSel = ''; renderNow();
      void C.h.call(T, 'redo', { item: id, style: styleId }).then(async (r) => {
        ui.redoBusy = '';
        C.h.toast(`Making it again as ${e(name)}. The new one replaces this one.`, 'layers');
        await C.h.refresh(); C.h.render();
        C.h.watchRun(r.run, async () => { await C.h.refresh(); C.h.render(); });
      }).catch((er: any) => { ui.redoBusy = ''; C.h.toast(e(er.message), 'alert'); renderNow(); });
    },
    socRedoEnding: (a, el) => {
      const v = (el as HTMLSelectElement).value; if (v === '-') return;
      ui.redoBusy = a; renderNow();
      void C.h.call(T, 'redo', { item: a, ending: v }).then(async (r) => {
        ui.redoBusy = '';
        C.h.toast(`Making it again ${v ? `ending with ${e(pname(v))}` : 'with no ending'}.`, 'target');
        await C.h.refresh(); C.h.render();
        C.h.watchRun(r.run, async () => { await C.h.refresh(); C.h.render(); });
      }).catch((er: any) => { ui.redoBusy = ''; C.h.toast(e(er.message), 'alert'); renderNow(); });
    },

    // Styles multi-slide modal
    socStyleModal: (a) => {
      const s = C.data.styles.find((x: any) => x.id === a);
      if (!s) return;
      ui.styleModal = { id: a, images: s.preview ? [s.preview] : [], loading: s.id !== 'designed' && s.id !== 'free', error: '' };
      renderNow();
      if (s.id === 'designed' || s.id === 'free') return;
      void C.h.call(T, 'stylePreview', { id: a }).then((res) => {
        if (ui.styleModal?.id !== a) return;
        ui.styleModal.loading = false;
        if (Array.isArray(res?.images) && res.images.length) ui.styleModal.images = res.images;
        renderNow();
      }).catch((er: any) => {
        if (ui.styleModal?.id !== a) return;
        ui.styleModal.loading = false; ui.styleModal.error = er.message; renderNow();
      });
    },

    // Ideas, Lessons & Docs
    socDoc: (a) => { ui.docId = Number(a); renderNow(); },
    socLessonsInput: (_a, el) => { ui.lessonsEdit = (el as HTMLTextAreaElement).value; },
    socLessonsSave: () => {
      if (ui.savingLessons) return;
      const body = (ui.lessonsEdit !== null ? ui.lessonsEdit : (C.data?.lessons ?? '')).trim();
      if (!body) { C.h.toast('Lessons can’t be empty.', 'alert'); return; }
      ui.savingLessons = true; renderNow();
      void call('lessons', { body }).then((r) => { ui.savingLessons = false; if (r) { ui.lessonsEdit = null; C.h.toast('Lessons saved.', 'check'); } renderNow(); });
    },

    // Results manual metric entry
    socMetricOpen: (a) => { ui.metricOpen = ui.metricOpen === a ? '' : a; renderNow(); },

    // Setup product photos
    socUploadPhoto: (_a, el) => {
      const inp = el as HTMLInputElement;
      const file = inp.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        void call('uploadPhoto', { title: file.name.replace(/\.\w+$/, ''), dataUrl: String(reader.result ?? '') }, 'Photo added to your library.');
        inp.value = '';
      };
      reader.readAsDataURL(file);
    },
    socUploadLogo: (_a, el) => {
      const inp = el as HTMLInputElement;
      const file = inp.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => { void call('uploadLogo', { dataUrl: String(reader.result ?? '') }, 'Logo saved. Previews are redrawing with it.'); inp.value = ''; };
      reader.readAsDataURL(file);
    },
    socDelLogo: () => { void call('deleteLogo', {}, 'Logo removed. Posts show your name instead.'); },
    socDelPhoto: (a) => { void call('deletePhoto', { file: a }, 'Photo removed.'); },
    socUploadMusic: (_a, el) => {
      const inp = el as HTMLInputElement;
      const file = inp.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        void call('uploadMusic', { name: file.name, dataUrl: String(reader.result ?? '') }, 'Audio track added for Reels.');
        inp.value = '';
      };
      reader.readAsDataURL(file);
    },
    socDelMusic: (a) => { void call('deleteMusic', { file: a }, 'Audio track removed.'); },
  },
  forms: {
    socIdea: (f) => {
      const v = (n: string) => ((f.elements.namedItem(n) as HTMLInputElement | null)?.value ?? '').trim();
      const title = v('title'); if (!title) return;
      const slot = Number(v('slot')) || undefined;
      void call('idea', { title, purpose: v('purpose') || undefined, style: v('style') || undefined, slot }, slot ? 'Your idea is on that day. Flash makes the post from it.' : 'Added. It goes to the next day it fits.');
      f.reset();
    },
    socAdd: (f) => {
      const v = (n: string) => ((f.elements.namedItem(n) as HTMLInputElement | null)?.value ?? '').trim();
      if (!v('day')) { C.h.toast('Pick a day.', 'alert'); return; }
      void call('addSlot', { day: v('day'), purpose: v('purpose'), style: v('style') || undefined }, 'Added to the calendar.').then((r) => { if (r?.id) { ui.open = r.id; ui.sdSlide = 0; renderNow(); } });
    },
    socLessonAdd: (f) => {
      const inp = f.elements.namedItem('rule') as HTMLInputElement | null;
      const rule = (inp?.value ?? '').trim();
      if (!rule) return;
      void call('lessons', { add: rule }, 'Rule added. Flash reads this before writing.').then(() => { ui.lessonsEdit = null; });
      f.reset();
    },
    socMetric: (f) => {
      const v = (n: string) => ((f.elements.namedItem(n) as HTMLInputElement | null)?.value ?? '').trim();
      void call('metric', { item: v('item'), at: '7d', reach: v('reach'), views: v('views'), likes: v('likes'), saves: v('saves'), shares: v('shares'), comments: v('comments') }, 'Numbers saved.')
        .then(() => { ui.metricOpen = ''; renderNow(); });
    },
  },
});
