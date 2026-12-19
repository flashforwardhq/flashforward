// SEO & AEO pages, one view per tab (see TABS.seo in frontend/lib/data.ts), all drawn from state.mods.seo (module.ts → state):
//   Overview    how SEO & AEO works for the user, pending items in Ready for you, first steps, and what's in each tab.
//   Analytics   Simple: visits from Google, target searches on page 1 (7 days over 28), recommended by AI, site health.
//               Detailed: the KPIs, the Google chart (clicks / impressions / CTR / position, 30 or 90 days), what changed,
//               the targets table, the AI engine cards and heatmap, the Google AI report, site health.
//   Game plan   this week and up next, each task with its time (Flash's question first), its status and a Details drawer
//               (Start now, Open Ready for you).
//   Pages       every page from the sitemap, its source file and its audit issues.
//   Keywords    target searches (position, clicks, AI Overview; the reason on hover) and buyer questions per engine.
//   Backlinks   qualified directories, submission kit, pending choices and live backlinks.
//   Schedules   what runs when (audit, research, Search Console, AI answers, Game plan tasks).
//   History, Setup.
// Anything not measured yet says "Not yet ready" or shows an empty card, never a guess or sample data. The Ready for you chats: ./page-setup.ts (setup) and ./page-tasks.ts (Game plan tasks).
/* eslint-disable @typescript-eslint/no-explicit-any */
import { register, type Helpers, type ViewCtx } from '../../frontend/lib/modules/index.ts';
import { logo } from '../../frontend/lib/logos.ts';
import { setupFlows, setupCards, setupActions } from './page-setup.ts';
import { noDataNote, noDataYet } from './lib/gsc-account.ts';
import { passSays } from './lib/first-pass.ts';
import { flashNow, upWhen, type Up } from './lib/up-when.ts';
import { RANGES_NOTE } from './lib/ads-setup.ts';
import { taskFlows } from './page-tasks.ts';
import { backlinksTab, backlinkSettingsCard, backlinkPreviews, backlinkFlows, backlinkActions } from './page-backlinks.ts';
import { readable } from './lib/readable.ts';
import { hasText, previewTop, previewRows, previewActions } from './page-preview.ts';
import './page.css';

// The pages' own state. It lives only in the browser, like the prototype's.
const M = {
  view: (() => { try { return localStorage.getItem('ff-seo-view') || 'simple'; } catch { return 'simple'; } })(),
  metric: 'clicks', range: 30,
  planWho: 'all', planShown: 10, histWho: 'all', editNames: false,
  menu: '',
  drawer: null as null | { kind: 'plan' | 'rt'; i: number },
  pageFilter: 'issues', pageOpen: '', pagesAll: false, briefOpen: '',
  tryKw: '', trySrc: [] as string[], tryAi: false,
  kwIdeas: 40,
  ovPillar: 'audit',
};

// Helpers and the dashboard state from the last render. Actions only run after a render, so both are set.
let h: Helpers;
let S: any;
/** SEO & AEO's own data from the server (modules/seo/module.ts → state). */
let D: any = null;
const esc = (s: string) => h.esc(s);
const icon = (n: string, size?: number, cls?: string) => h.icon(n, size, cls);
const render = () => h.render();

const mark = (size = 24) => `<svg class="mark" width="${size}" height="${size}" viewBox="0 0 1024 1024" aria-hidden="true"><rect width="1024" height="1024" rx="224" fill="#17171F"/><g fill="none" stroke="#FF8B6B" stroke-width="80" stroke-linecap="round" stroke-linejoin="round"><path d="M296 300 L508 512 L296 724"/><path d="M520 300 L732 512 L520 724"/></g></svg>`;
const svcLogo = (id: string, size = 30) => id === 'google'
  ? `<span class="logo-t" style="width:${size}px;height:${size}px"><img src="/logos/google.svg" alt="" width="${size}" height="${size}" loading="lazy"></span>`
  : logo(id, size);
const money = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;

// ---------------------------------------------------------------- shared bits
/** Paid data services Flash can use with the owner's own key: the guide for connecting one. */
const PAID = [
  { id: 'dataforseo', name: 'DataForSEO', what: 'Google rankings and AI answer checks' },
  { id: 'ahrefs', name: 'Ahrefs', what: 'Backlinks and deeper keyword research' },
  { id: 'semrush', name: 'Semrush', what: 'Keyword gaps and competitor traffic' },
];
const fmt = (n: number) => n.toLocaleString('en-IN');
const pct = (a: number, b: number) => Math.round(((a - b) / b) * 100);
const delta = (n: number, unit = '') => n > 0 ? `<span class="dl up">▲ ${n}${unit}</span>` : n < 0 ? `<span class="dl down">▼ ${-n}${unit}</span>` : `<span class="dl">no change</span>`;

// Small inline trend line. invert = lower is better (positions), and 0 means "not ranking" there.
function spark(vals: number[], { w = 120, h: hh = 32, invert = false, color = 'var(--blue)', dot = true } = {}) {
  const live = vals.filter((x) => !invert || x > 0);
  if (live.length < 2) return '';
  const lo = Math.min(...live), hi = Math.max(...live), span = hi - lo || 1;
  const pts = vals.map((x, i) => (invert && !x ? null : [(i / (vals.length - 1)) * (w - 6) + 3, 3 + (invert ? (x - lo) / span : 1 - (x - lo) / span) * (hh - 6)])).filter(Boolean) as number[][];
  const last = pts[pts.length - 1];
  return `<svg class="an-spark" width="${w}" height="${hh}" viewBox="0 0 ${w} ${hh}" aria-hidden="true"><path d="${pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('')}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>${dot ? `<circle cx="${last[0]}" cy="${last[1]}" r="3.5" fill="${color}" stroke="var(--surface)" stroke-width="2"/>` : ''}</svg>`;
}
const runShade = (n: number) => n ? `color-mix(in srgb, var(--blue) ${Math.round(12 + (n / 7) * 88)}%, var(--surface-3))` : 'var(--surface-3)';

const WHO: Record<string, string> = { flash: 'Flash', you: 'You', both: 'Flash, then you' };
const whoAv = (w: string) => w === 'you' ? `<span class="who-av you">${esc((S?.business?.name || 'You')[0].toUpperCase())}</span>` : `<span class="who-av">${mark(14)}</span>`;
const filterChips = (act: string, cur: string, counts: Record<string, number>) => `<div class="mk-cats">${[['all', 'All'], ['flash', 'Flash'], ['you', 'You']].map(([k, l]) =>
  `<button class="mk-cat ${cur === k ? 'on' : ''}" data-act="${act}" data-arg="${k}">${l} <span class="muted">${counts[k]}</span></button>`).join('')}</div>`;
const KIND: Record<string, string> = { fix: 'A fix to your site', page: 'A new page on your site', content: 'Words on your pages', setup: 'A setting', decide: 'A choice for you', links: 'Links between your pages' };

// ---------------------------------------------------------------- the audit (real once it has run)
/** Site health as the cards draw it: the checks from the last audit. */
function healthRows(): { t: string; d: string; s: 'ok' | 'warn' | 'bad' }[] {
  const H = D?.health;
  if (!H) return [];
  return H.checks.map((c: any) => ({ t: c.label, s: c.status === 'pass' ? 'ok' : c.status === 'warn' ? 'warn' : 'bad',
    d: c.site ? c.detail : c.status === 'pass' ? `${c.detail} pass` : `${c.detail}. ${c.examples[0] ? `${c.examples[0].page}: ${c.examples[0].detail}` : ''}` }));
}
const healthTrend = (): number[] => D?.health?.trend?.length > 1 ? D.health.trend.map((t: any) => t.pass) : [];
const auditWhen = () => D?.health?.at ? when(D.health.at) : '';
/** "Run the audit" or the live run, for the top of Analytics, Pages and Game plan. */
function auditBar(where: string): string {
  if (D?.running) return h.runCard({ run: D.running, kind: 'seo.audit', title: 'Auditing your site' });
  if (!D?.site?.url) return where === 'plan' ? `<section class="card an-live sample">${icon('eye', 14)}<div><b>No plan yet.</b> Connect your website in <a href="#/ready">Ready for you</a>. Flash audits it and writes your real Game plan here.</div></section>` : '';
  if (!D.health) return `<section class="card an-live sample">${icon('eye', 14)}<div class="grow"><b>${where === 'plan' ? 'No plan yet.' : 'Not audited yet.'}</b> Flash reads every page the way Google and the AI engines do, checks ${where === 'pages' ? 'each one' : 'them'}, and writes a dated Game plan. About 5 minutes.</div><button class="btn sm primary" data-act="seoAudit">Run the audit</button></section>`;
  // Audited: no strip. The date sits in the first section's heading (auditNote); "Run now" is on Schedules and the
  // report is linked from History. Decided 2026-11-29.
  return '';
}
/** Setup → Settings → Who stands behind the site: the trust answers Flash asked for (E-E-A-T). Each one is used in every draft;
 *  Change sends the question back to Ready for you with Flash's recommendation. */
function trustCard() {
  const T = D?.trust;
  if (!T) return '';
  const qs: any[] = T.questions ?? [];
  const lvl: Record<string, string> = { ymyl: 'the highest bar (health, money, safety or rights)', higher: 'higher than usual (people decide from your pages)', standard: 'standard' };
  const by: Record<string, string> = { person: 'a real person', company: 'the company', none: 'no bylines' };
  return `<section class="card"><div class="sec-h"><h3>Who stands behind the site</h3></div>
    <p class="muted sm-t">What only you can give: who signs the articles, the author, the company’s details, real reviews and numbers. Flash asks in Ready for you with its suggestion, and never makes these up.${T.site?.level ? ` Google’s bar for your topic: ${esc(lvl[T.site.level] ?? T.site.level)}.` : ''}${T.byline ? ` Articles are signed by ${esc(by[T.byline])}.` : ''}</p>
    ${T.site?.summary ? `<p class="sm-t">${esc(T.site.summary)}</p>` : ''}
    ${T.site?.reputation ? `<p class="muted sm-t"><b>What others say:</b> ${esc(T.site.reputation)}</p>` : ''}
    ${qs.length ? qs.map((r) => `<div class="li-row pub-set"><div class="grow"><b>${esc(r.question)}</b>
        <span>${r.answer ? esc(String(r.answer).slice(0, 220)) : '<a href="#/ready">Waiting for your answer in Ready for you</a>'}</span></div>
        ${r.answer ? `<button class="btn sm" data-act="seoReaskTrust" data-arg="${esc(r.key)}">Change</button>` : ''}</div>`).join('')
      : `<p class="muted sm-t">${T.run?.status === 'running' ? 'The trust review is running now.' : 'The first trust review runs on Sunday from 12:00 and asks its questions in Ready for you.'}</p>`}
  </section>`;
}

/** "Audited Fri 27 Nov · next on Sunday", for a section heading. */
const auditNote = () => D?.health?.at ? `Audited ${esc(auditWhen())} · next on Sunday` : '';

const PST: Record<string, [string, string]> = { draft: ['Waiting for your OK', 'c-yellow'], todo: ['To do', 'c-gray'], doing: ['In progress', 'c-blue'], you: ['Waiting on you', 'c-yellow'], done: ['Done', 'c-green'], dropped: ['Dropped', 'c-gray'],
  pubwait: ['Goes live soon', 'c-blue'], publishing: ['Publishing', 'c-blue'], checking: ['Checking live', 'c-blue'], pubfail: ['Needs you', 'c-yellow'], pubblock: ['Blocked: needs you', 'c-yellow'], deployblock: ['Not live: deploy blocked', 'c-yellow'] };
const dayName = (iso: string) => { const d = new Date(`${iso}T12:00:00`); const t = new Date(); t.setHours(12, 0, 0, 0);
  const n = Math.round((d.getTime() - t.getTime()) / 86400000);
  return n < 0 ? `Was due ${d.getDate()} ${MON[d.getMonth()]}` : n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `${d.toLocaleDateString('en-GB', { weekday: 'short' })} ${d.getDate()} ${MON[d.getMonth()]}`; };
const endOfWeek = () => { const d = new Date(); d.setHours(23, 59, 0, 0); d.setDate(d.getDate() + ((7 - d.getDay()) % 7)); return d; };
/** The Game plan's rows: open work only (to do, in progress, waiting). Done, dropped and discarded tasks are in History. */
function planRows(): any[] {
  if (!D?.health && !D?.plan?.length) return [];
  const eow = endOfWeek();
  return (D.plan ?? []).filter((t: any) => ['todo', 'doing', 'you'].includes(t.status) && !t.draft).map((t: any) => {
    // A task whose approved fixes are going live shows that stage (publishing, checking live, needs you) until it's done.
    const pub = D?.publish?.byTask?.[String(t.id)] ?? '';
    const st = t.draft ? 'draft' : pub || t.status;
    const at = t.run_at ? new Date(t.run_at) : null;
    const local = at ? `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}` : '';
    const time = at ? at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '';
    return { id: t.id, what: t.title, why: t.why, who: t.who, impact: t.impact, pages: t.pages, steps: t.steps, proof: t.proof, kind: t.kind, draft: t.draft, item: t.item_id, note: t.note,
      when: pub === 'pubfail' || pub === 'pubblock' || pub === 'deployblock' ? 'When you’ve looked' : pub === 'pubwait' && D?.publish?.at ? `Today, ${clock(D.publish.at)}` : pub ? 'Now' : t.status === 'doing' ? 'Now' : t.status === 'you' ? 'When you’ve replied'
        : t.schedule ? upWhen(t.schedule) : at ? `${dayName(local)}, ${time}` : t.due ? dayName(t.due) : 'No date',
      st, week: !t.due || new Date(`${t.due}T12:00:00`) <= eow };
  });
}
const stChip = (n: any) => { const [l, c] = PST[n.st]; return `<span class="chip ${c}">${l}</span>`; };

// ---------------------------------------------------------------- Analytics
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** Search Console by day, up to 90 days ending on its last day, from the first day it has (a missing day in between is 0). */
function realDays(): { w: string; clicks: number; imp: number; pos: number }[] | null {
  const rows: any[] = D?.gsc?.daily ?? [];
  if (!rows.length) return null;
  const by = new Map(rows.map((r) => [r.day, r]));
  const end = new Date(`${rows[rows.length - 1].day}T00:00:00Z`);
  const first = new Date(`${rows[0].day}T00:00:00Z`);
  const span = Math.min(89, Math.round((end.getTime() - first.getTime()) / 864e5));
  const out = [];
  for (let i = span; i >= 0; i--) {
    const d = new Date(end); d.setUTCDate(end.getUTCDate() - i);
    const r: any = by.get(d.toISOString().slice(0, 10));
    out.push({ w: `${d.getUTCDate()} ${MON[d.getUTCMonth()]}`, clicks: r?.clicks ?? 0, imp: r?.impressions ?? 0, pos: r?.position ? +Number(r.position).toFixed(1) : 0 });
  }
  return out;
}
const when = (iso: string) => iso ? new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';

// ---------------------------------------------------------------- Analytics for a real business: real numbers or an honest empty card, never samples
const shortDate = (iso: string) => iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '';
/** A target's position: Search Console first (exact, 28 days), else Google as read by research. */
/** Where a target stands: Search Console's average position, else Google as research read it. `out` = Google was read and
 *  the site wasn't in the top 20 (checked, not ranking). null = not checked. */
const posOf = (k: any): { pos: number; src: string; out?: boolean } | null => k.gsc?.position ? { pos: Math.round(k.gsc.position * 10) / 10, src: 'Search Console' }
  : k.serp?.yours ? { pos: k.serp.yours, src: `Google, ${shortDate(k.serp.at)}` }
  : k.serp?.top?.length ? { pos: 99, src: `Google, ${shortDate(k.serp.at)}: not in the top 20`, out: true } : null;
/** Per engine: questions asked, and in how many the business was named in at least half the answers with sources. */
function aiByEngine() {
  const Q: any[] = (D?.kw?.questions ?? []).filter((x: any) => !x.draft);
  return ENG.map(([id, name]) => {
    const asked = Q.filter((x) => x.engines?.[id]?.grounded);
    const named = asked.filter((x) => { const e = x.engines[id]; return e.named * 2 >= e.grounded && e.named > 0; });
    const runs = asked.reduce((n, x) => n + x.engines[id].grounded, 0);
    return { id, name, asked: asked.length, named: named.length, runs };
  });
}

const NR = `<div class="an-nr">Not yet ready</div>`;
function realOverview(): string {
  const T = D?.gsc?.totals, days = realDays(), q: any[] = D?.gsc?.queries ?? [];
  const H: any[] = D?.health ? healthRows() : [], okN = H.filter((x) => x.s === 'ok').length, warnN = H.filter((x) => x.s === 'warn').length, badN = H.filter((x) => x.s === 'bad').length;
  const targets: any[] = (D?.kw?.targets ?? []).filter((k: any) => !k.draft);
  const placed = targets.map((k) => ({ k, p: posOf(k) }));
  const p1 = placed.filter((x) => x.p && x.p.pos <= 10).length, almost = placed.filter((x) => x.p && x.p.pos > 10 && x.p.pos <= 20).length, unknown = placed.filter((x) => !x.p).length, outN = placed.filter((x) => x.p?.out).length;
  const eng = aiByEngine(), asked = Math.max(0, ...eng.map((e) => e.asked));
  const more = (sec: string) => `<button class="an-more" data-act="seoGo" data-arg="${sec}">See details →</button>`;
  const go = (href: string, label: string) => `<a class="an-more" href="${href}">${label} →</a>`;
  const via = T?.at ? `${T.via === 'chrome' ? 'read in Chrome' : 'by key'} · ${esc(when(T.at))}` : '';
  const head = `<div class="an-bar"><span class="an-when"><b>${T?.at ? `Last ${T.days ?? 28} days` : 'Your numbers'}</b>${via ? ` <span class="muted sm-t">· Search Console ${via}</span>` : ''}</span>
      <div class="an-seg" role="group" aria-label="View">${[['simple', 'Simple'], ['detailed', 'Detailed']].map(([k, l]) => `<button class="${M.view === k ? 'on' : ''}" data-act="seoView" data-arg="${k}" aria-pressed="${M.view === k}">${l}</button>`).join('')}</div></div>`;

  // The same four cards as the design, filled with this business's numbers. Where a number isn't there yet, the card
  // keeps its shape and says what fills it.
  const tone = (n: number, unit = '') => `<span class="an-tone ${n >= 0 ? 'good' : 'bad'}">${n >= 0 ? '▲' : '▼'} ${Math.abs(n)}${unit}</span>`;
  const stat = (num: string, t: string, sub: string, prog: string) => `<div><div class="an-row"><span class="an-n">${num}</span>${t}</div><p class="an-sub">${sub}</p>${prog}</div>`;
  const bar = (part: number, extra: number, total: number, hint: string) => `<div class="an-prog" data-hint="${esc(hint)}"><i style="width:${total ? (part / total) * 100 : 0}%"></i>${extra ? `<i class="almost" style="width:${(extra / total) * 100}%"></i>` : ''}</div>`;
  const w = 240, hh = 54;
  let visits: string;
  if (days) {
    const D60 = days.slice(-60), both = D60.length >= 60, L = D60.slice(-30), P = both ? D60.slice(0, 30) : [], sum = (x: any[]) => x.reduce((n, d) => n + d.clicks, 0), c = sum(L), cp = sum(P);
    const top = Math.max(1, ...D60.map((d) => d.clicks)) * 1.08, st = w / D60.length, y = (v: number) => hh - (v / top) * hh;
    const area = (part: any[], off: number) => { const pts = part.map((d, i) => [(off + i) * st + st / 2, y(d.clicks)]); return `M${pts[0][0].toFixed(1)},${hh} ${pts.map((q2) => `L${q2[0].toFixed(1)},${q2[1].toFixed(1)}`).join(' ')} L${pts[pts.length - 1][0].toFixed(1)},${hh} Z`; };
    visits = `<div class="an-row"><span class="an-n">${fmt(c)}</span>${cp ? tone(pct(c, cp), '%') : ''}</div>
      <p class="an-sub">${cp ? `${fmt(Math.abs(c - cp))} ${c >= cp ? 'more' : 'fewer'} than the 30 days before.` : 'clicks in the last 30 days.'}</p>
      <div class="an-viz"><svg class="an-area" viewBox="0 0 ${w} ${hh}" preserveAspectRatio="none" role="img" aria-label="Visits from Google each day, last 60 days">
        ${both ? `<path d="${area(D60.slice(0, 30), 0)}" fill="color-mix(in srgb, var(--blue) 25%, transparent)"/><path d="${area(D60.slice(29), 29)}" fill="var(--blue)"/>` : `<path d="${area(D60, 0)}" fill="var(--blue)"/>`}
        ${D60.map((d, i) => `<rect class="an-hit" x="${i * st}" y="0" width="${st}" height="${hh}" data-hint="${d.w}&#10;${d.clicks} visits"/>`).join('')}</svg>
      <div class="an-ax">${both ? '<span>30 days before</span><span>Last 30 days</span>' : `<span>${D60[0].w}</span><span>${D60[D60.length - 1].w}</span>`}</div></div>`;
  } else if (T?.at) {
    visits = `<div class="an-row"><span class="an-n">${fmt(T.clicks ?? 0)}</span></div>
      <p class="an-sub">${noDataYet(T) ? esc(noDataNote()) : `in the last ${T.days ?? 28} days, from ${fmt(T.impressions ?? 0)} times you showed up (${((T.ctr ?? 0) * 100).toFixed(1)}% clicked).`}</p>
      <div class="an-viz">${NR}</div>`;
  } else visits = NR;

  // The same count for the last 7 days: Search Console's 7-day positions, or Google as research read it this week.
  const week = (k: any) => k.gsc7?.position ? k.gsc7.position : k.serp?.yours && k.serp.at && Date.now() - new Date(k.serp.at).getTime() < 7 * 864e5 ? k.serp.yours : 0;
  const p1w = targets.filter((k) => { const v = week(k); return v > 0 && v <= 10; }).length;
  const haveWeek = targets.some((k) => k.gsc7) || (D.gsc.queries7 ?? []).length > 0;
  const half = (n: number, label: string, change = '') => `<div><div class="an-row"><span class="an-n">${n}</span><small class="muted">of ${targets.length}</small>${change}</div><p class="an-sub">${label}</p>${bar(n, 0, targets.length, `${n} of your ${targets.length} target searches in Google’s top 10, ${label.toLowerCase()}`)}</div>`;
  const diff = p1w - p1, change = diff ? `${tone(diff)}` : '<span class="an-tone muted">no change</span>';
  const ranks = !targets.length ? NR : `<p class="an-sub">Your target searches that show you on Google’s first page</p><div class="an-pair">
      ${haveWeek ? half(p1w, `Last 7 days · ${diff ? `${Math.abs(diff)} ${diff > 0 ? 'more' : 'fewer'} than the last 28 days` : 'same as the last 28 days'}`, change) : `<div><div class="an-nr">Not yet ready</div><p class="an-sub">Last 7 days</p></div>`}
      ${half(p1, 'Last 28 days')}</div>`;

  const liveQ = (D?.kw?.questions ?? []).filter((x: any) => !x.draft).length;
  const aiCard = !asked ? NR : `<div class="an-row"><span class="an-n">${asked ? eng[0].named : '–'} <small>of ${asked ? eng[0].asked : liveQ || '–'}</small></span></div>
      <p class="an-sub">${asked ? 'buyer questions where Google’s AI names you. Last 28 days.' : liveQ ? 'buyer questions, not asked yet. Ask the engines on the <a href="#/tool/seo/keywords">Keywords</a> tab, or wait for this evening.' : 'buyer questions where Google’s AI names you. Keyword research proposes them; <a href="#/tool/seo/keywords">run it</a>.'}</p>
      <div class="an-viz an-bars">${eng.map((e) => `<span>${e.name}</span><div class="an-tr" data-hint="${esc(e.name)}: ${e.asked ? `named in ${e.named} of ${e.asked} questions, from ${e.runs} answers with sources` : 'not asked yet'}"><i style="width:${e.asked ? (e.named / e.asked) * 100 : 0}%"></i></div><b>${e.asked ? e.named : '–'}</b>`).join('')}</div>`;

  const r = 52, C = 2 * Math.PI * r, nSeg = H.length || 23, seg = C / nSeg;
  const order = [...H].sort((a, b) => ({ ok: 0, warn: 1, bad: 2 } as any)[a.s] - ({ ok: 0, warn: 1, bad: 2 } as any)[b.s]);
  const col: Record<string, string> = { ok: 'var(--green)', warn: 'var(--yellow)', bad: 'var(--red)' };
  const ring = `<svg class="an-ring" width="140" height="140" viewBox="0 0 140 140" role="img" aria-label="${H.length ? `${okN} of ${H.length} checks pass` : 'Not audited yet'}">
      ${(H.length ? order : Array.from({ length: nSeg }, () => null)).map((x: any, i) => `<circle cx="70" cy="70" r="${r}" fill="none" stroke="${x ? col[x.s] : 'var(--surface-3)'}" stroke-width="14" stroke-dasharray="${seg - 3} ${C - seg + 3}" stroke-dashoffset="${-i * seg}" transform="rotate(-90 70 70)"${x ? ` data-hint="${esc(x.t)}&#10;${esc(x.d)}"` : ''}/>`).join('')}
      <text x="70" y="70" text-anchor="middle" font-size="28" font-weight="700" fill="var(--text)">${H.length ? `${okN}/${H.length}` : '–'}</text><text x="70" y="90" text-anchor="middle" font-size="11.5" fill="var(--text-3)">${H.length ? 'checks pass' : D?.running ? 'auditing now' : 'not audited'}</text></svg>`;

  const changed = `<section class="card"><div class="sec-h"><h3>What changed this week</h3><span class="muted sm-t">From Monday’s check</span></div>
      ${NR}</section>`;

  if (M.view !== 'detailed') return `${head}<div class="an-grid">
      <section class="card an-card"><span class="an-l">Visits from Google</span>${visits}${more('google')}</section>
      <section class="card an-card"><span class="an-l">On Google’s first page</span>${ranks}${more('keywords')}</section>
      <section class="card an-card"><span class="an-l">Recommended by AI</span>${aiCard}${more('ai')}</section>
      <section class="card an-card"><span class="an-l">Website health</span>${!H.length ? NR : `<div class="an-viz an-hw">${ring}<div class="an-hk"><span><i style="background:var(--green)"></i><b>${H.length ? okN : '–'}</b> fine</span><span><i style="background:var(--yellow)"></i><b>${H.length ? warnN : '–'}</b> to watch</span><span><i style="background:var(--red)"></i><b>${H.length ? badN : '–'}</b> broken</span></div></div>`}${more('health')}</section>
    </div>${changed}`;

  // ---------- Detailed: the design's sections, each with real data or "Not yet ready".
  const NRs = '<small class="muted">Not yet ready</small>';
  const L30 = days ? days.slice(-30) : null, P30 = days && days.length >= 60 ? days.slice(-60, -30) : null;
  const sumOf = (a: any[], f: (d: any) => number) => a.reduce((n, d) => n + f(d), 0);
  const clicks = L30 ? sumOf(L30, (d) => d.clicks) : T?.at ? T.clicks ?? 0 : null, imp = L30 ? sumOf(L30, (d) => d.imp) : T?.at ? T.impressions ?? 0 : null;
  const clicksPrev = P30 ? sumOf(P30, (d) => d.clicks) : 0, impPrev = P30 ? sumOf(P30, (d) => d.imp) : 0;
  const kpis = `<div class="an-kpis">
      <div class="card an-kpi"><span class="an-l">Clicks · last ${L30 ? 30 : T?.days ?? 28} days</span><span class="an-kv">${clicks != null ? fmt(clicks) : NRs}</span><span class="an-kd">${clicksPrev ? `${delta(pct(clicks!, clicksPrev), '%')} <span class="muted">vs 30 days before</span>` : ''}</span>${L30 ? spark(L30.map((d) => d.clicks), { w: 96, h: 40 }) : ''}</div>
      <div class="card an-kpi"><span class="an-l">Impressions · last ${L30 ? 30 : T?.days ?? 28} days</span><span class="an-kv">${imp != null ? fmt(imp) : NRs}</span><span class="an-kd">${impPrev ? `${delta(pct(imp!, impPrev), '%')} <span class="muted">vs 30 days before</span>` : ''}</span>${L30 ? spark(L30.map((d) => d.imp), { w: 96, h: 40 }) : ''}</div>
      <div class="card an-kpi"><span class="an-l">Target searches on page 1</span><span class="an-kv">${targets.length ? `${p1} <small>of ${targets.length}</small>` : NRs}</span><span class="an-kd"></span></div>
      <div class="card an-kpi"><span class="an-l">Site health</span><span class="an-kv">${H.length ? `${okN} <small>of ${H.length}</small>` : NRs}</span><span class="an-kd">${badN ? `<span class="dl down">${badN} to fix</span>` : ''}${badN && warnN ? ' · ' : ''}${warnN ? `<span class="muted">${warnN} to watch</span>` : ''}</span>${healthTrend().length > 1 ? spark(healthTrend(), { w: 96, h: 40, color: 'var(--text-3)' }) : ''}</div>
    </div>`;

  // Google chart: one series at a time, by day (same chart as the design), once Search Console has numbers by day.
  let chart = NR;
  if (days) {
    const METRICS: Record<string, [string, (d: any) => number, 'bar' | 'line']> = {
      clicks: ['Clicks', (d) => d.clicks, 'bar'], imp: ['Impressions', (d) => d.imp, 'bar'],
      ctr: ['Click rate', (d) => d.imp ? +((d.clicks / d.imp) * 100).toFixed(2) : 0, 'line'], pos: ['Avg position', (d) => d.pos, 'line'] };
    const metric = M.metric === 'pos' && !days.some((d) => d.pos) ? 'clicks' : M.metric;
    const [label, get, kind] = METRICS[metric], Dr = days.slice(-M.range), vals = Dr.map(get);
    const cw = 720, chh = 250, Lp = 46, Rp = 10, Tp = 14, Bp = 26, pw = cw - Lp - Rp, ph = chh - Tp - Bp, inv = metric === 'pos';
    let lo = kind === 'bar' ? 0 : Math.min(...vals), hi = Math.max(1, ...vals);
    if (kind === 'line') { const pad = (hi - lo) * 0.25 || 1; lo = Math.max(0, lo - pad); hi += pad; }
    const nice = (v: number) => metric === 'ctr' ? v.toFixed(1) + '%' : metric === 'pos' ? v.toFixed(0) : fmt(Math.round(v));
    const yy = (v: number) => Tp + (inv ? (v - lo) / (hi - lo) : 1 - (v - lo) / (hi - lo)) * ph;
    const st = pw / Dr.length;
    let svg = `<svg class="an-chart" viewBox="0 0 ${cw} ${chh}" role="img" aria-label="${label} by day, last ${Dr.length} days">`;
    [0, 0.5, 1].forEach((f) => { const v = lo + (hi - lo) * f; svg += `<line class="an-grid-l" x1="${Lp}" x2="${cw - Rp}" y1="${yy(v)}" y2="${yy(v)}"/><text class="an-axis" x="${Lp - 8}" y="${yy(v) + 4}" text-anchor="end">${nice(v)}</text>`; });
    if (kind === 'bar') {
      const bw = Math.max(2, st - 2), rr = Math.min(4, bw / 2);
      Dr.forEach((d, i) => { const x = Lp + i * st + (st - bw) / 2, base = yy(0), tp = Math.min(yy(get(d)), base - rr);
        svg += `<path class="an-b ${M.range === 90 && i < Dr.length - 30 ? 'old' : ''}" d="M${x},${base} V${tp + rr} q0,-${rr} ${rr},-${rr} h${bw - 2 * rr} q${rr},0 ${rr},${rr} V${base} Z"/>`; });
    } else {
      const pts = Dr.map((d, i) => [Lp + i * st + st / 2, yy(get(d))]);
      svg += `<path class="an-line" d="${pts.map((pt, i) => `${i ? 'L' : 'M'}${pt[0].toFixed(1)},${pt[1].toFixed(1)}`).join('')}"/><circle cx="${pts[pts.length - 1][0]}" cy="${pts[pts.length - 1][1]}" r="4.5" fill="var(--blue)" stroke="var(--surface)" stroke-width="2"/>`;
    }
    Dr.forEach((d, i) => { svg += `<rect class="an-hit" x="${Lp + i * st}" y="${Tp}" width="${st}" height="${ph}" data-hint="${d.w}&#10;${fmt(d.clicks)} clicks · ${fmt(d.imp)} impressions${d.imp ? `&#10;Click rate ${((d.clicks / d.imp) * 100).toFixed(2)}%` : ''}${d.pos ? ` · position ${d.pos}` : ''}"/>`; });
    const every = Dr.length <= 31 ? 7 : 15;
    Dr.forEach((d, i) => { if ((Dr.length - 1 - i) % every === 0) svg += `<text class="an-axis" x="${i === Dr.length - 1 ? cw - Rp : Lp + i * st + st / 2}" y="${chh - 6}" text-anchor="${i === Dr.length - 1 ? 'end' : 'middle'}">${d.w}</text>`; });
    svg += '</svg>';
    const tabs = Object.entries(METRICS).filter(([k]) => k !== 'pos' || days.some((d) => d.pos));
    chart = `${svg}<p class="muted sm-t ch-note">By day, from Search Console (${esc(via)}). Search Console runs about 2 days behind.</p>
      <details class="ch-tbl"><summary>Show as a table</summary><div class="kw kw-h"><span>Day</span><span>Clicks</span><span>Impressions</span><span>Position</span></div>
        ${[...Dr].reverse().map((d) => `<div class="kw"><b>${d.w}</b><span>${fmt(d.clicks)}</span><span>${fmt(d.imp)}</span><span>${d.pos || '–'}</span></div>`).join('')}</details>`;
    chart = `<div class="an-ch"><h3>Google Search</h3><div class="an-ctl">
        <div class="an-tabs">${tabs.map(([k, [l]]) => `<button class="${k === metric ? 'on' : ''}" data-act="seoMetric" data-arg="${k}">${l}</button>`).join('')}</div>
        <div class="an-seg">${[30, 90].map((n) => `<button class="${M.range === n ? 'on' : ''}" data-act="seoRange" data-arg="${n}">${n} days</button>`).join('')}</div></div></div>${chart}`;
  } else chart = `<div class="an-ch"><h3>Google Search</h3></div>${NR}`;
  const google = `<div class="an-g3" id="sec-google">
      <section class="card">${chart}</section>
      <section class="card"><div class="sec-h"><h3>What changed</h3></div>${NR}</section></div>`;

  const kw = `<section class="card" id="sec-keywords"><div class="sec-h"><h3>Target searches</h3><span class="muted sm-t">Position from Search Console, or Google as read by research</span></div>
      ${targets.length ? `<div class="an-tbl"><table><thead><tr><th>Search</th><th class="num">Position</th><th class="num">Change</th><th>8 weeks</th><th class="num">Impressions</th><th class="num">Clicks</th><th>Your page</th></tr></thead><tbody>
      ${placed.map(({ k, p }) => `<tr><td><b>${esc(k.keyword)}</b></td>
          <td class="num">${p?.out ? `<span class="muted" data-hint="${esc(p.src)}">Not in top 20</span>` : p ? `<span class="an-pos">${p.pos <= 10 ? '<span class="chip c-green">Page 1</span>' : ''}<b data-hint="${esc(p.src)}">${p.pos}</b></span>` : '<span class="muted" data-hint="Not in Search Console’s top searches and not found on Google">Not found</span>'}</td>
          <td class="num muted">–</td><td class="muted sm-t">Not yet ready</td>
          <td class="num">${k.gsc ? fmt(k.gsc.impressions) : '<span class="muted">–</span>'}</td><td class="num">${k.gsc ? fmt(k.gsc.clicks) : '<span class="muted">–</span>'}</td>
          <td><span class="pg-path">${k.page === 'new' ? 'New page' : esc(k.page || '–')}</span></td></tr>`).join('')}</tbody></table></div>` : NR}</section>`;

  const Q: any[] = (D?.kw?.questions ?? []).filter((x: any) => !x.draft);
  const cell = (e: any) => !e?.grounded ? `<td class="c"><span class="muted">–</span></td>`
    : `<td class="c"><span class="an-cell" style="background:${runShade(Math.round((e.named / e.grounded) * 7))};color:${e.named * 2 >= e.grounded && e.named ? '#fff' : 'var(--text-2)'}" data-hint="named in ${e.named} of ${e.grounded} answers with sources">${e.named}/${e.grounded}</span></td>`;
  const insteadOf = (x: any) => { const all: Record<string, number> = {}; for (const [, e] of Object.entries(x.engines ?? {}) as any) for (const r2 of e.rivals ?? []) all[r2.k] = (all[r2.k] ?? 0) + r2.n; return Object.entries(all).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k2]) => k2).join(', '); };
  const ai = `<section id="sec-ai" class="an-ai"><div class="sec-h"><h3>AI answers</h3><span class="muted sm-t">${Q.length ? `${Q.length} questions · last 28 days · each engine on its own` : ''}</span></div>
      <div class="an-engs">${eng.map((e) => `<div class="card an-engc"><div class="an-et"><span class="sm-t">${esc(e.name)}</span></div>
        <div class="an-ev">${e.asked ? `${e.named}<small> of ${e.asked} named</small>` : NRs}</div><div class="muted an-foot">${e.asked ? `${e.runs} answers with sources` : ''}</div></div>`).join('')}</div>
      <div class="card">${asked ? `<div class="an-tbl"><table class="an-hm"><thead><tr><th>Question</th>${ENG.map(([, n]) => `<th class="c">${n}</th>`).join('')}<th>Named instead</th></tr></thead><tbody>
        ${Q.map((x) => `<tr><td>${esc(x.question)}</td>${ENG.map(([id]) => cell(x.engines?.[id])).join('')}<td class="sm-t">${esc(insteadOf(x)) || '<span class="muted">–</span>'}</td></tr>`).join('')}</tbody></table></div>` : NR}</div></section>`;

  const sorted = [...H].sort((a, b) => ({ bad: 0, warn: 1, ok: 2 } as any)[a.s] - ({ bad: 0, warn: 1, ok: 2 } as any)[b.s]);
  const tail = `<div class="two" id="sec-health">
      <section class="card"><div class="sec-h"><h3>Google AI report</h3></div>${NR}</section>
      <section class="card"><div class="sec-h"><h3>Site health</h3><span class="sm-t">${H.length ? `<b>${okN} of ${H.length}</b> <span class="muted">pass · audited ${esc(auditWhen())}</span>` : ''}</span></div>
        ${D?.health?.summary ? `<p class="sm-t">${esc(D.health.summary)}</p>` : ''}
        ${H.length ? `<div class="an-hgrid">${sorted.map((x) => `<div class="an-hrow ${x.s !== 'ok' ? 'attn' : ''}" data-hint="${esc(x.t)}&#10;${esc(x.d)}"><span class="hl hl-${x.s}">${icon(x.s === 'ok' ? 'check' : 'alert', 12)}</span>${esc(x.t)}</div>`).join('')}</div>` : NR}</section></div>`;
  // Phase 7: the latest monthly report, on top of the Overview.
  const MR = D?.report;
  const reportCard = MR ? `<section class="card an-live">${icon('file', 14)}<div class="grow"><b>${esc(MR.title)}</b><p class="sm-t">${esc(MR.summary ?? '')}</p><p class="muted sm-t">The full report is in <a href="#/research">Research</a>.</p></div></section>` : '';
  return `${reportCard}${head}${kpis}${google}${kw}${ai}${tail}`;
}

// ---------------------------------------------------------------- Overview (how SEO & AEO works + pending Ready for you + today/recent)
function introOverview(): string {
  const siteInfo = D?.site ?? {};
  const readyItems: any[] = (S?.ready ?? []).filter((r: any) => r.tool === 'seo');
  const openTasks: any[] = (S?.tasks ?? []).filter((t: any) => t.tool === 'seo' && t.status !== 'done');
  const pendingTotal = readyItems.length + openTasks.length;

  const targetsN = (D?.kw?.targets ?? []).filter((k: any) => !k.draft).length;
  const questionsN = (D?.kw?.questions ?? []).filter((q: any) => !q.draft).length;
  const pagesN = D?.pages?.count ?? 0;
  const allPlan: any[] = (D?.plan ?? []).filter((t: any) => ['todo', 'doing', 'you'].includes(t.status) && !t.draft);
  const planOpenN = allPlan.length;
  const blCounts = D?.backlinks?.counts ?? { live: 0, submitted: 0 };

  const TASK_KIND: Record<string, [string, string, string]> = {
    do: ['To do', 'upload', 'c-purple'],
    answer: ['Question', 'message', 'c-blue'],
    fix: ['Fix', 'alert', 'c-red'],
    decide: ['Decide', 'sliders', 'c-yellow'],
    reply: ['Reply', 'send', 'c-orange'],
  };
  const ITEM_KIND: Record<string, [string, string, string]> = {
    fix: ['Page fix', 'edit', 'c-green'],
    plan: ['Game plan', 'list', 'c-blue'],
    targets: ['Keywords & AI', 'target', 'c-purple'],
    backlink_batch: ['Backlinks', 'link', 'c-orange'],
    backlink_paid: ['Paid listing', 'star', 'c-yellow'],
  };

  const cleanTitle = (t: string, page?: string) => (page && t.startsWith(`${page}: `) ? t.slice(page.length + 2) : t);

  const pendingRows = [
    ...openTasks.map((t) => {
      const [label, ic, cls] = TASK_KIND[t.kind] ?? ['Task', 'sparkle', 'c-gray'];
      const meta = [label, t.mins ? `~${t.mins} min` : ''].filter(Boolean).join(' · ');
      return { href: `#/task/${esc(t.id)}`, title: t.title, meta, ic, cls, cta: 'Start' };
    }),
    ...readyItems.map((r) => {
      const [label, ic, cls] = ITEM_KIND[r.kind] ?? [r.label || 'Approve', 'check', 'c-green'];
      const meta = [label, r.page ? `${S?.business?.site ?? ''}${r.page}` : ''].filter(Boolean).join(' · ');
      return { href: `#/ready/${esc(r.id)}`, title: cleanTitle(r.title, r.page), meta, ic, cls, cta: 'Review' };
    }),
  ];

  const pendingCard = `<section class="card ov-pending">
    <div class="ov-sh">
      <h3>Waiting for your approval &amp; input ${pendingTotal ? `<span class="count soft">${pendingTotal}</span>` : ''}</h3>
      <p class="muted sm-t">Pending items from Ready for you — nothing goes live until you approve it.</p>
    </div>
    ${pendingRows.length
      ? `<div class="ov-tlist">${pendingRows.slice(0, 6).map((p) => `<div class="ov-titem">
          <span class="ov-tic ${p.cls}">${icon(p.ic, 13)}</span>
          <div class="ov-tmain"><b>${esc(p.title)}</b><span>${esc(p.meta)}</span></div>
          <a class="btn sm" href="${p.href}">${p.cta} ${icon('arrow', 12)}</a>
        </div>`).join('')}</div>${pendingRows.length > 6 ? `<p class="muted sm-t ov-more"><a href="#/ready">See all ${pendingRows.length} in Ready for you →</a></p>` : ''}`
      : `<div class="ov-clear">${icon('check', 15)}<span>All caught up — nothing waiting on you right now.</span></div>`}
  </section>`;

  // What Flash does next and the last work it finished, five each (1.19.0): worked out on the server (lib/next-up.ts)
  // with the scheduler's own times, whatever the source. What's next opens the Game plan; what's done, History.
  const up: Up[] = D?.up ?? [], did: any[] = D?.lastDone ?? [];
  const stamp = (iso: string) => {
    const d = new Date(iso), t = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    return d.toDateString() === new Date().toDateString() ? `Today ${t}` : `${d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}`;
  };
  const head = (title: string, sub: string, tab: string, go: string) => `<div class="ov-day-h"><div><h4>${title}</h4><p class="muted sm-t">${sub}</p></div><a class="btn sm" href="#/tool/seo/${tab}">${go} ${icon('arrow', 12)}</a></div>`;
  // One job: a circle to tick (ticked when done), then two lines, so both lists line up: its name and time, then what it's about and how far it got ("34 of 45").
  const job = (x: { title: string; detail: string; progress?: string }, tone: string, time: string) => {
    const m = x.progress?.match(/^(\d+) of (\d+) (.*)$/), pct = m ? Math.min(100, Math.round((+m[1] / Math.max(1, +m[2])) * 100)) : 0;
    return `<span class="ov-tick ${tone}" aria-hidden="true">${tone === 'done' ? icon('check', 11) : ''}</span><div class="ov-job-b">
      <div class="ov-job-t"><b>${esc(x.title)}</b>${time}</div><div class="ov-job-d"><p title="${esc(x.detail)}">${esc(x.detail.replace(/^[A-Z][a-z]+ site · r/, 'R'))}</p>${m ? `<span class="ov-job-p" title="${esc(x.progress!)}"><i aria-hidden="true"><u style="width:${pct}%"></u></i>${m[1]} of ${m[2]}</span>` : ''}</div></div>`;
  };
  const TONE: Record<string, string> = { running: 'c-blue', next: 'c-blue', timed: 'c-blue', you: 'c-yellow', after: 'c-gray' };
  const paused = S?.business?.settings?.paused || S?.business?.settings?.tools?.seo === false;
  const now = flashNow(S?.activity ?? [], { paused: !!paused, job: up.find((x) => x.state === 'running')?.title, cap: S?.dailyCap, limit: S?.agentLimit });
  const snapshotCard = `<section class="card">
    <div class="ov-day-title"><h3>Flash’s to-do list</h3><div class="status ${now.tone}" title="${esc(`${now.head} · ${now.text}`)}"><i></i><b>${esc(now.head)}</b><span>${esc(now.text)}</span></div></div>
    ${scheduleNotice()}
    <div class="ov-day">
      <div class="ov-day-col">
        ${head('What Flash will do next', 'The next 5 jobs, and when each one starts', 'plan', 'See full Game plan')}
        ${up.length
          ? `<ul class="ov-jobs">${up.map((x) => `<li><a class="ov-job" href="#/tool/seo/plan">${job(x, x.state, `<span class="chip ${TONE[x.state]}${x.state === 'running' ? ' ov-now' : ''}">${esc(upWhen(x))}</span>`)}</a></li>`).join('')}</ul>`
          : `<p class="muted sm-t ov-none">${paused ? 'Flash is paused, so nothing is planned until you turn it back on.' : 'Nothing is planned yet. Finish Setup and Flash starts.'}</p>`}
      </div>
      <div class="ov-day-col">
        ${head('What Flash finished recently', 'The last 5 jobs, and what came out of each', 'history', 'See full History')}
        ${did.length
          ? `<ul class="ov-jobs">${did.map((x) => `<li><a class="ov-job" href="#/tool/seo/history">${job(x, 'done', `<time>${esc(stamp(x.at))}</time>`)}</a></li>`).join('')}</ul>`
          : `<p class="muted sm-t ov-none">Nothing finished yet.</p>`}
      </div>
    </div>
  </section>`;

  const pillars = [
    {
      id: 'audit',
      tone: 'blue',
      ic: 'search',
      when: 'Week 1 · Sundays',
      title: 'Technical & site audit',
      summary: 'Finds crawl, technical, on-page and trust issues before drafting fixes.',
      items: [
        ['search', '<b>34-check audit</b> across every sitemap page'],
        ['code', '<b>Bot &amp; no-JS check</b> for Googlebot and AI crawlers'],
        ['star', '<b>Trust &amp; E-E-A-T review</b> for bylines and company proof'],
        ['list', '<b>Prioritized Game plan</b> ordered by impact'],
      ],
    },
    {
      id: 'keywords',
      tone: 'purple',
      ic: 'target',
      when: 'Monthly · Every 3 days',
      title: 'Keywords & AI answers',
      summary: 'Targets buyer searches and tracks who AI recommends.',
      items: [
        ['target', '<b>Keyword research</b> from Search Console, autocomplete &amp; volumes'],
        ['message', '<b>Buyer questions</b> asked on ChatGPT, AI Overviews &amp; AI Mode'],
        ['layers', '<b>Competitor briefs</b> showing why top pages rank'],
        ['eye', '<b>Rival tracking</b> showing who AI cites instead of you'],
      ],
    },
    {
      id: 'onpage',
      tone: 'green',
      ic: 'edit',
      when: 'Ongoing',
      title: 'On-page fixes & new pages',
      summary: 'Drafts exact code edits and new pages matched to SERP leaders.',
      items: [
        ['edit', '<b>Titles, meta, headings &amp; FAQ schema</b> refined per page'],
        ['link', '<b>Internal links &amp; alt text</b> kept clean across your site'],
        ['file', '<b>New pages</b> written from competitor briefs and your real facts'],
        ['clock', '<b>30-day page hold</b> between edits to measure impact cleanly'],
      ],
    },
    {
      id: 'backlinks',
      tone: 'orange',
      ic: 'link',
      when: 'Daily batches',
      title: 'Backlinks & directories',
      summary: 'Builds authority through vetted directory listings.',
      items: [
        ['globe', '<b>Directory matching</b> filtered to your business'],
        ['bookmark', '<b>Submission kit</b> with keyword-optimized copy &amp; assets'],
        ['upload', '<b>Approved batches</b> submitted and verified until live'],
      ],
    },
    {
      id: 'community',
      tone: 'purple',
      ic: 'megaphone',
      when: 'Coming next',
      soon: true,
      title: 'Reddit, Quora & Medium',
      summary: 'Builds off-site brand mentions in communities AI engines quote.',
      items: [
        ['message', '<b>Reddit marketing</b> — helpful replies in threads buyers and AI read'],
        ['star', '<b>Quora answers</b> — honest answers to questions AI Mode cites'],
        ['file', '<b>Medium &amp; community posts</b> — third-party write-ups that build AI trust'],
      ],
    },
    {
      id: 'daily',
      tone: 'teal',
      ic: 'chart',
      when: 'Daily · Mondays',
      title: 'Daily checks & results',
      summary: 'Watches traffic, rankings and indexing, then grades every edit.',
      items: [
        ['chart', '<b>Daily Search Console sync</b> for clicks, impressions &amp; CTR'],
        ['refresh', '<b>Monday watches</b> for rank moves and indexing errors'],
        ['bolt', '<b>Live verification</b> at 5, 15 and 45 minutes after publish'],
        ['check', '<b>30-day verdicts</b> with 1-click Undo if a change drops'],
      ],
    },
    {
      id: 'approvals',
      tone: 'yellow',
      ic: 'lock',
      when: 'Your control',
      title: 'Approvals & safety',
      summary: 'You stay in control of every word and every publish.',
      items: [
        ['lock', '<b>Nothing goes live without your OK</b> in Ready for you'],
        ['book', '<b>Word diffs</b> so you can approve, ask for edits or discard'],
        ['user', '<b>Asks for real facts</b> instead of guessing or making claims up'],
        ['skip', '<b>Git commits or PRs</b> with pause and 1-click Undo anytime'],
      ],
    },
  ];

  const active = pillars.find((p) => p.id === M.ovPillar) ?? pillars[0];
  const whatWeDo = `<section class="card ov-split-card">
    <div class="ov-sh">
      <h3>What Flash handles</h3>
      <p class="muted sm-t">Everything Flash does to grow your Google rankings and AI mentions — select one to inspect.</p>
    </div>
    <div class="ov-split">
      <div class="ov-nav" role="tablist" aria-label="What Flash handles">${pillars.map((p) => `<button type="button" role="tab" aria-selected="${p.id === active.id}" class="ov-nav-i ${p.id === active.id ? 'on' : ''}" data-act="seoOvPillar" data-arg="${p.id}">
        <span class="ov-nav-ic ov-t-${p.tone}">${icon(p.ic, 14)}</span>
        <span class="grow"><b>${esc(p.title)}${p.soon ? ' <span class="tag">Coming next</span>' : ''}</b><span>${esc(p.when)}</span></span>
        ${icon('chevron', 13, 'ov-nav-arr')}
      </button>`).join('')}</div>
      <div class="ov-detail ov-${active.tone}" role="tabpanel">
        <div class="ov-box-h"><span>${esc(active.when)}</span><h3>${esc(active.title)}</h3><p class="ov-det-sum">${esc(active.summary)}</p></div>
        <ul>${active.items.map(([ic, txt]) => `<li><span class="ov-ic">${icon(ic, 14)}</span><span>${txt}</span></li>`).join('')}</ul>
      </div>
    </div>
  </section>`;

  const sections: [string, string, string, string, string][] = [
    ['analytics', 'chart', 'Analytics', 'Google clicks, page-1 rankings, AI scores and site health.', siteInfo.gsc_totals?.clicks != null ? `${fmt(siteInfo.gsc_totals.clicks)} clicks` : 'Live & trends'],
    ['plan', 'list', 'Game plan', 'Prioritized weekly tasks, owners and live publish status.', planOpenN ? `${planOpenN} open` : 'Tasks'],
    ['pages', 'globe', 'Pages', 'Sitemap pages, indexing issues, audit checks and 30-day verdicts.', pagesN ? `${pagesN} pages` : 'Audit'],
    ['keywords', 'target', 'Keywords', 'Target searches, SERP briefs and AI buyer questions.', targetsN ? `${targetsN} targets · ${questionsN} Qs` : 'Searches & AI'],
    ['backlinks', 'link', 'Backlinks', 'Matched directories, submission kit and live links.', blCounts.live || blCounts.submitted ? `${blCounts.live} live · ${blCounts.submitted} sent` : 'Directories'],
    ['schedules', 'clock', 'Schedules', 'Automated daily, weekly and monthly jobs with Run now.', 'Routines'],
    ['history', 'book', 'History', 'Log of runs, answers, approvals, commits and 1-click Undo.', 'Audit log'],
    ['setup', 'sliders', 'Setup', 'Connections (website, Search Console, Keyword Planner, data sources) and settings (publishing, new pages, directory outreach).', siteInfo.url ? 'Connected' : 'Configure'],
  ];

  const guide = `<section class="card">
    <div class="ov-sh">
      <h3>What’s in each section</h3>
      <p class="muted sm-t">A quick guide to every tab in SEO &amp; AEO — click any card to open it.</p>
    </div>
    <div class="ov-tabs">${sections.map(([tab, ic, name, desc, meta]) => `<a class="ov-tab" href="#/tool/seo/${tab}">
      <div class="ov-tab-h"><span class="ov-tab-ic">${icon(ic, 14)}</span><b>${esc(name)}</b><span class="chip c-gray">${esc(meta)}</span></div>
      <p>${esc(desc)}</p>
    </a>`).join('')}</div>
  </section>`;

  return `${D?.running ? auditBar('overview') : ''}${togetherNotice()}${pendingCard}${snapshotCard}${whatWeDo}${guide}`;
}

function analyticsTab() {
  // A business with its website connected sees only its own numbers; before that there is nothing to show.
  if (D?.site?.url) return realOverview();
  return `<section class="card empty">${icon('chart', 18)}<div><b>Nothing measured yet.</b> Connect your website (and Google) in <a href="#/ready">Ready for you</a>. Flash audits the site, and this page shows your visits from Google, your target searches, AI answers and site health.</div></section>`;
}

// ---------------------------------------------------------------- Game plan
/** A new site before its first report (1.5.0): the Game plan is the research steps, in order, and how many improvement
 *  tasks are noted for the report. Nothing is worked until the first report decides. */
const PASS_ST: Record<string, string> = { done: 'c-green', running: 'c-blue', queued: 'c-blue', retry: 'c-yellow', you: 'c-yellow', waiting: 'c-gray' };
function firstPassPlan(): string {
  const F = D?.firstPass;
  if (!F || F.reportAt || !D?.site?.url) return '';
  const done = F.steps.filter((r: any) => r.status === 'done').length;
  const row = (r: any, i: number) => `<div class="nx ${r.status === 'done' ? 'nx-done' : ''}">
      <div class="nx-w"><b>${i + 1}. ${esc(r.label)}</b><span>${esc([r.about, passSays(r).detail].filter(Boolean).join(' · ').slice(0, 360))}</span></div>
      <span class="nx-who">${whoAv(r.status === 'you' ? 'you' : 'flash')}<em>${r.status === 'you' ? WHO.you : WHO.flash}</em></span>
      <span class="nx-when">${r.at ? esc(when(r.at)) : ''}</span>
      <span><span class="chip ${PASS_ST[r.status] ?? 'c-gray'}">${esc(passSays(r).when)}</span></span>
    </div>`;
  const need = F.steps.filter((r: any) => r.status === 'you');
  return `<section class="card an-live">${icon('eye', 14)}<div class="grow"><b>Research first: ${done} of ${F.steps.length} steps done.</b>
      <p class="sm-t">Flash reads everything before deciding anything: your site, Search Console, Keyword Planner, Google, your rankings, your competitors and the AI answers. Then it writes the first report, and that report makes your Game plan, in order. No change to your site starts before it.</p>
      <p class="muted sm-t">${F.noted ? `${F.noted} improvement${F.noted > 1 ? 's' : ''} noted so far, for the first report.` : 'Improvements Flash finds on the way are noted for the first report.'}${need.length ? ` <a href="#/ready">${need.length} step${need.length > 1 ? 's need' : ' needs'} you in Ready for you</a>.` : ''}</p></div></section>
    <section><div class="sec-h"><h2>The first pass</h2><span class="muted sm-t">Each step starts when the one before it is done</span></div>
      <div class="card nx-list"><div class="nx nx-h"><span>Step</span><span>Who</span><span>When</span><span>Status</span></div>${F.steps.map(row).join('')}</div></section>`;
}
const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
/** Approved changes waiting to go live together (1.23.0): when, which, and Publish now. */
function togetherNotice() {
  const P = D?.publish, w: any[] = (P?.waiting ?? []).filter((x: any) => x.approved);
  if (!P?.at || !w.length) return '';
  const names = w.slice(0, 4).map((x) => esc(x.page || 'a change')).join(', ');
  return `<section class="card an-live au-ask">${icon('clock', 14)}<div class="grow"><b>${w.length} approved change${w.length > 1 ? 's go' : ' goes'} live at ${clock(P.at)}${w.length > 1 ? ', together' : ''}.</b> ${names}${w.length > 4 ? ` and ${w.length - 4} more` : ''}. Anything else you approve before then goes too. <a href="#/ready">Take one back</a> in Ready for you → History.</div><button class="btn sm primary" data-act="seoPublishNow" data-arg="now">Publish now</button></section>`;
}
function scheduleNotice() {
  return D?.scheduleNote ? `<p class="muted sm-t">${esc(D.scheduleNote)}</p>` : '';
}

function plan() {
  const pass = firstPassPlan();
  if (pass) return pass;
  const NEXT = planRows(), real = !!(D?.health || D?.plan?.length);
  if (!real) return auditBar('plan');
  const row = (n: any) => `<div class="nx has-open">
      <div class="nx-w"><b>${esc(n.what)}</b>
        <span>${esc(n.why)}${n.note ? ` · ${esc(n.note)}` : ''}</span></div>
      <span class="nx-who">${n.who === 'both' ? `${whoAv('flash')}${whoAv('you')}` : whoAv(n.who)}<em>${WHO[n.who]}</em></span>
      <span class="nx-when">${esc(n.when)}</span>
      <span>${stChip(n)}</span>
      <span class="nx-open"><button class="btn sm" data-act="seoDrawer" data-arg="plan:${NEXT.indexOf(n)}" aria-label="Why and how: ${esc(n.what)}">Details</button></span>
    </div>`;
  const head = `<div class="nx nx-h has-open"><span>Work</span><span>Who</span><span>When</span><span>Status</span><span></span></div>`;
  const drafts = (D?.plan ?? []).filter((t: any) => t.draft && t.status !== 'dropped');
  const ask = drafts.length ? `<section class="card an-live au-ask">${icon('clock', 14)}<div class="grow"><b>${drafts.length} task${drafts.length > 1 ? 's' : ''} from the audit wait for your OK in Ready for you.</b> They show up here once you approve them.</div><a class="btn sm primary" href="#/ready/${esc(drafts[0].item_id)}">Open in Ready for you</a></section>` : '';
  if (!NEXT.length) return `${auditBar('plan')}${ask}${drafts.length ? '' : `<section class="card empty">${icon('check', 18)}<div><b>Nothing to do right now.</b> The last audit found nothing worth your time. Flash audits again on Sunday night.</div></section>`}`;

  // This week: what's due by Sunday.
  const wk = NEXT.filter((n) => n.week);
  const eow = endOfWeek(), mon = new Date(eow); mon.setDate(eow.getDate() - 6);
  const range = `${mon.getDate()} ${MON[mon.getMonth()]} – ${eow.getDate()} ${MON[eow.getMonth()]}`;
  // Phase 7: the weekly review's summary on top of the plan.
  const RV = D?.review;
  const reviewCard = RV?.status === 'done' && RV.output?.summary ? `<section class="card an-live">${icon('eye', 14)}<div class="grow"><b>This week’s review</b> <span class="muted sm-t">${esc(when(RV.ended_at))}</span><p class="sm-t">${esc(RV.output.summary)}</p>${RV.output.added?.length ? `<p class="muted sm-t">New: ${esc(RV.output.added.slice(0, 4).join(' · '))}${RV.output.added.length > 4 ? ` and ${RV.output.added.length - 4} more` : ''}</p>` : ''}</div></section>` : '';
  const week = `${reviewCard}<section><div class="sec-h"><h2>This week</h2><span class="muted sm-t">${esc(range)}${auditNote() ? ` · ${auditNote()}` : ''}</span></div>
      <div class="card nx-list">${head}${wk.map(row).join('') || `<p class="muted sm-t nx-none">Nothing due this week.</p>`}</div></section>`;

  // Up next: everything after this week, in the order it will happen. Finished work is in History, not here.
  const later = NEXT.filter((n) => !n.week);
  const pick = (n: any) => M.planWho === 'all' || (M.planWho === 'you' ? n.who !== 'flash' : n.who !== 'you');
  const counts = { all: later.length, flash: later.filter((n) => n.who !== 'you').length, you: later.filter((n) => n.who !== 'flash').length };
  const list = later.filter(pick), shown = list.slice(0, M.planShown), left = list.length - shown.length;
  const next = later.length ? `<section><div class="sec-h"><h2>Up next</h2>${filterChips('seoPlanWho', M.planWho, counts)}</div>
      <div class="card nx-list">${head}${shown.map(row).join('')}
        ${left ? `<button class="nx-more" data-act="seoPlanMore">Show ${Math.min(10, left)} more <span class="muted">· ${left} left</span></button>` : ''}</div></section>` : '';
  const note = `<p class="muted sm-t ch-note">Flash audits every Sunday night and adds new tasks from what it finds; a task closes by itself when its check passes. Last audit: ${esc(auditWhen())}.</p>`;
  return `${auditBar('plan')}${togetherNotice()}${scheduleNotice()}${ask}${week}${next}${note}`;
}

// What a piece of Game plan work is, step by step, in plain words. Built from the kind of work it is.
function planDetail(n: any): { kind: string; steps: [string, string][]; proof: string } {
  const w = n.what as string, you = n.who !== 'flash';
  const approve: [string, string] = ['you', 'You read it and approve it, or ask for changes'];
  const none: [string, string][] = [];
  const T = (kind: string, steps: [string, string][], proof: string) => ({ kind, steps, proof });
  if (/^Blog:|^LinkedIn article/.test(w)) return T('A new article', [
    ['flash', 'Looks at what buyers ask about this and what the pages that rank or get quoted say'],
    ['flash', 'Writes it answer-first: the answer in the opening lines, then the detail, with dated facts and prices'],
    ...(you ? [approve] : none),
    ['flash', 'Publishes it, links it from your related pages, and asks Google to index it'],
  ], 'Flash checks its position and the AI answers for this topic every week. Search usually reacts in about 2 weeks.');
  if (/^Page:|^Write a comparison page|^Make the Gifting page/.test(w)) return T('A page on your site', [
    ['flash', 'Studies the pages that win this question today and what they leave out'],
    ['flash', 'Drafts the page answer-first, with a clear comparison or list and honest facts'],
    ...(you ? [approve] : none),
    ['flash', 'Puts it live on your store and links it from the pages buyers already visit'],
  ], 'Flash re-asks the AI engines this question every week and tracks where the page ranks.');
  if (/^Pitch|^Re-check the 2 lists/.test(w)) return T('Getting you onto a list', [
    ['flash', 'Finds who edits the list and what they look for'],
    ['flash', 'Drafts a short, personal note with a reason to include you'],
    ['you', 'You send it from your own email, so it comes from the founder'],
    ['flash', 'Follows up after a week and re-checks the list after 3 weeks'],
  ], 'When you’re on the list, the AI engines that cite it start naming you too. Flash watches for that in the weekly check.');
  if (/^Free tool|^Add a Google Sheet/.test(w)) return T('A free tool', [
    ['flash', 'Builds a small, useful tool that answers the question directly'],
    ['flash', 'Tests it on phones and checks Google can read it'],
    ['flash', 'Publishes it and links it from your product pages'],
  ], 'Tools like this earn links and get quoted for “how do I” questions. Flash tracks visits to it and mentions in AI answers.');
  if (/^Win back/.test(w)) return T('Winning an AI answer back', [
    ['flash', 'Compares the answer that used to name you with today’s, and finds what the new source says that you don’t'],
    ['flash', 'Updates your page to answer that better, with fresh facts'],
    ['flash', 'Re-asks the question across the week to see if you’re back'],
  ], 'You’re back when ChatGPT names you in 4 or more of 7 runs again.');
  if (/^Approve/.test(w)) return T('Fixes waiting for you', [
    ['flash', 'Drafted the fixes and explained each one'],
    ['you', 'You open them in Ready for you and approve or change them'],
    ['flash', 'Puts them live on your store and checks the live page'],
  ], 'Flash re-checks the AI answers for this question the week after the fixes go live.');
  if (/^Record|^Ask 10 recent buyers|^Connect Bing/.test(w)) return T('Something only you can do', [
    ['flash', 'Gets everything ready: a short script, a message, or the steps'],
    ['you', 'You do it. It takes a few minutes'],
    ['flash', 'Picks it up from there and puts it to work'],
  ], 'Flash tells you in History when it’s live and what it changed.');
  if (/^Answer \d+ Quora/.test(w)) return T('Answers on a forum', [
    ['flash', 'Picks the questions AI engines quote from and drafts honest, helpful answers'],
    ['you', 'You post them from your own account'],
  ], 'Flash checks whether AI Mode starts quoting them in the weekly check.');
  if (/^Submit .*directories/i.test(w)) return T('Directory backlinks', [
    ['flash', 'Matches directories to your business and prepares today’s list'],
    ['you', 'You give the go-ahead in Ready for you (and decide on paid, badge, or login items)'],
    ['flash', 'Submits free listings in Chrome and tracks when backlinks go live'],
  ], 'Live listings and backlink status are tracked in SEO & AEO → Backlinks.');
  return T('A fix to your site', [
    ['flash', 'Works out the smallest change that solves it'],
    ...(you ? [approve] : none),
    ['flash', 'Makes the change on your store and checks the live page'],
  ], 'Flash re-runs the check that found it, so you know it’s fixed.');
}

// ---------------------------------------------------------------- Schedules and History
/** The schedules that really run for this site, from what's connected. */
function rtRows(): any[] {
  const real: any[] = [];
  const site = D?.site ?? {};
  const nextSunday = () => { const d = new Date(); d.setDate(d.getDate() + ((7 - d.getDay()) % 7)); d.setHours(20, 0, 0, 0); if (d < new Date()) d.setDate(d.getDate() + 7); return when(d.toISOString()); };
  if (site.url && site.source) real.push({ every: 'Weekly', what: 'Audit every page of your site', real: true,
    about: 'Reads every page in your sitemap the way Google and the AI engines do, asks the server as each bot, runs the checks, then adds new Game plan tasks and closes the ones that are fixed.',
    why: 'Sites change: a new page, a template edit, a host setting. A weekly read catches a shut door or a broken page within days, before it costs visits or AI answers.',
    when: D.running ? 'Running now' : nextSunday(), run: D.health && !D.running ? 'seoAudit' : '', last: D.health ? `${when(D.health.at)}: ${D.health.pass} of ${D.health.pass + D.health.warn + D.health.fail} checks pass` : 'Not run yet' });
  if (site.gsc_via === 'key' && site.gsc_property) real.push({ every: 'Daily', what: 'Pull your Google numbers from Search Console', real: true,
    about: 'Clicks, impressions, click rate and position for the last 90 days, plus your top searches and pages, by key.', why: 'This is what Analytics shows. Nightly, so a drop shows up the next morning.',
    when: 'Every night from 21:00', last: D.gsc?.totals?.at ? `${when(D.gsc.totals.at)}: ${fmt(D.gsc.totals.clicks ?? 0)} clicks in 28 days` : 'Not run yet' });
  if (site.gsc_via === 'chrome' && site.gsc_property) real.push({ every: 'Daily', what: 'Read Search Console in Chrome', real: true,
    about: 'Exports your Performance report in your own Chrome (7, 28 and 90 days) and updates Analytics: clicks, impressions and the Google Search chart.', why: 'Nightly, so Analytics shows the latest numbers each morning and a drop shows up the next day.',
    when: 'Every night from 21:00, after the AI check', last: D.gsc?.totals?.at ? `${when(D.gsc.totals.at)}: ${fmt(D.gsc.totals.clicks ?? 0)} clicks in 28 days` : 'Not run yet' });
  const K = D?.kw;
  if (site.url && site.source) real.push({ every: 'Monthly', what: 'Keyword research', real: true,
    about: 'Claude writes seed searches from Your business and your Search Console searches, Google autocomplete widens them, Flash reads the Google results for the top ones, then Claude picks your target searches and buyer questions. You can drop or add any.',
    why: `Once a month: new searches to target (first the ones Search Console already shows you for), targets that went nowhere retired, and up to ${D?.stage?.newPages ?? site.new_pages_month ?? 4} new pages (Setup → Settings${D?.stage ? `; your site is ${esc(D.stage.label)}` : ''}). The first one starts by itself after the first audit, once Your business says what you do.`,
    when: live(K?.research) ? 'Running now' : K?.research?.ended_at ? 'First Tuesday of the month' : D?.health ? 'Starts within 15 minutes' : 'After the first audit',
    run: K?.research?.ended_at && !live(K?.research) ? 'seoResearch' : '',
    last: K?.research?.ended_at ? `${when(K.research.ended_at)}: ${K.research.summary || K.research.error || ''}` : 'Not run yet' });
  if (K?.targets?.length) real.push({ every: 'Weekly', what: 'Watch your rankings', real: true,
    about: 'Every target search: the position Search Console reports for the last 7 days, and Google’s first page read logged out (slowly, like a person), with the page of yours that shows.',
    why: 'Rankings move slowly and wobble day to day. One reading a week shows the real direction, and whether the changes you approved are working.',
    when: live(K.rankRun) ? 'Running now' : 'Mondays from 10:00', last: K.rankRun?.ended_at ? `${when(K.rankRun.ended_at)}: ${K.rankRun.summary || K.rankRun.error || ''}` : 'Not run yet' });
  if (D?.trust) real.push({ every: 'Monthly', what: 'Trust review: who stands behind the site', real: true,
    about: 'Reads your home, About, Contact and legal pages and your most-visited pages the way Google’s quality raters do, looks your business up on Google and the app stores, and decides what needs work: bylines, dates, how comparisons were made, ended offers, numbers that disagree. What only you can give, it asks in Ready for you with its suggestion.',
    why: 'Google’s raters judge trust first, and AI engines prefer sources that show who is behind them. A made-up author or an unmarked “we’re #1” comparison does more harm than none.',
    when: live(D.trust.run) ? 'Running now' : D.trust.run ? 'First Sunday of the month from 12:00' : 'Next Sunday from 12:00, then the first Sunday of every month (the checks run every Sunday with the audit)',
    last: D.trust.run?.ended_at ? `${when(D.trust.run.ended_at)}: ${D.trust.run.summary || D.trust.run.error || ''}` : 'Not run yet' });
  if (K?.targets?.length) real.push({ every: 'Weekly', what: 'Review the week and plan the work', real: true,
    about: 'Reads every target search’s positions, clicks, who’s in the top 3, its brief, and how past changes did; then adds the week’s tasks (each with the fact it comes from), drops ones that no longer matter, and offers to undo changes that made things worse.',
    why: 'The plan follows the results: a page close to page 1 gets the push, a change that worked gets repeated, one that hurt gets undone.',
    when: 'Mondays from 11:00', last: D?.review?.ended_at ? `${when(D.review.ended_at)}: ${D.review.summary || D.review.error || ''}` : 'Not run yet' });
  if (K?.targets?.length) real.push({ every: 'Weekly', what: 'Study why the top pages rank', real: true,
    about: 'For about 5 target searches a week (oldest first, or where the top 3 changed): reads the pages Google ranks highest and yours, then writes a brief: what searchers want, what every top page has, why #1 is #1, what yours lacks, and what you can add that nobody has.',
    why: 'Every page change and new page starts from the brief, so Flash writes what is working for that search, not guesses.',
    when: 'Mondays, after the ranking watch', last: K.targets.some((k: any) => k.brief) ? `${K.targets.filter((k: any) => k.brief).length} of ${K.targets.length} searches have a brief` : 'Not run yet' });
  if (D?.gsc?.property) real.push({ every: 'Weekly', what: 'Watch Google’s indexing problems', real: true,
    about: D.gsc.via === 'key' ? 'Asks Google (URL Inspection) whether your target pages and most-clicked pages are indexed, and why not.' : 'Reads Search Console’s indexing report and matches Google’s URL lists to the Pages tab. Uses URL Inspection for priority pages missing from the lists.',
    why: 'A page Google doesn’t index can’t rank. A new problem, or one that grows, goes on the Game plan the same day.',
    when: live(D.indexing?.run) ? 'Running now' : 'Mondays from 09:00', run: live(D.indexing?.run) ? '' : 'seoIndexWatch',
    last: D.indexing?.totals?.at ? `${when(D.indexing.totals.at)}: ${D.indexing.issues.filter((i: any) => i.problem && i.pages).length} problems` : 'Not run yet' });
  if (K?.questions?.some((x: any) => !x.draft)) real.push({ every: 'Daily', what: 'Ask the AI engines your buyer questions', real: true,
    about: `Every approved buyer question, asked once on Google AI Overviews, AI Mode and ChatGPT, logged out, the same words each time. ${K.aiVia === 'debug_chrome' ? 'In debug Chrome (free), when it’s open.' : `By ${SRC[K.aiVia] ?? K.aiVia} key.`} Records whether you’re named, whether your site is cited, and who is instead.`,
    why: 'AI answers change from one ask to the next. A reading every day adds up to “named in 3 of 7” per engine, which is a number you can trust and watch move.',
    when: live(K.ai) ? 'Running now' : 'Every 3 days, from 19:00', last: K.ai?.ended_at ? `${when(K.ai.ended_at)}: ${K.ai.summary || K.ai.error || ''}` : 'Not run yet' });
  if (D?.backlinks?.setup?.ready) {
    const bl = D.backlinks, set = bl.settings ?? {}, cnt = bl.counts ?? {};
    real.push({ every: 'Daily', what: `Directory backlinks (${set.daily_limit || 3}/day)`, real: true,
      about: 'Matches startup directories to your business, asks for your go-ahead in Ready for you, submits free listings in Chrome, and surfaces paid/badge/login items for your decision.',
      why: 'Steady daily directory submissions build branded citations and foundational backlinks without spamming.',
      when: bl.running?.submit || bl.running?.qualify ? 'Running now' : set.paused ? 'Paused' : bl.batchItem?.status === 'ready' ? 'Waiting for your OK in Ready for you' : 'Daily batch in Ready for you',
      run: !set.paused && bl.batchItem?.status !== 'ready' ? 'seoBlPlanNow' : '',
      last: `${cnt.live ?? 0} live · ${cnt.submitted ?? 0} submitted · ${cnt.pending ?? 0} pending` });
  }
  return real;
}
function schedules() {
  const RT = rtRows(), real = RT;
  const row = (r: any) => `<div class="rt has-open">
          <b>${esc(r.what)}</b><span class="rt-next">${r.when === 'Running now' ? '<i class="live"></i>' : icon('clock', 13)}${esc(r.when)}</span>
          <span class="nx-open">${r.run ? `<button class="btn sm ghost" data-act="${r.run}" aria-label="Run now: ${esc(r.what)}">Run now</button>` : ''}<button class="btn sm" data-act="seoDrawer" data-arg="rt:${RT.indexOf(r)}" aria-label="What this is: ${esc(r.what)}">Details</button></span></div>`;
  const group = (list: any[]) => [...new Set(list.map((r) => r.every))].map((g) => `<div class="rt-g">${esc(g)}</div>${list.filter((r) => r.every === g).map(row).join('')}`).join('');
  return `<section><div class="sec-h"><h2>Schedules</h2><span class="muted sm-t">Work Flash runs on its own, on a fixed rhythm</span></div>
      ${real.length ? `<div class="card nx-list">${group(real)}</div>` : `<section class="card an-live sample">${icon('eye', 14)}<div>Nothing runs on its own yet. Connect your website in <a href="#/ready">Ready for you</a> and the weekly audit starts here.</div></section>`}</section>`;
}

function history() {
  // Real: built on the server from the records (runs, approvals, answers, publishes): see lib/store.ts → history.
  const all: any[] = D?.history ?? [];
  if (!all.length) return `<section class="card empty">${icon('clock', 18)}<div><b>Nothing yet.</b> Everything Flash does and you decide in SEO & AEO shows up here, newest first.</div></section>`;
  const counts = { all: all.length, flash: all.filter((x) => x.who === 'flash').length, you: all.filter((x) => x.who === 'you').length };
  const shown = all.filter((x) => M.histWho === 'all' || x.who === M.histWho);
  const dayOf = (at: string) => { const d = new Date(at), t = new Date(); const y = new Date(t); y.setDate(t.getDate() - 1);
    const same = (x: Date) => x.toDateString() === d.toDateString();
    const label = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
    return same(t) ? `Today, ${label}` : same(y) ? `Yesterday, ${label}` : label; };
  const days: { day: string; items: any[] }[] = [];
  for (const x of shown) { const day = dayOf(x.at); const last = days[days.length - 1]; if (last?.day === day) last.items.push(x); else days.push({ day, items: [x] }); }
  const time = (at: string) => new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return `<section><div class="sec-h"><h2>Everything done so far</h2>${filterChips('seoHistWho', M.histWho, counts)}</div>
      ${days.map((d) => `<div class="hs-day">${esc(d.day)}</div><div class="card nx-list">${d.items.map((x: any) => `<div class="hs">
        <span class="hs-t">${time(x.at)}</span>${whoAv(x.who)}<div class="grow"><span class="hs-who">${WHO[x.who]}</span> ${esc(x.text)}</div>
        ${x.report ? `<a class="btn sm ghost" href="${esc(x.report)}">Report</a>` : ''}${x.undo ? `<button class="btn sm ghost" data-act="seoUndoFix" data-arg="${esc(x.undo)}">Undo</button>` : ''}</div>`).join('')}</div>`).join('')}
    </section>`;
}

// ---------------------------------------------------------------- Setup
const dots = `<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>`;
const kebab = (k: string, act: string, arg = '') => `<div class="kb">
    <button class="icon-btn" data-act="seoMenu" data-arg="${k}" aria-label="More options" aria-haspopup="menu" aria-expanded="${M.menu === k}">${dots}</button>
    ${M.menu === k ? `<div class="kb-menu" role="menu"><button role="menuitem" class="danger" data-act="${act}" data-arg="${esc(arg)}">Disconnect</button></div>` : ''}</div>`;
const meterLine = (b: { used: number; cap: number }) => { const p = Math.min(100, Math.round((b.used / b.cap) * 100));
  return `<div class="cn-meter"><div class="meter ${p >= 80 ? 'hot' : ''}"><i style="width:${p}%"></i></div><span>${money(b.used)} of ${money(b.cap)} limit this month</span></div>`; };

function setup(c: ViewCtx): string {
  const d = D ?? {}, site = d.site ?? {}, ck = site.checks ?? {};
  const grp = (id: string) => (d.setup ?? []).find((g: any) => g.id === id);
  const computer = grp('computer');
  const chromeCheck = computer?.steps.find((step: any) => step.id === 'claude_chrome');
  const go = (id: string, label: string, primary = true) => { const g = grp(id); return g?.task ? `<a class="btn sm ${primary ? 'primary' : ''}" href="#/task/${esc(g.task)}">${label}</a>` : ''; };
  const ok = `<span class="chip c-green">${icon('check', 12)} Connected</span>`;
  const warn = (t: string) => `<span class="chip c-yellow">${esc(t)}</span>`;
  const first = !(d.setup ?? []).some((g: any) => g.task)
    ? `<section class="card an-live sample">${icon('eye', 14)}<div><b>First, your business profile.</b> SEO & AEO’s setup tasks appear in <a href="#/ready">Ready for you</a> once Flash has read your website.</div></section>` : '';
  const T = site.gsc_totals ?? {};
  const line = (on: boolean, t: string, note: string) => `<div class="li-row">${on ? `<span class="ok">${icon('check', 14)}</span>` : '<span class="todo"></span>'}<div class="grow"><b>${esc(t)}</b><span>${esc(note)}</span></div></div>`;
  return `${first}<div class="two">
    <section class="card"><div class="sec-h"><h3>Google Search Console</h3>
        ${site.gsc_property ? `<div class="hd-r">${ok}${kebab('gsc', 'seoDisc', 'gsc')}</div>` : go('google', 'Connect')}</div>
      <div class="li-row">${svcLogo('gsc', 30)}<div class="grow"><b>${site.gsc_property ? esc(site.gsc_property.replace(/^sc-domain:/, '')) : 'Not connected'}</b>
        <span>${site.gsc_property ? `${site.gsc_via === 'key' ? 'By key, every day' : 'Read in Chrome'}${T.at ? noDataYet(T) ? ' · no searches yet' : ` · ${fmt(T.clicks ?? 0)} clicks in ${T.days ?? 28} days` : ''}${T.wider ? ` · totals and searches cover all of ${esc(String(T.wider).replace(/^sc-domain:/, ''))}` : ''}` : 'Without it, Analytics has no Google numbers'}</span></div></div></section>
    <section class="card"><div class="sec-h"><h3>Website</h3>
        ${site.source ? `<div class="hd-r">${ok}${kebab('site', 'seoDisc', 'site')}</div>` : go('website', site.url ? 'Continue' : 'Connect')}</div>
      <div class="li-row">${svcLogo(site.source === 'github' ? 'github' : 'site', 30) || `<span class="rv-av">${icon('globe', 14)}</span>`}<div class="grow"><b>${site.url ? esc(site.url.replace(/^https?:\/\//, '')) : 'Not connected'}${site.platform ? ` · ${esc(site.platform)}` : ''}${site.host ? ` on ${esc(site.host)}` : ''}</b>
        <span>${site.source ? `${site.source === 'folder' ? esc(site.folder) : `GitHub ${esc(site.repo)}`} · live branch ${esc(site.branch || 'main')} · <a href="#/tool/seo/pages">${d.pages?.count ?? 0} pages</a>` : 'Connect where its code is, so approved changes can go live'}</span></div></div>
      </section>
    <section class="card"><div class="sec-h"><h3>Google Keyword Planner</h3>
        ${ck.planner?.ok ? `<div class="hd-r">${ok}${kebab('kp', 'seoDisc', 'kp')}</div>` : go('google', 'Connect')}</div>
      <div class="li-row">${svcLogo('google', 30)}<div class="grow one-line"><b>${ck.planner?.ok ? `In Chrome${ck.planner.account ? ` · ${esc(ck.planner.account)}` : ''}` : 'Not connected'}</b><span>${ck.planner?.ok ? 'Monthly searches for each keyword, free' : esc(ck.planner?.note || 'Free inside Google Ads, read in your Chrome')}</span></div></div></section>
    <section class="card"><div class="sec-h"><h3>This computer</h3>${computer?.done ? `<div class="hd-r">${ok}</div>` : go('computer', 'Set up')}</div>
      ${line(!!chromeCheck?.done, 'Connected Chrome', chromeCheck?.note || 'Check Chrome in setup')}
      ${line(!!ck.debug_chrome?.ok, 'Debug Chrome (logged out)', ck.debug_chrome?.note || 'For asking Google and ChatGPT logged out')}
      ${ck.debug_chrome?.ok && ck.debug_chrome?.chatgpt && !ck.debug_chrome.chatgpt.ok ? warn('ChatGPT needs DataForSEO or treg') : ''}</section>
    </div>
    ${sourcesCard()}
    ${settingsSection(c)}`;
}

// ---------------------------------------------------------------- Setup → Settings
/** Below the connections on Setup: how Flash works for this site (publishing, new pages, the names in AI answers, who
 *  stands behind the site, directory outreach). */
function settingsSection(c: ViewCtx): string {
  const d = D ?? {}, site = d.site ?? {};
  const task = (d.setup ?? []).find((g: any) => g.id === 'website')?.task;
  const pub = site.publish === 'live' ? 'Approved changes go straight to the live site' : site.publish === 'pr' ? 'Each approved change is a pull request you merge' : 'Not chosen yet';
  return `<div class="st-head" id="sec-settings"><h2>Settings</h2></div>
  <div class="two">
    <section class="card"><div class="sec-h"><h3>Publishing</h3></div>
      ${site.source ? `<div class="li-row pub-set"><div class="grow"><b>How changes go live</b><span>${esc(pub)}</span></div>${task ? `<a class="btn sm" href="#/task/${esc(task)}">Change</a>` : ''}</div>`
        : `<p class="muted sm-t">Connect your website above first, so approved changes can go live.</p>`}
      ${site.source && site.publish ? `<div class="li-row pub-set"><div class="grow"><b>${D?.publish?.paused ? 'Publishing is paused' : 'Approved changes publish by themselves'}</b>
        <span>${D?.publish?.paused ? `${D.publish.waiting.length ? `${D.publish.waiting.length} approved change${D.publish.waiting.length > 1 ? 's wait' : ' waits'}` : 'Changes you approve wait'} until you resume` : 'Approving a fix is the go-ahead. Flash checks the live page after, and you can undo any change from History'}</span></div>
        <button class="btn sm${D?.publish?.paused ? ' primary' : ''}" data-act="${D?.publish?.paused ? 'seoPublishNow' : 'seoPublishPause'}">${D?.publish?.paused ? 'Resume' : 'Pause'}</button></div>
      <div class="li-row pub-set"><div class="grow"><b>When approved changes go out</b><span>${D?.publish?.every ? `Everything you approve within ${D.publish.every} minutes of the first goes out in one push, so your host deploys once. Each page keeps its own commit, so you can still undo one` : 'Each change goes out as soon as you approve it. Going together means fewer deploys on your host'}</span></div>
        <select class="inp" style="width:auto" data-change="seoTogether" aria-label="When approved changes go out"><option value="false"${D?.publish?.every ? '' : ' selected'}>Right away</option><option value="true"${D?.publish?.every ? ' selected' : ''}>Together, every 30 minutes</option></select></div>` : ''}    </section>
    <section class="card"><div class="sec-h"><h3>New pages and AI answers</h3></div>
      <div class="li-row pub-set"><div class="grow"><b>New pages a month</b>
        <span>The most new pages Flash starts in a month, so each one gets done well. A search that needs a page beyond this waits for next month.${D?.stage ? ` Auto follows your site’s stage: ${esc(D.stage.label)} (${esc(D.stage.why)}), ${D.stage.stage === 'starting' ? '10 a month' : '6 a month'}.` : ''}</span></div>
        <select class="inp" style="width:auto" data-change="seoNewPagesMonth" aria-label="New pages a month"><option value="auto"${site.new_pages_month == null ? ' selected' : ''}>Auto${D?.stage && site.new_pages_month == null ? ` (${D.stage.newPages})` : ''}</option>${[0, 1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20].map((n) => `<option value="${n}"${site.new_pages_month != null && Number(site.new_pages_month) === n ? ' selected' : ''}>${n}</option>`).join('')}</select></div>
      <div class="li-row pub-set"><div class="grow"><b>Names Flash looks for in AI answers</b>
        ${M.editNames ? `<form class="kw-add" data-form="mod:seoBrandNames"><input class="inp" name="names" value="${esc((d.brand ?? []).join(', '))}" aria-label="Names, separated by commas" required><button class="btn sm primary">Save</button></form>`
          : `<span>${esc((d.brand ?? []).join(' · ') || 'None yet')}</span>`}</div>
        ${M.editNames ? '' : '<button class="btn sm" data-act="seoEditNames">Edit</button>'}</div>
    </section>
    ${trustCard()}
    ${backlinkSettingsCard(c)}
  </div>`;
}

// ---------------------------------------------------------------- data sources (Setup)
/** Where keyword, ranking and AI-answer data comes from, what's connected, and "Try a keyword" to see them side by side. */
function sourcesCard(): string {
  const d = D ?? {}, src = d.sources ?? {}, ck = d.site?.checks ?? {};
  const ok = `<span class="chip c-green">${icon('check', 12)} Connected</span>`;
  const rows: [string, string, boolean, string, string][] = [
    ['autocomplete', 'Google autocomplete', true, 'Free, always on', 'The real wording people type, for keyword ideas'],
    ['debug_chrome', 'Debug Chrome', !!src.debug_chrome, src.debug_chrome ? 'Free · running' : 'Free · not running', 'Google results, AI Overviews, AI Mode and ChatGPT, logged out, a few at a time'],
    ['planner', 'Keyword Planner in Chrome', !!ck.planner?.ok, ck.planner?.ok ? 'Free · works' : 'Free · not checked', 'Monthly searches as Google’s ranges (1K – 10K), read in your Chrome'],
    ['dataforseo', 'DataForSEO', !!src.dataforseo, src.dataforseo ? 'Paid, per call' : 'Paid · not connected', 'Exact volumes ($0.09 for up to 1,000 keywords), Google results, AI Mode and ChatGPT ($0.004 each); runs at night'],
    ['treg', 'treg', !!src.treg, src.treg ? 'Paid, per call' : 'Paid · not connected', 'The same DataForSEO data through your treg balance, plus other providers later'],
  ];
  const act = (id: string, on: boolean) => on ? (id === 'dataforseo' || id === 'treg' ? `<div class="hd-r">${ok}${kebab(id, 'seoDisc', id)}</div>` : ok)
    : id === 'dataforseo' || id === 'treg' ? `<button class="btn sm" data-act="connect" data-arg="${id}">Connect</button>`
    : id === 'debug_chrome' ? `<button class="btn sm" data-act="seoStartDebug">Start it</button>`
    : id === 'planner' ? `<a class="btn sm" href="#/ready">In Ready for you</a>` : '';
  const can = rows.filter((r) => r[2]);
  const C = d.compare, P = d.plannerRun;
  const busy = [C, P].filter((r: any) => r && (r.status === 'queued' || r.status === 'running'));
  return `<section class="card" id="sec-sources"><div class="sec-h"><h3>Data sources</h3><span class="muted sm-t">Free first; keys add exact numbers and night runs · market: ${esc(d.market ?? 'Worldwide')}</span></div>
      ${rows.map(([id, name, on, st, what]) => `<div class="li-row">${svcLogo(id === 'planner' || id === 'autocomplete' ? 'google' : id, 30) || `<span class="rv-av">${esc(name[0])}</span>`}<div class="grow"><b>${esc(name)} <span class="muted sm-t">· ${esc(st)}</span></b><span>${esc(what)}</span></div>${act(id, on)}</div>`).join('')}
    </section>
    <section class="card"><div class="sec-h"><h3>Try a keyword</h3><span class="muted sm-t">The same keyword from each source, side by side</span></div>
      <form class="ds-try" data-form="mod:seoCompare">
        <input class="inp" name="keyword" placeholder="e.g. seo agency in india" value="${esc(M.tryKw)}" aria-label="Keyword" required>
        <div class="ds-pick">${can.map(([id, name]) => `<label><input type="checkbox" name="src" value="${id}" ${M.trySrc.includes(id) || !M.trySrc.length ? 'checked' : ''}> ${esc(name)}</label>`).join('')}
          <label class="muted"><input type="checkbox" name="ai" ${M.tryAi ? 'checked' : ''}> Also ask AI Mode and ChatGPT</label></div>
        <button class="btn primary sm" ${busy.length ? 'disabled' : ''}>Compare</button>
      </form>
      ${busy.map((r: any) => h.runCard({ run: r.id, kind: 'seo', title: r === P ? 'Reading Keyword Planner' : 'Comparing data sources' })).join('')}
      ${compareTable(C, P)}
    </section>`;
}
function compareTable(C: any, P: any): string {
  const o = C?.status === 'done' ? C.output : null, p = P?.status === 'done' ? P.output : null;
  if (!o && !p) return C?.status === 'failed' ? `<p class="sm-t muted">${icon('alert', 12)} ${esc(C.error)}</p>` : '';
  const S2 = { ...(o?.sources ?? {}) } as Record<string, any>;
  if (p?.rows?.length && (!o || p.rows[0]?.keyword === o.keyword)) S2.planner = { volume: p.rows[0] };
  const names: Record<string, string> = { autocomplete: 'Autocomplete', debug_chrome: 'Debug Chrome', planner: 'Keyword Planner', dataforseo: 'DataForSEO', treg: 'treg' };
  const cols = Object.keys(S2);
  const cell = (v: any, f: (v: any) => string) => v?.skipped ? `<span class="muted">${esc(v.skipped)}</span>` : v?.error ? `<span class="muted">${icon('alert', 11)} ${esc(v.error)}</span>` : f(v);
  const vol = (v: any) => v?.volume ? (v.volume.range ? esc(v.volume.range) : v.volume.volume != null ? fmt(v.volume.volume) : '–') : '<span class="muted">–</span>';
  const list = (a: string[] = []) => a.length ? `<ol class="ds-ol">${a.slice(0, 8).map((x) => `<li>${esc(x)}</li>`).join('')}</ol>` : '<span class="muted">–</span>';
  const ai = (a: any) => !a ? '<span class="muted">–</span>' : a.error ? `<span class="muted">${esc(a.error)}</span>` : `${a.named ? '<span class="chip c-green">Named</span>' : '<span class="chip c-gray">Not named</span>'} ${a.cited ? '<span class="chip c-green">Cited</span>' : ''}<p class="sm-t ds-ai">${esc((a.text || '').slice(0, 220))}${(a.text || '').length > 220 ? '…' : ''}</p>`;
  const row = (label: string, f: (v: any) => string) => `<tr><th>${label}</th>${cols.map((c) => `<td>${cell(S2[c], f)}</td>`).join('')}</tr>`;
  const anyAi = cols.some((c) => S2[c]?.ai_mode || S2[c]?.chatgpt);
  return `<div class="ds-res"><p class="sm-t muted">“${esc(o?.keyword ?? p?.rows?.[0]?.keyword ?? '')}” · ${esc(o?.market ?? p?.market ?? '')}${o?.cost ? ` · cost $${o.cost}` : ''} · ${esc(when(C?.ended_at ?? P?.ended_at))}</p>
    <div class="an-scroll"><table class="tbl ds-tbl"><thead><tr><th></th>${cols.map((c) => `<th>${esc(names[c] ?? c)}</th>`).join('')}</tr></thead><tbody>
      ${row('Monthly searches', vol)}
      ${row('Ideas', (v) => list(v?.ideas))}
      ${row('Google top 10', (v) => v?.serp ? `<ol class="ds-ol">${v.serp.slice(0, 10).map((r: any) => `<li>${esc(r.domain)}</li>`).join('')}</ol>` : '<span class="muted">–</span>')}
      ${row('Your position', (v) => v?.serp ? (v.yours ? `<b>${v.yours}</b>` : 'Not in the top 20') : '<span class="muted">–</span>')}
      ${row('AI Overview', (v) => v?.serp ? (v.ai_overview ? ai(v.ai_overview) : 'None shown') : '<span class="muted">–</span>')}
      ${anyAi ? row('AI Mode', (v) => ai(v?.ai_mode)) + row('ChatGPT', (v) => ai(v?.chatgpt)) : ''}
    </tbody></table></div></div>`;
}

// ---------------------------------------------------------------- Keywords
const ENG: [string, string][] = [['ai_overview', 'AI Overview'], ['ai_mode', 'AI Mode'], ['chatgpt', 'ChatGPT']];
const QKIND: Record<string, string> = { comparison: 'Comparison', problem: 'Problem', category: 'Category', brand: 'By name' };
const SRC: Record<string, string> = { dataforseo: 'DataForSEO', treg: 'treg', planner: 'Keyword Planner', gsc: 'Search Console', autocomplete: 'autocomplete', debug_chrome: 'debug Chrome' };
const live = (r: any) => r && (r.status === 'queued' || r.status === 'running');
const volOf = (k: any) => k.vol_range ? esc(k.vol_range) : k.volume != null ? fmt(k.volume) : '<span class="muted">not checked</span>';
const volSrc = (k: any) => k.source ? `${SRC[k.source] ?? esc(k.source)}${k.fetched_at ? `, ${new Date(k.fetched_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` : ''}` : '';

/** Monthly searches for the targets: by key (one call, ~$0.09) or in Keyword Planner (free, Claude types them). */
function volumesBar(K: any): string {
  const src = D?.sources ?? {}, ck = D?.site?.checks ?? {};
  const busy = live(K.volumes) || live(K.planner);
  const unchecked = K.targets.filter((k: any) => k.volume == null && !k.vol_range).length;
  if (!K.targets.length) return '';
  const paid = src.dataforseo || src.treg;
  // Ranges from Keyword Planner (1.14.0): said once, so they don't look like something's wrong.
  const ranges = K.targets.some((k: any) => k.vol_range) ? `<span data-hint="${esc(RANGES_NOTE)}">Ranges like 1K – 10K are normal while no ads run.</span>` : '';
  return `<div class="kw-bar muted sm-t">${unchecked ? `${unchecked} of ${K.targets.length} without monthly searches.` : 'Every target has monthly searches.'} ${ranges}
    ${paid ? `<button class="btn sm" data-act="seoVolumes" data-arg="key" ${busy ? 'disabled' : ''}>Get them by key (~$0.09)</button>` : ''}
    ${ck.planner?.ok ? `<button class="btn sm" data-act="seoVolumes" data-arg="planner" ${busy ? 'disabled' : ''}>Read them in Keyword Planner (free)</button>` : paid ? '' : '<a href="#/tool/seo/setup">Connect a source on Setup</a>'}</div>
    ${live(K.volumes) ? h.runCard({ run: K.volumes.id, kind: 'seo', title: 'Getting search volumes' }) : ''}${live(K.planner) ? h.runCard({ run: K.planner.id, kind: 'seo', title: 'Reading Keyword Planner' }) : ''}`;
}
/** Ranking watch: the latest weekly position (Google read logged out, else Search Console), its change from the week
 *  before, and every week in the hint. Empty until the first weekly reading. */
function rankCell(k: any): string {
  const R = k.ranks;
  if (!R) return '';
  const src = R.google?.length ? 'google' : R.gsc?.length ? 'gsc' : '';
  if (!src) return '';
  const w: any[] = R[src], now = w[w.length - 1], before = w.length > 1 ? w[w.length - 2] : null;
  const pos = now.position == null ? null : Math.round(now.position);
  const d = before && before.position != null && pos != null ? Math.round(before.position) - pos : null;
  const move = before == null ? '' : before.position == null && pos != null ? ' <span class="c-green-t">new</span>'
    : pos == null && before.position != null ? ' <span class="c-red-t">out</span>' : d ? ` <span class="${d > 0 ? 'c-green-t' : 'c-red-t'}">${d > 0 ? '▲' : '▼'}${Math.abs(d)}</span>` : '';
  const day = (s: string) => new Date(`${s}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const tip = [`${src === 'google' ? 'Google, read logged out' : 'Search Console, average position'}, week by week:`,
    ...w.map((x) => `${day(x.week)}: ${x.position == null ? (src === 'google' ? 'not in top 20' : 'no impressions') : Math.round(x.position)}${x.url ? ` (${x.url.replace(/^https?:\/\/[^/]+/, '') || '/'})` : ''}`),
    R.gsc?.length && src === 'google' ? `Search Console: ${R.gsc[R.gsc.length - 1].position == null ? 'no impressions' : Math.round(R.gsc[R.gsc.length - 1].position)}` : ''].filter(Boolean).join('\n');
  return `<span data-hint="${esc(tip)}"><b>${pos == null ? '–' : pos}</b>${move}<span class="muted sm-t">${pos == null ? (src === 'google' ? 'not in top 20' : 'no impressions') : src === 'google' ? 'Google' : 'Search Console'} · week of ${day(now.week)}</span></span>`;
}

/** One cell of the questions table: "named 3 of 7" for an engine, with who it cited most. */
function engCell(e: any): string {
  if (!e?.runs) return '<td class="kw-eng muted" data-hint="Not asked yet">–</td>';
  if (!e.grounded) return `<td class="kw-eng" data-hint="${e.answered ? 'Answered from memory, with no sources, so it doesn’t count' : `No answer in ${e.runs} tr${e.runs > 1 ? 'ies' : 'y'}`}"><span class="muted">${e.answered ? 'No sources' : 'No answer'}</span></td>`;
  const tip = [`${e.grounded} answer${e.grounded > 1 ? 's' : ''} with sources, of ${e.runs} tries (via ${SRC[e.via] ?? e.via})`, e.sources.length ? `Cited most: ${e.sources.map((s: any) => `${s.k} (${s.n})`).join(', ')}` : '', e.rivals.length ? `Competitors named: ${e.rivals.map((s: any) => `${s.k} (${s.n})`).join(', ')}` : ''].filter(Boolean).join('\n');
  const place = e.best ? ` · listed #${e.best}` : '';
  return `<td class="kw-eng" data-hint="${esc(tip)}${e.best ? `\nBest place in a list: #${e.best}` : ''}"><b class="${e.named ? 'kw-yes' : ''}">Named ${e.named} of ${e.grounded}</b><span class="muted sm-t">Cited ${e.cited}${place}</span></td>`;
}
function keywordsTab(): string {
  const K = D?.kw;
  const site = D?.site ?? {};
  if (!K || !site.url) return `<section class="card empty">${icon('target', 18)}<div><b>No keywords yet.</b> Connect your website in <a href="#/ready">Ready for you</a>, then run keyword research here.</div></section>`;
  const R = K.research, src = D.sources ?? {};
  const paid = src.dataforseo ? 'DataForSEO' : src.treg ? 'treg' : '';
  const how = `Claude writes seed searches from your business, Google autocomplete finds the real wording${paid ? `, ${paid} sizes them (about $0.10)` : ''}${src.debug_chrome || paid ? ', Google is read for the main ones' : ''}, then Claude picks your targets and buyer questions. You can drop or add any.`;
  const top = live(R) ? h.runCard({ run: R.id, kind: 'seo', title: 'Researching keywords' })
    : R?.status === 'done' ? '' // the date is in the Target searches heading; "Run now" on Schedules, the report in History
    : `<section class="card au-ask"><div class="grow"><b>Find what your buyers search</b><p class="sm-t muted">${esc(how)} About 10–20 minutes.${!paid && !src.debug_chrome ? ' Tip: start debug Chrome on Setup first, so Google gets read too.' : ''}</p>${R?.status === 'failed' ? `<p class="sm-t">${icon('alert', 12)} Last try: ${esc(R.error || 'failed')}</p>` : ''}</div><button class="btn primary sm" data-act="seoResearch">Run keyword research</button></section>`;
  const waiting = K.targets.some((k: any) => k.draft) || K.questions.some((x: any) => x.draft);
  const item = K.targets.find((k: any) => k.draft)?.item_id ?? K.questions.find((x: any) => x.draft)?.item_id;
  const ask = waiting ? `<section class="card au-ask">${icon('clock', 14)}<div class="grow"><b>Research proposed ${K.targets.filter((k: any) => k.draft).length} target searches and ${K.questions.filter((x: any) => x.draft).length} buyer questions. They wait for your OK in Ready for you.</b> They show up here once you approve them.</div><a class="btn sm primary" href="#/ready${item ? `/${esc(item)}` : ''}">Open in Ready for you</a></section>` : '';
  const T = K.targets.filter((k: any) => !k.draft), Qs = K.questions.filter((x: any) => !x.draft);

  const tRow = (k: any) => `<tr class="${k.draft ? 'kw-draft' : ''}"><td${k.why ? ` data-hint="${esc(k.why)}"` : ''}><b>${esc(k.keyword)}</b></td>
      <td data-hint="${esc(volSrc(k) || 'Not checked yet')}">${volOf(k)}</td>
      <td>${rankCell(k) || (k.gsc ? `<b>${Math.round(k.gsc.position)}</b><span class="muted sm-t">${fmt(k.gsc.clicks)} clicks</span>` : k.serp?.yours ? `<b>${k.serp.yours}</b><span class="muted sm-t">Google, read ${k.serp.at ? esc(new Date(k.serp.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })) : ''}</span>` : k.serp?.top ? '<span class="muted">Not in top 20</span>' : '<span class="muted">not checked</span>')}</td>
      <td>${k.page === 'new' ? '<span class="chip c-blue">New page</span>' : k.page ? `<code>${esc(k.page)}</code>` : '<span class="muted">–</span>'}</td>
      <td>${k.serp?.ai_overview ? (k.serp.ai_overview.shown ? `<span data-hint="${esc(`Cites: ${(k.serp.ai_overview.cited ?? []).join(', ') || 'no links'}`)}">${k.serp.ai_overview.named ? 'Names you' : 'Shown'}</span>` : '<span class="muted">None</span>') : '<span class="muted">–</span>'}</td>
      <td class="kw-act">${k.draft ? '' : `${k.brief ? `<button class="btn sm ghost" data-act="seoBrief" data-arg="${esc(k.keyword)}" aria-expanded="${M.briefOpen === k.keyword}">Why they rank</button>` : ''}${!k.page ? `<button class="btn sm ghost" data-act="seoNewPage" data-arg="${esc(k.keyword)}" aria-label="Write a new page for ${esc(k.keyword)}">Needs a new page</button>` : ''}<button class="btn sm ghost" data-act="seoKw" data-arg="idea|${esc(k.keyword)}" aria-label="Stop targeting ${esc(k.keyword)}">Drop</button>`}</td></tr>`;
  // The competitor brief under its search (phase 7): why the top pages rank and what ours should give.
  const bRow = (k: any) => {
    if (M.briefOpen !== k.keyword || !k.brief) return '';
    const b = k.brief.brief ?? {}, li = (xs: string[]) => (xs ?? []).length ? `<ul class="sm-t">${xs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="muted sm-t">–</p>';
    return `<tr class="kw-brief"><td colspan="6"><div class="pg-d">
      <p class="sm-t"><b>${esc(b.summary ?? '')}</b></p>
      <p class="sm-t"><span class="muted">What searchers want:</span> ${esc(b.intent ?? '')} <span class="chip">${esc(b.page_type ?? '')}</span></p>
      <div class="grid2"><div><b class="sm-t">Table stakes</b>${li(b.table_stakes)}</div><div><b class="sm-t">Our gaps</b>${li(b.gaps)}</div></div>
      <p class="sm-t"><span class="muted">Why #1 is #1:</span> ${esc(b.why_first ?? '')}</p>
      <div><b class="sm-t">What nobody has that we can add</b>${li(b.unique)}</div>
      ${b.cant_fix ? `<p class="sm-t"><span class="muted">What content can’t fix:</span> ${esc(b.cant_fix)}</p>` : ''}
      <p class="muted sm-t">Studied ${esc(when(k.brief.read_at))} · every draft for this search starts from it${k.brief.doc ? ` · <a href="#/research">full brief in Research</a>` : ''} · <button class="btn sm ghost" data-act="seoStudy" data-arg="${esc(k.keyword)}">Study again</button></p>
    </div></td></tr>`;
  };
  const targets = `<section class="card"><div class="sec-h"><h3>Target searches <span class="muted sm-t">${T.length}</span></h3><span class="muted sm-t">What we go after on Google, and the page meant to rank${R?.status === 'done' && R.ended_at ? ` · researched ${esc(when(R.ended_at))}` : ''}</span></div>
      ${T.length ? `<div class="an-scroll"><table class="tbl kw-tbl"><thead><tr><th>Search</th><th>Monthly searches</th><th>Your position</th><th>Page</th><th>AI Overview</th><th></th></tr></thead><tbody>${T.map((k: any) => tRow(k) + bRow(k)).join('')}</tbody></table></div>`
        : '<p class="muted sm-t">None yet. Research proposes them; you can also add your own.</p>'}
      ${volumesBar(K)}
      <form class="kw-add" data-form="mod:seoAddKw"><input class="inp" name="keyword" placeholder="Add a search, e.g. seo agency in bangalore" aria-label="Add a target search" required><button class="btn sm">Add</button></form></section>`;

  const A = K.ai, via = K.aiVia;
  // Where a buyer question came from (research since 1.3.0): the real search, with its numbers.
  const qFrom = (x: any) => { const f = x.source; if (!f?.search) return ''; const nums = [f.monthly != null ? `${Number(f.monthly).toLocaleString()} searches a month` : '', f.impressions ? `${f.impressions} Search Console impressions` : ''].filter(Boolean).join(' · '); const where = f.under ? `Google’s “People also ask” under “${esc(f.under)}”` : `From “${esc(f.search)}”${f.via === 'planner' ? ' (Keyword Planner)' : ''}`; return `<span class="muted sm-t" style="display:block">${where}${nums ? ` · ${nums}` : ''}</span>`; };
  const qRow = (x: any) => `<tr class="${x.draft ? 'kw-draft' : ''}"><td><b>${esc(x.question)}</b><span class="muted sm-t">${QKIND[x.kind] ?? esc(x.kind)}</span>${qFrom(x)}</td>
      ${ENG.map(([id]) => engCell(x.engines?.[id])).join('')}<td class="kw-act">${x.draft ? '' : `<button class="btn sm ghost" data-act="seoQ" data-arg="dropped|${x.id}" aria-label="Stop asking this question">Drop</button>`}</td></tr>`;
  const liveQs = K.questions.filter((x: any) => !x.draft).length;
  const qs = `<section class="card" id="sec-questions"><div class="sec-h"><h3>Buyer questions <span class="muted sm-t">${Qs.length}</span></h3><span class="muted sm-t">Asked logged out, the same words each time · last 28 days, each engine on its own</span></div>
      ${live(A) ? h.runCard({ run: A.id, kind: 'seo', title: 'Asking the AI engines' }) : ''}
      ${Qs.length ? `<div class="an-scroll"><table class="tbl kw-tbl"><thead><tr><th>Question</th>${ENG.map(([, n]) => `<th class="kw-eng">${n}</th>`).join('')}<th></th></tr></thead><tbody>${Qs.map(qRow).join('')}</tbody></table></div>`
        : '<p class="muted sm-t">None yet. Research proposes 10–15; you can also add your own.</p>'}
      <div class="kw-bar muted sm-t">${A?.status === 'done' ? `Last asked ${esc(when(A.ended_at))}: ${esc(A.summary)}.` : A?.status === 'failed' ? `${icon('alert', 12)} Last try: ${esc(A.error)}` : 'Not asked yet.'}
        ${liveQs ? `<button class="btn sm" data-act="seoAiCheck" ${live(A) ? 'disabled' : ''}>Ask the engines now</button> <span>${via === 'debug_chrome' ? `In debug Chrome, free, about ${Math.max(1, Math.round(liveQs * 3 * 0.45))} minutes` : `By ${SRC[via] ?? via}, about $${(liveQs * 3 * 0.004).toFixed(2)}`} · then every 3 days on its own</span>` : ''}</div>
      <p class="muted sm-t">“Named 2 of 5” = the answer named you in 2 of the 5 answers that came with sources. One answer is a first reading, not a measurement: AI answers change from one ask to the next.</p>
      <form class="kw-add" data-form="mod:seoAddQ"><input class="inp" name="question" placeholder="Add a question, e.g. best seo agency for startups in india" aria-label="Add a buyer question" required>
        <select class="inp kw-kind" name="kind" aria-label="Kind">${Object.entries(QKIND).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select><button class="btn sm">Add</button></form></section>`;

  const ideas = K.ideaCount ? `<section class="card"><div class="sec-h"><h3>Ideas <span class="muted sm-t">${K.ideaCount}</span></h3><span class="muted sm-t">Everything research found; make one a target</span></div>
      <div class="kw-ideas">${K.ideas.slice(0, M.kwIdeas).map((k: any) => `<div class="kw-idea"><span class="grow">${esc(k.keyword)}</span><span class="muted sm-t" data-hint="${esc(volSrc(k) || `Found via ${k.found_via || 'research'}; not sized`)}">${k.vol_range ? esc(k.vol_range) : k.volume != null ? fmt(k.volume) : '–'}</span><button class="btn sm ghost" data-act="seoKw" data-arg="target|${esc(k.keyword)}" aria-label="Make ${esc(k.keyword)} a target">Target</button></div>`).join('')}</div>
      ${K.ideas.length > M.kwIdeas ? `<button class="btn sm" data-act="seoKwMore">Show more</button>` : ''}</section>` : '';
  return `${top}${ask}${targets}${qs}${ideas}`;
}

/** A targets approval in Ready for you: the summary, each target with its numbers and why, then the questions. */
function targetsPreview(r: any, c: any): string {
  h = c.h; S = c.S; D = c.data ?? D;
  const T: any[] = r.targets ?? [], Q: any[] = r.questions ?? [];
  return `<p class="lead">${esc(r.summary || 'Flash researched what your buyers search and ask.')}</p>
    <div class="pl-sum muted sm-t">${icon('target', 13)} ${r.market ? `${esc(r.market)} · ` : ''}${r.volumes ? `monthly searches from ${esc(r.volumes)}` : 'monthly searches not checked yet'}${r.cost ? ` · research cost $${r.cost}` : ''}</div>
    <h4 class="pl-h4">Target searches</h4>
    <ol class="pl-list">${T.map((t) => `<li><div class="pl-h"><b>${esc(t.keyword)}</b><span class="pl-m">${t.volume != null ? `${fmt(t.volume)}/mo` : 'not checked'} · ${t.page === 'new' ? 'new page' : esc(t.page)} · ${t.score}/18</span></div>
      <p>${esc(t.why)}</p>${t.serp?.top ? `<span class="muted sm-t">Google top 3: ${t.serp.top.slice(0, 3).map((d: string) => esc(d)).join(', ')}${t.serp.yours ? ` · you at ${t.serp.yours}` : ''}</span>` : ''}</li>`).join('')}</ol>
    ${Q.length ? `<h4 class="pl-h4">Buyer questions for the AI engines</h4><ul class="kw-qlist">${Q.map((x) => `<li>${esc(x.question)} <span class="chip c-gray">${QKIND[x.kind] ?? esc(x.kind)}</span></li>`).join('')}</ul>` : ''}
    <p class="muted sm-t">${icon('check', 12)} Approving puts the targets on the Keywords tab and starts asking these questions on Google AI Overviews, AI Mode and ChatGPT every 3 days, logged out. Nothing on your site changes.</p>`;
}

/** Site-wide counts are available on demand. Individual results appear inside each page. */
function indexingDetails(): string {
  const I = D?.indexing;
  const connected = !!D?.gsc?.property;
  if (!connected && !I?.totals) return '';
  const t = I?.totals ?? {};
  const run = I?.run;
  const head = t.via === 'key' ? `${t.indexed ?? 0} of ${t.checked ?? 0} important pages indexed` : `${t.indexed ?? 0} pages indexed${t.notIndexed != null ? `, ${t.notIndexed} not` : ''}`;
  const row = (i: any) => {
    const ch = i.was == null ? '' : i.pages > i.was ? `<span class="c-red-t sm-t">▲ ${i.pages - i.was}${i.was === 0 ? ' new' : ''}</span>` : i.pages < i.was ? `<span class="c-green-t sm-t">▼ ${i.was - i.pages}</span>` : '';
    return `<div class="pg-iss"><span class="hl hl-${i.problem ? 'warn' : 'ok'}">${icon(i.problem ? 'alert' : 'check', 11)}</span><div><b>${esc(i.reason)} · ${i.pages} page${i.pages === 1 ? '' : 's'}</b> ${ch}
      <span>${i.problem ? '' : 'Expected exclusion. '}${i.source ? esc(i.source) : ''}</span></div></div>`;
  };
  return `<details class="pg-index-details"><summary>Indexing details</summary><div class="pg-index-report">
    ${I?.totals ? `<p class="muted sm-t">${esc(head)}${I.week ? ` · week of ${esc(I.week)}` : ''} · ${t.via === 'key' ? 'URL Inspection' : 'read in Chrome'}</p>
      ${I.issues.filter((i: any) => i.pages > 0).map(row).join('')}` : '<p class="muted sm-t">No indexing check yet.</p>'}
    ${live(run) ? h.runCard({ run: run.id, kind: 'seo', title: 'Checking Google indexing' }) : ''}
    ${run?.status === 'failed' && run.error ? `<p class="muted sm-t">${esc(run.error)}</p>` : ''}
    ${connected && !live(run) ? '<button class="btn sm" data-act="seoIndexWatch">Check indexing now</button>' : ''}
  </div></details>`;
}

/** Every page Flash found, the file behind it, and its last audit and Google indexing results. */
function pagesTab(): string {
  const P = D?.pages;
  if (!P?.count) return `<section class="card empty">${icon('globe', 18)}<div><b>No pages yet.</b> Connect your website in <a href="#/ready">Ready for you</a> and Flash lists every page here, with the file it comes from.</div></section>`;
  const site = D.site ?? {};
  const audited = !!D.health;
  const list: any[] = [...P.list].sort((a, b) => audited ? ((b.health?.fail ?? 0) * 100 + (b.health?.warn ?? 0)) - ((a.health?.fail ?? 0) * 100 + (a.health?.warn ?? 0)) || a.path.localeCompare(b.path) : 0);
  const shown = M.pagesAll ? list : list.filter((r) => !audited || M.pageFilter === 'all' || (r.health && (r.health.fail || r.health.warn)));
  const bad = list.filter((r) => r.health && (r.health.fail || r.health.warn)).length;
  const badge = (r: any) => !r.health ? '' : r.health.fail ? `<span class="chip c-red">${r.health.fail} to fix</span>` : r.health.warn ? `<span class="chip c-yellow">${r.health.warn} to watch</span>` : `<span class="chip c-green">All good</span>`;
  const googleIndex = (i: any) => {
    if (!i && !D?.gsc?.property) return '';
    const checked = D?.indexing?.totals?.at;
    return `<div class="pg-google sm-t"><b>Google indexing</b>
      <span>${i ? (i.indexed ? 'Indexed' : `Not indexed${i.reason && i.reason !== 'Not indexed' ? ` · ${esc(i.reason)}` : ''}`) : 'Not yet verified'}</span>
      ${i ? `<span class="muted">${i.source === 'inspection' ? 'URL Inspection' : 'Search Console report'}${checked ? ` · checked ${esc(when(checked))}` : ''}${i.lastCrawled ? ` · last crawled ${esc(i.lastCrawled)}` : ''}</span>` : ''}
    </div>`;
  };
  const row = (r: any) => {
    const open = M.pageOpen === r.path, f = r.facts ?? {};
    return `<div class="pg-row ${open ? 'open' : ''}"><button class="li-row pg-btn" data-act="seoPage" data-arg="${esc(r.path)}" aria-expanded="${open}">
        <div class="grow"><b>${esc(r.path)}</b>${r.change?.open && new Date(r.change.open) > new Date() ? ` <span class="chip sm-t" title="One change per page per month: the next one can go live from this day">Changed · next ${esc(new Date(r.change.open).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }))}</span>` : ''}<span>${r.title ? esc(r.title) : r.file ? `<code>${esc(r.file)}</code>` : 'No file found'}</span></div>${badge(r)}${icon('chevron', 13, open ? 'rot' : '')}</button>
      ${open ? `<div class="pg-d">
        <div class="pg-meta"><a href="${esc(r.url)}" target="_blank" rel="noopener">${icon('globe', 12)} Open the page</a>${r.file ? `<span><code>${esc(r.file)}</code></span>` : ''}${f.words != null ? `<span>${f.words} words</span>` : ''}${f.schema?.length ? `<span>${esc(f.schema.join(', '))}</span>` : ''}</div>
        ${googleIndex(r.indexing)}
        ${f.description ? `<p class="sm-t"><span class="muted">Description:</span> ${esc(f.description)}</p>` : ''}
        ${r.change ? (() => { const ch = r.change, d = (x: string) => new Date(x).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
          const V: Record<string, string> = { worked: 'it worked', worse: 'it made things worse', no_change: 'no change', too_little_data: 'too little data to tell', site_moved: 'the whole site moved, so it can’t be told apart', undone: 'undone' };
          return `<p class="sm-t"><span class="muted">${ch.newPage ? 'Published' : 'Last changed'}:</span> ${d(ch.live)}${ch.fields?.length ? ` (${esc(ch.fields.join(', '))})` : ''} · ${ch.verdict ? `Result: ${V[ch.verdict] ?? ch.verdict}` : `Result on ${d(ch.judge)}`}${ch.open && new Date(ch.open) > new Date() ? ` · <b>next change from ${d(ch.open)}</b>` : ''}</p>`; })() : ''}
        ${r.issues?.length ? r.issues.map((x: any) => `<div class="pg-iss"><span class="hl hl-${x.status === 'fail' ? 'bad' : 'warn'}">${icon('alert', 11)}</span><div><b>${esc(x.label)}</b><span>${esc(x.detail)}</span></div></div>`).join('') : audited ? `<p class="muted sm-t">${icon('check', 12)} Every check passes on this page.</p>` : ''}
      </div>` : ''}</div>`;
  };
  return `${auditBar('pages')}<section class="card"><div class="sec-h"><h3>${P.count} pages</h3><span class="muted sm-t">${P.mapped} matched to a file in ${site.source === 'github' ? esc(site.repo) : esc(site.folder)}${auditNote() ? ` · ${auditNote()}` : ''}</span></div>
    ${audited ? `<div class="mk-cats">${[['issues', `Need work <span class="muted">${bad}</span>`], ['all', `All <span class="muted">${list.length}</span>`]].map(([k, l]) => `<button class="mk-cat ${M.pageFilter === k ? 'on' : ''}" data-act="seoPageFilter" data-arg="${k}">${l}</button>`).join('')}</div>` : ''}
    ${indexingDetails()}
    <div class="pg-list">${shown.map(row).join('') || `<p class="muted sm-t">${icon('check', 12)} Every page passes every check.</p>`}</div>
    ${P.count > P.list.length ? `<p class="muted sm-t">Showing ${P.list.length} of ${P.count}.</p>` : ''}
    ${!audited ? `<p class="muted sm-t how">${icon('clock', 13)} Health for each page arrives with the audit; Google numbers per page once Search Console is connected.</p>` : ''}</section>`;
}

// Connect guides: each Connect button on Setup opens a Flash chat that walks you through it.
function guide(key: string): { name: string; intro: string; steps: string[] } {
  const G: Record<string, { name: string; intro: string; steps: string[] }> = {
    gsc: { name: 'Google Search Console', intro: 'Search Console is where your Google clicks, impressions and positions come from. Connecting it takes about 2 minutes:',
      steps: ['Click **Sign in with Google** and use the Google account that owns your site in Search Console', 'Allow FlashForward to **view** your Search Console data. It’s read-only, I can’t change anything there', `Pick the property for **${S?.business?.site || 'your site'}**`, 'No Search Console yet? Tell me and I’ll set it up with you. On Shopify, verifying your site is one tag I can add for you'] },
    kp: { name: 'Google Keyword Planner', intro: 'Keyword Planner tells me how many people search each keyword a month. It lives inside Google Ads, but you don’t need to run any ads:',
      steps: ['Click **Sign in with Google** and use the account you’d use for Google Ads', 'No Google Ads account? Create one at ads.google.com and choose **Switch to Expert Mode**, then **Create an account without a campaign**. It’s free', 'Allow FlashForward to **read Keyword Planner**. I never create ads or spend money there'] },
    'site:shopify': { name: 'Shopify', intro: 'With Shopify connected, the fixes you approve go live on your store directly:',
      steps: ['Click **Install on Shopify** and sign in to your store admin', 'Approve access to **products, pages, blog posts and theme text**. That’s what titles, descriptions and page fixes need', 'Nothing goes live without your approval in Ready for you'] },
    'site:wordpress': { name: 'WordPress', intro: 'WordPress lets me publish approved fixes with an application password, not your real password:',
      steps: ['In WordPress, go to **Users → Profile → Application Passwords**', 'Type **FlashForward** as the name and click **Add New Application Password**', 'Paste the password into the box I’ll show you, with your site address', 'You can revoke it any time from the same page'] },
    'site:wix': { name: 'Wix', intro: 'On Wix, I publish through an app you add to your site:',
      steps: ['Click **Add to Wix** and pick your site', 'Approve access to **site pages, SEO settings and blog**', 'Nothing goes live without your approval in Ready for you'] },
    'site:webflow': { name: 'Webflow', intro: 'On Webflow, I publish to your CMS with a site token:',
      steps: ['In Webflow, open **Site settings → Apps & integrations → API access**', 'Generate a token with **CMS** and **Pages** set to read and write', 'Paste the token into the box I’ll show you'] },
    'site:squarespace': { name: 'Squarespace', intro: 'Squarespace doesn’t let apps publish changes, so here’s how we’ll work:',
      steps: ['Tell me your site address so I can read your pages', 'For every fix you approve, I give you the exact text and where it goes', 'You paste it in, and I check the live page afterwards'] },
    'site:github': { name: 'GitHub', intro: 'If your site is built from code on GitHub, I send every fix as a pull request:',
      steps: ['Click **Install the GitHub app** and choose only your website’s repository', 'I open a pull request for each approved fix, with a preview link if you use Vercel or Netlify', 'You or your developer merge it. Nothing changes until you do'] },
    'site:other': { name: 'your website', intro: 'Whatever your site is built on, we can still work together:',
      steps: ['Tell me your site address so I can read your pages', 'Tell me what it’s built on. If there’s a way for me to publish, I’ll set it up', 'Otherwise I give you each change to paste in, page by page, and check the live page after'] },
  };
  if (G[key]) return G[key];
  const c = PAID.find((x) => x.id === key) ?? { name: key, what: 'more data' };
  return { name: c.name, intro: `${c.name} gives me ${c.what.toLowerCase()}. It’s a paid service, billed by ${c.name} on your own account:`,
    steps: [`Sign in at ${c.name}, or create an account. Most plans include API access`, 'Find **API key** in your account settings and copy it', 'Paste it into the key box in its setup task (Connectors shows them all), not into this chat', `I set a ${money(10)} monthly limit to start and ask you before I use it the first time`] };
}

// ---------------------------------------------------------------- the Details drawer
function drawer(): string {
  const d = M.drawer;
  if (!d) return '';
  let head = '', body = '';
  if (d.kind === 'plan') {
    const n: any = planRows()[d.i];
    if (!n) { M.drawer = null; return ''; }
    const det: { kind: string; steps: [string, string][]; proof: string } = { kind: KIND[n.kind] ?? 'A fix to your site', steps: n.steps?.length ? n.steps : planDetail(n).steps, proof: n.proof || planDetail(n).proof };
    head = `<div class="dr-chips">${stChip(n)}<span class="chip c-gray">${esc(det.kind)}</span>${n.impact ? `<span class="chip c-gray">${esc(n.impact)} impact</span>` : ''}</div><h2 id="dr-t">${esc(n.what)}</h2>
      <div class="dr-meta"><span>${n.who === 'both' ? `${whoAv('flash')}${whoAv('you')}` : whoAv(n.who)} ${WHO[n.who]}</span><span>${icon('clock', 13)} ${esc(n.when)}</span></div>`;
    body = `<section><h4>Why we’re doing this</h4><p>${esc(n.why)}.</p>${n.note ? `<p class="muted">${esc(n.note)}.</p>` : ''}</section>
      <section><h4>What we’re doing</h4><ol class="dr-steps">${det.steps.map(([who, t]: [string, string]) => `<li><span class="dr-who">${whoAv(who)}</span><span>${esc(t)}</span></li>`).join('')}</ol></section>
      <section><h4>How we’ll know it worked</h4><p>${esc(det.proof)}</p></section>
      ${n.pages?.length ? `<section><h4>Pages</h4><div class="dr-pages">${n.pages.slice(0, 20).map((p: string) => `<code>${esc(p)}</code>`).join(' ')}${n.pages.length > 20 ? ` <span class="muted">and ${n.pages.length - 20} more</span>` : ''}</div></section>` : ''}
      ${n.link ? `<a class="btn" href="#/ready">Open Ready for you ${icon('chevron', 13)}</a>` : ''}
      ${n.draft ? `<a class="btn primary" href="#/ready/${esc(n.item)}">Approve the plan in Ready for you ${icon('chevron', 13)}</a>` : ''}
      ${!n.draft && !n.done ? `<div class="dr-acts">${n.st === 'todo' && n.who !== 'you' ? `<button class="btn sm primary" data-act="seoStartTask" data-arg="${n.id}">Start now</button>` : ''}${n.st === 'you' ? `<a class="btn sm primary" href="#/ready">Open Ready for you</a>` : ''}<button class="btn sm" data-act="seoTaskStatus" data-arg="${n.id}:done">Mark done</button><button class="btn sm" data-act="seoTaskStatus" data-arg="${n.id}:dropped">Drop it</button></div>` : ''}`;
  } else {
    const r: any = rtRows()[d.i];
    if (!r) { M.drawer = null; return ''; }
    head = `<div class="dr-chips"><span class="chip c-blue">${esc(r.every)}</span></div><h2 id="dr-t">${esc(r.what)}</h2>
      <div class="dr-meta"><span>${whoAv('flash')} Flash, on its own</span><span>${r.when === 'Running now' ? '<i class="live"></i>' : icon('clock', 13)} ${r.when === 'Running now' ? 'Running now' : `Next: ${esc(r.when)}`}</span></div>`;
    body = `<section><h4>What it does</h4><p>${esc(r.about)}</p></section>
      <section><h4>Why it matters</h4><p>${esc(r.why)}</p></section>
      <section><h4>Last run</h4><p>${esc(r.last)}</p></section>`;
  }
  return `<div class="dr-back" data-act="seoDrawerClose"></div>
    <aside class="drawer" role="dialog" aria-modal="true" aria-labelledby="dr-t">
      <div class="dr-h"><div class="grow">${head}</div><button class="icon-btn" data-act="seoDrawerClose" aria-label="Close">${icon('x', 14)}</button></div>
      <div class="dr-b">${body}</div>
      <div class="dr-f"><button class="btn primary" data-act="seoAsk">${mark(16)} Ask Flash about this</button><span class="muted sm-t">Flash already knows this item, so you can just ask.</span></div>
    </aside>`;
}

// ---------------------------------------------------------------- the plan in Ready for you
/** A Game plan approval: what the audit found, then each task with its date, who, and why. */
/** A page fix in Ready for you: each change as Now → After; a new page shows its file and the whole draft, scrollable;
 *  a change to a shared file says which other pages it changes. */
function fixPreview(r: any, c: any): string {
  h = c.h; S = c.S; D = c.data ?? D; // Ready for you can be opened before the SEO tab ever rendered
  const ed = c.S?.editing;
  return `<p class="lead">${esc(r.summary ?? '')}</p>
    <div class="page-url">${icon('globe', 13)} ${esc(c.S?.business?.site ?? '')}${esc(r.page ?? '')}${r.also?.length ? ` <span class="muted sm-t">· also changes ${esc(r.also.join(', '))}</span>` : ''}</div>
    <div class="changes">${(r.changes ?? []).map((ch: any, i: number) => ch.create
      ? `<div class="change"><div class="ch-f">New page</div><div class="ch-b"><span>File</span><code>${esc(ch.file)}</code> <span class="muted sm-t">(new)</span></div>
          <div class="ch-a"><span>The page</span>${ed ? `<textarea class="ta" id="edit-c${i}" rows="16">${esc(ch.after)}</textarea>` : `<pre class="np-pre">${esc(ch.after)}</pre>`}</div></div>`
      : `<div class="change"><div class="ch-f">${esc(ch.field)}${ch.file ? ` <span class="muted sm-t">${esc(ch.file)}</span>` : ''}</div>
          <div class="ch-b"><span>Now</span>${esc(ch.before)}</div>
          <div class="ch-a"><span>After</span>${ed ? `<textarea class="ta" id="edit-c${i}" rows="2">${esc(ch.after)}</textarea>` : esc(ch.after)}</div></div>`).join('')}</div>`;
}

// ---------------------------------------------------------------- a page's changes as they read (Ready for you drawer)
const FIELD_NAME: Record<string, string> = { Title: 'The title in Google results', Description: 'The text under the title in Google', Opening: 'The first lines of the page',
  Text: 'Text on the page', Questions: 'Hidden FAQ labels for Google and AI', 'Image text': 'Image descriptions', 'New page': 'The new page' };
/** One paragraph: unchanged words plain, removed struck out, added marked; long unchanged runs fold into "…". */
function wordDiff(a: string, b: string): string {
  const A = a.split(' '), B = b.split(' ');
  if (A.length * B.length > 400_000) return `<del>${esc(a)}</del> <ins>${esc(b)}</ins>`; // too long to compare word by word
  const n = A.length, m = B.length, C = 7;
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const ops: { t: string; w: string[] }[] = [];
  const push = (t: string, w: string) => { const l = ops[ops.length - 1]; if (l && l.t === t) l.w.push(w); else ops.push({ t, w: [w] }); };
  let i = 0, j = 0;
  while (i < n && j < m) { if (A[i] === B[j]) { push('=', A[i]); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) push('-', A[i++]); else push('+', B[j++]); }
  while (i < n) push('-', A[i++]);
  while (j < m) push('+', B[j++]);
  return ops.map((o, k) => {
    if (o.t === '-') return `<del>${esc(o.w.join(' '))}</del>`;
    if (o.t === '+') return `<ins>${esc(o.w.join(' '))}</ins>`;
    if (o.w.length <= 2 * C) return esc(o.w.join(' '));
    return `${k === 0 ? '' : esc(o.w.slice(0, C).join(' '))} <span class="ell">…</span> ${k === ops.length - 1 ? '' : esc(o.w.slice(-C).join(' '))}`;
  }).join(' ');
}
/** Ready for you's drawer: one page's changes, each as it will read with only the changed words marked, the code behind
 *  closed rows with the pictures (page-preview.ts); editing shows the new text to change. */
function fixPage(r: any, c: any): string {
  h = c.h; S = c.S; D = c.data ?? D;
  const ed = c.S?.editing;
  const also = r.also?.length ? `<p class="muted sm-t">This text is shared, so it also changes ${esc(r.also.join(', '))}.</p>` : '';
  const list: any[] = r.changes ?? [], fresh = list.filter((ch) => ch.create), old = list.filter((ch) => !ch.create);
  const what = (ch: any) => `<div class="fx-w"><b>${esc(FIELD_NAME[ch.field] ?? ch.field)}</b>${ch.why ? ` · ${esc(ch.why)}` : ''}</div>`;
  if (ed) return also + list.map((ch, i) => `<div class="fx-c">${what(ch)}<textarea class="ta" id="edit-c${i}" rows="${ch.create ? 16 : 4}">${esc(ch.after)}</textarea></div>`).join('');
  const words = list.map((ch) => {
    if (ch.create) return ch.why ? `<div class="fx-c">${what(ch)}</div>` : '';
    const a = readable(ch.before), b = readable(ch.after);
    return `<div class="fx-c">${what(ch)}${(a || b) && a !== b ? `<div class="fx-r">${wordDiff(a, b)}</div>` : '<div class="fx-h">Visitors see no change. This is code that Google and AI read.</div>'}</div>`;
  }).join('');
  // The rest is there when it's wanted: a new page's whole text, and the code of every change.
  const pre = (t: string) => `<pre>${esc(t)}</pre>`;
  const md = fresh.filter((ch) => /\.mdx?$/i.test(ch.file ?? ''));
  const rows: [string, string, string, string][] = [];
  if (md.length && !hasText(r)) rows.push(['text', 'Full text', '', md.map((ch) => `<div class="pv-text">${h.md(String(ch.after).replace(/^---\n[\s\S]*?\n---\n/, ''))}</div>`).join('')]);
  if (list.length) rows.push(['code', 'Code', esc([...new Set(list.map((ch) => ch.file).filter(Boolean))].slice(0, 2).join(', ')), `<div class="fx-code">${fresh.map((ch) => pre(`${ch.file} (new file)\n\n${ch.after}`)).join('')}${old.map((ch) => pre(`${ch.file ? `${ch.file}\n\n` : ''}Now:\n${ch.before}\n\nAfter:\n${ch.after}`)).join('')}</div>`]);
  return previewTop(r, c) + also + words + previewRows(r, c, rows);
}

function planPreview(r: any, c: any): string {
  h = c.h; S = c.S; D = c.data ?? D;
  const n = r.checks ?? {};
  const tasks: any[] = r.tasks ?? [];
  return `<p class="lead">${esc(r.summary || 'Flash audited your site and drafted these tasks.')}</p>
    <div class="pl-sum muted sm-t">${icon('globe', 13)} ${r.pages} pages · ${n.pass ?? 0} checks pass · ${n.warn ?? 0} to watch · ${n.fail ?? 0} to fix</div>
    <ol class="pl-list">${tasks.map((t) => `<li><div class="pl-h"><b>${esc(t.title)}</b><span class="pl-m">${t.who === 'both' ? `${whoAv('flash')}${whoAv('you')}` : whoAv(t.who)} ${t.due ? esc(dayName(t.due)) : ''} · ${esc(t.impact)} impact</span></div>
      <p>${esc(t.why)}</p>${t.pages?.length ? `<span class="muted sm-t">${t.pages.length} page${t.pages.length > 1 ? 's' : ''}: ${t.pages.slice(0, 4).map((p: string) => esc(p)).join(', ')}${t.pages.length > 4 ? '…' : ''}</span>` : ''}</li>`).join('')}</ol>
    <p class="muted sm-t">${icon('check', 12)} Approving the plan puts these tasks on your Game plan. Nothing on your site changes yet: each change comes back here for your OK first.</p>`;
}

// ---------------------------------------------------------------- page and actions
function view(c: ViewCtx): string {
  h = c.h; S = c.S; D = c.data ?? null;
  const body = c.tab === 'analytics' ? analyticsTab() : c.tab === 'plan' ? plan() : c.tab === 'pages' ? pagesTab() : c.tab === 'keywords' ? keywordsTab() : c.tab === 'backlinks' ? backlinksTab(c) : c.tab === 'schedules' ? schedules() : c.tab === 'history' ? history() : c.tab === 'setup' ? setup(c) : introOverview();
  return body + (c.tab === 'plan' || c.tab === 'schedules' ? drawer() : '');
}

const short = (t: string) => (t.length > 34 ? `${t.slice(0, 32).trim()}…` : t);
const setView = (v: string) => { M.view = v; try { localStorage.setItem('ff-seo-view', v); } catch { /* private mode */ } };

register('seo', {
  view,
  flows: { ...setupFlows, ...taskFlows, ...backlinkFlows },
  cards: setupCards,
  previews: { plan: planPreview, targets: targetsPreview, fix: fixPreview, fixPage, ...backlinkPreviews },
  actions: {
    ...setupActions,
    ...backlinkActions,
    ...previewActions(() => h),
    seoView: (a) => { setView(a); render(); },
    seoOvPillar: (a) => { M.ovPillar = a; render(); },
    seoAudit: async () => {
      try { const r = await h.call('seo', 'audit', {}); h.toast('Auditing your site. It takes about 5 minutes.', 'clock'); await h.refresh(); render(); h.watchRun(r.run, async () => { await h.refresh(); render(); }); }
      catch (e: any) { h.toast(e.message, 'alert'); }
    },
    seoIndexWatch: async () => {
      try {
        const r = await h.runStep('seo', 'index_watch');
        h.toast('Checking Google indexing…', 'clock');
        await h.refresh(); render();
        h.watchRun(r.run, async (result: any) => {
          await h.refresh(); render();
          if (result?.status === 'failed') h.toast(h.esc(result.error || 'The indexing check failed.'), 'alert');
        });
      } catch (e: any) { h.toast(h.esc(e.message), 'alert'); }
    },
    seoStartTask: async (a) => {
      try {
        const r = await h.call('seo', 'startTask', { id: +a });
        M.drawer = null; await h.refresh(); render();
        h.toast(r?.batch ? 'Today’s directory batch is ready in Ready for you.' : 'Flash is on it.', 'check');
        if (r?.run) h.watchRun(r.run, async () => { await h.refresh(); render(); });
      }
      catch (e: any) { h.toast(e.message, 'alert'); }
    },
    seoTaskStatus: async (a) => {
      const [id, status] = a.split(':');
      try { await h.call('seo', 'taskStatus', { id: +id, status }); M.drawer = null; await h.refresh(); render(); h.toast(status === 'done' ? 'Marked done. It’s in History now.' : status === 'dropped' ? 'Dropped from the plan. It’s in History now.' : 'Started.', 'check'); }
      catch (e: any) { h.toast(e.message, 'alert'); }
    },
    seoPage: (a) => { M.pageOpen = M.pageOpen === a ? '' : a; render(); },
    seoBrief: (a) => { M.briefOpen = M.briefOpen === a ? '' : a; render(); },
    seoStudy: async (a) => {
      try { const r = await h.runStep('seo', 'serp_study', { keyword: a }); h.toast(`Studying why the top pages rank for “${esc(a)}”…`, 'clock'); h.watchRun(r.run, async () => { await h.refresh(); render(); }); }
      catch (e: any) { h.toast(h.esc(e.message), 'alert'); }
    },
    seoStartDebug: async () => {
      try { const r = await h.runStep('seo', 'debug_chrome'); h.toast('Starting debug Chrome…', 'clock'); h.watchRun(r.run, async () => { await h.refresh(); render(); }); }
      catch (e: any) { h.toast(e.message, 'alert'); }
    },
    seoCompare: async (_a, el) => {
      const f = el as HTMLFormElement;
      M.tryKw = (f.elements.namedItem('keyword') as HTMLInputElement).value.trim();
      M.trySrc = [...f.querySelectorAll('input[name=src]:checked')].map((x) => (x as HTMLInputElement).value);
      M.tryAi = !!(f.elements.namedItem('ai') as HTMLInputElement)?.checked;
      if (!M.tryKw || !M.trySrc.length) { h.toast('Type a keyword and pick at least one source.', 'alert'); return; }
      try {
        const r = await h.call('seo', 'compare', { keyword: M.tryKw, sources: M.trySrc, ai: M.tryAi });
        await h.refresh(); render();
        for (const id of Object.values(r.runs ?? {}) as number[]) h.watchRun(id, async () => { await h.refresh(); render(); });
      } catch (e: any) { h.toast(e.message, 'alert'); }
    },
    seoPageFilter: (a) => { M.pageFilter = a; render(); },
    seoResearch: async () => {
      try { const r = await h.call('seo', 'research', {}); h.toast('Researching keywords. It takes 10–20 minutes; you can leave this page.', 'clock'); await h.refresh(); render(); h.watchRun(r.run, async () => { await h.refresh(); render(); }); }
      catch (e: any) { h.toast(e.message, 'alert'); }
    },
    seoAiCheck: async () => {
      try { const r = await h.call('seo', 'aiCheck', {}); h.toast('Asking the AI engines your buyer questions.', 'clock'); await h.refresh(); render(); h.watchRun(r.run, async () => { await h.refresh(); render(); }); }
      catch (e: any) { h.toast(e.message, 'alert'); }
    },
    seoVolumes: async (a) => {
      try { const r = await h.call('seo', 'volumes', { via: a }); await h.refresh(); render(); h.watchRun(r.run, async () => { await h.refresh(); render(); }); }
      catch (e: any) { h.toast(e.message, 'alert'); }
    },
    seoKw: async (a) => {
      const i = a.indexOf('|'), status = a.slice(0, i), keyword = a.slice(i + 1);
      try { await h.call('seo', 'keywordStatus', { keyword, status }); await h.refresh(); render(); h.toast(status === 'target' ? `“${esc(keyword)}” is a target now.` : `“${esc(keyword)}” moved back to ideas.`, 'check'); }
      catch (e: any) { h.toast(e.message, 'alert'); }
    },
    seoNewPage: async (a) => {
      try { await h.call('seo', 'newPageFor', { keyword: a }); await h.refresh(); render(); h.toast(`Flash will write a page for “${esc(a)}”. It’s on the Game plan.`, 'check'); }
      catch (e: any) { h.toast(h.esc(e.message), 'alert'); }
    },
    seoQ: async (a) => {
      const [status, id] = a.split('|');
      try { await h.call('seo', 'questionStatus', { id: +id, status }); await h.refresh(); render(); h.toast('Flash stops asking that question. Its answers so far stay in the history.', 'check'); }
      catch (e: any) { h.toast(e.message, 'alert'); }
    },
    seoAddKw: async (_a, el) => {
      const f = el as HTMLFormElement, keyword = (f.elements.namedItem('keyword') as HTMLInputElement).value.trim();
      try { await h.call('seo', 'addKeyword', { keyword }); await h.refresh(); render(); }
      catch (e: any) { h.toast(e.message, 'alert'); }
    },
    // The names Flash looks for in AI answers; saving re-scores the saved answers (nothing is asked again).
    seoNewPagesMonth: async (_a, el) => {
      const v = (el as HTMLSelectElement).value, n = v === 'auto' ? null : Number(v);
      try { await h.call('seo', 'saveNewPagesMonth', { n: v === 'auto' ? 'auto' : n }); await h.refresh(); render(); h.toast(n == null ? 'Saved. The number follows your site’s stage.' : n ? `Saved. Flash starts up to ${n} new page${n === 1 ? '' : 's'} a month.` : 'Saved. Flash won’t start new pages.', 'check'); }
      catch (e: any) { h.toast(h.esc(e.message), 'alert'); }
    },
    seoReaskTrust: async (key) => {
      try { await h.call('seo', 'reaskTrust', { key }); await h.refresh(); render(); h.toast('The question is back in Ready for you, with Flash’s suggestion.', 'check'); }
      catch (e: any) { h.toast(h.esc(e.message), 'alert'); }
    },
    seoBrandNames: async (_a, el) => {
      const names = ((el as HTMLFormElement).elements.namedItem('names') as HTMLInputElement).value;
      try { const r = await h.call('seo', 'saveBrandNames', { names }); M.editNames = false; await h.refresh(); render(); h.toast(`Saved. ${r.changed} saved answer${r.changed === 1 ? '' : 's'} re-scored.`, 'check'); }
      catch (e: any) { h.toast(h.esc(e.message), 'alert'); }
    },
    seoAddQ: async (_a, el) => {
      const f = el as HTMLFormElement;
      const question = (f.elements.namedItem('question') as HTMLInputElement).value.trim(), kind = (f.elements.namedItem('kind') as HTMLSelectElement).value;
      try { await h.call('seo', 'addQuestion', { question, kind }); await h.refresh(); render(); }
      catch (e: any) { h.toast(e.message, 'alert'); }
    },
    seoKwMore: () => { M.kwIdeas += 60; render(); },
    seoGo: (a) => { setView('detailed'); render(); requestAnimationFrame(() => document.getElementById(`sec-${a}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })); },
    seoMetric: (a) => { M.metric = a; render(); },
    seoRange: (a) => { M.range = +a; render(); },
    seoPlanWho: (a) => { M.planWho = a; M.planShown = 10; render(); },
    seoPlanMore: () => { M.planShown += 10; render(); },
    seoHistWho: (a) => { M.histWho = a; render(); },
    seoEditNames: () => { M.editNames = true; render(); },
    // Phase 6: pause / resume (Setup) and undo (History).
    seoPublishNow: async (a) => {
      try { const { run } = await h.call('seo', 'publishNow', {}); h.toast(a === 'now' ? 'Publishing your approved changes now.' : 'Resumed: approved changes publish now.', 'send'); await h.refresh(); render();
        h.watchRun(run, async (r: any) => { await h.refresh(); render(); h.toast(r?.status === 'done' ? h.esc(r.summary || 'Published.') : `Publishing stopped: ${h.esc(r?.error || 'see History')}`, r?.status === 'done' ? 'check' : 'alert'); }); }
      catch (e: any) { h.toast(h.esc(e.message), 'alert'); }
    },
    seoPublishPause: async () => { try { await h.call('seo', 'publishPause', {}); await h.refresh(); render(); h.toast('Paused. Approved changes wait until you resume.', 'check'); } catch (e: any) { h.toast(h.esc(e.message), 'alert'); } },
    seoTogether: async (_a, el) => {
      try { const r = await h.call('seo', 'publishTogether', { on: (el as HTMLSelectElement).value === 'true' }); await h.refresh(); render();
        h.toast(r.every ? `Saved. Approved changes go live together, ${r.every} minutes after the first.` : r.run ? 'Saved. The changes that were waiting are going live now.' : 'Saved. Each change goes live as soon as you approve it.', 'check'); }
      catch (e: any) { h.toast(h.esc(e.message), 'alert'); }
    },
    seoUndoFix: async (a) => {
      try { await h.call('seo', 'undoFix', { id: a }); await h.refresh(); render(); h.toast('Undone: the old version is going back on the live site.', 'check'); }
      catch (e: any) { h.toast(h.esc(e.message), 'alert'); }
    },
    seoDrawer: (a) => { const [kind, i] = a.split(':'); M.drawer = { kind: kind as 'plan' | 'rt', i: +i }; render(); requestAnimationFrame(() => (document.querySelector('.drawer .icon-btn') as HTMLElement | null)?.focus()); },
    seoDrawerClose: () => { M.drawer = null; render(); },
    seoAsk: () => {
      const d = M.drawer; if (!d) return;
      let title: string, text: string;
      if (d.kind === 'plan') {
        const n: any = planRows()[d.i], det = { kind: KIND[n.kind] ?? 'A fix to your site' };
        const st = n.st === 'doing' ? 'I’m working on it now' : n.st === 'you' ? 'it’s waiting on you' : n.st === 'draft' ? 'it’s in the plan waiting for your OK' : n.st === 'done' ? 'it’s done' : 'it’s queued';
        title = n.what;
        text = `Let’s talk about “${n.what}” (SEO & AEO game plan). It’s ${det.kind.toLowerCase()}, due ${n.when}, and ${st}. Why we’re doing it: ${n.why}. Ask me anything about it, or tell me what to change.`;
      } else {
        const r: any = rtRows()[d.i];
        title = r.what;
        text = `Let’s talk about “${r.what}” (an SEO & AEO schedule). I run it ${r.every.toLowerCase()}. ${r.about} Last run: ${r.last}. Ask me anything about it, or tell me to change how often it runs.`;
      }
      M.drawer = null;
      h.askFlash(short(title), text);
    },
    seoGuide: (a) => {
      const g = guide(a);
      M.menu = '';
      h.askFlash(`Connect ${g.name}`, `${g.intro}\n\n${g.steps.map((x, i) => `${i + 1}. ${x}`).join('\n')}\n\nTell me when you’ve done it, or ask me if you get stuck.`);
    },
    seoMenu: (a) => { M.menu = M.menu === a ? '' : a; render(); },
    seoDisc: (a) => {
      M.menu = '';
      const what = a === 'site' ? 'website' : a === 'kp' ? 'planner' : a;
      if (!['gsc', 'website', 'planner', 'dataforseo', 'treg'].includes(what)) { render(); return; }
      void h.call('seo', 'disconnect', { what }).then(() => h.refresh()).then(() => {
        h.toast(what === 'dataforseo' || what === 'treg' ? `${what === 'treg' ? 'treg' : 'DataForSEO'} disconnected and its key deleted.` : what === 'gsc' ? 'Search Console disconnected and its key deleted.' : what === 'website' ? 'Website disconnected. Flash holds changes until you connect it again.' : 'Keyword Planner disconnected.');
        render();
      }).catch((e) => h.toast(`Couldn’t: ${esc(e.message)}`, 'alert'));
    },
  },
});

// Close the ⋮ menu on a click outside it, and the drawer with Esc. Registered before the dashboard's own listeners.
document.addEventListener('click', (e) => {
  if (M.menu && !(e.target as HTMLElement).closest('.kb')) { M.menu = ''; h?.render(); }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && M.drawer) { M.drawer = null; e.stopImmediatePropagation(); h?.render(); }
});
// One floating tooltip for anything with data-hint (HTML or SVG). Newlines in the hint become line breaks.
{
  const tip = document.createElement('div');
  tip.className = 'an-tip';
  document.body.appendChild(tip);
  const place = (el: Element | null, x: number, y: number) => {
    if (!el) { tip.style.opacity = '0'; return; }
    tip.textContent = el.getAttribute('data-hint');
    tip.style.opacity = '1';
    const r = tip.getBoundingClientRect();
    let left = x + 14, top = y - r.height - 12;
    if (left + r.width > innerWidth - 8) left = x - r.width - 14;
    if (top < 8) top = y + 18;
    tip.style.transform = `translate(${left}px, ${top}px)`;
  };
  document.addEventListener('mousemove', (e) => place((e.target as Element).closest?.('[data-hint]') ?? null, e.clientX, e.clientY));
  document.addEventListener('focusin', (e) => { const el = (e.target as Element).closest?.('[data-hint]'); if (!el) return; const b = el.getBoundingClientRect(); place(el, b.left + b.width / 2, b.top); });
  document.addEventListener('focusout', () => { tip.style.opacity = '0'; });
}
