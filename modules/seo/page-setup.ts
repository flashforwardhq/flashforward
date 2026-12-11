// SEO & AEO onboarding in Ready for you: three Flash tasks (modules/seo/lib/setup.ts), each a few steps done in one
// sitting. The task's chat shows one card with its steps in order; the next step is open, and any other step can be
// opened (to change a done one, or do a later one first when an earlier one is stuck). Whether a step is done comes from the server (state.mods.seo.setup), never from here.
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { FlowCtx, Helpers, Flow } from '../../frontend/lib/modules/index.ts';
import { ADS_SETUP_PHASES, ADS_STEP_AT, ADS_STEPS } from './lib/ads-setup.ts';
import { googleSignedOut, noDataNote, noDataYet, propertyFit, propertyName, signInUrl } from './lib/gsc-account.ts';

const W = {
  edit: {} as Record<string, string>,          // task id → a done step opened again
  runs: {} as Record<string, number>,          // step → its run, while it works
  err: {} as Record<string, string>,           // step → what went wrong, in plain words
  busy: '' as string,
  code: 'folder' as 'folder' | 'github',
  gsc: 'chrome' as 'chrome' | 'key' | 'upload',
  plannerTimer: 0,
  told: new Set<string>(),                     // "task:step" Flash already said was done
};
let h: Helpers;
let S: any;
const esc = (s: unknown) => h.esc(String(s ?? ''));
const icon = (n: string, size?: number) => h.icon(n, size);
const host = (d: any) => (d?.site?.url ?? '').replace(/^https?:\/\//, '') || S?.business?.site || 'your site';

const STEP_RUN: Record<string, [string, string]> = {
  claude_chrome: ['check_chrome', 'Checking the connected Chrome'],
  debug_chrome: ['debug_chrome', 'Starting debug Chrome'],
  gsc: ['gsc_chrome', 'Reading Search Console in Chrome'],
  google_download: ['google_download', 'Checking Chrome downloads'],
  planner: ['planner_check', 'Opening Keyword Planner in Chrome'],
  research: ['research', 'Researching buyer keywords'],
  backlink_kit: ['backlink_kit', 'Drafting keyword-optimized kit'],
};
const LIVE = ['queued', 'running'];
const groupOf = (d: any, t: any) => (d?.setup ?? []).find((g: any) => g.id === t?.group);
const taskOf = (id: string) => S?.tasks?.find((x: any) => x.id === id);
/** A run of this step that's still going (from this tab, or from Activity after a reload). */
const liveRun = (step: string) => {
  const r = W.runs[step];
  if (r) return r;
  const a = (S?.activity ?? []).find((x: any) => x.tool === 'seo' && x.step === STEP_RUN[step]?.[0] && LIVE.includes(x.status));
  return a?.id ?? 0;
};

// ---------------------------------------------------------------- what each step shows while you're on it
const btn = (act: string, arg: string, label: string, primary = true, off = false) =>
  `<button class="btn sm ${primary ? 'primary' : ''}" data-act="${act}" data-arg="${esc(arg)}" ${off ? 'disabled' : ''}>${label}</button>`;
const p = (html: string) => `<p class="ss-p">${html}</p>`;
const ol = (items: string[]) => `<ol class="cn-steps">${items.map((x) => `<li>${x}</li>`).join('')}</ol>`;
const err = (step: string, d: any) => {
  const e = W.err[step] || (d?.site?.checks?.[step] && !d.site.checks[step].ok ? d.site.checks[step].note : '');
  return e ? `<div class="cn-err">${icon('alert', 13)} ${esc(e)}</div>${h.problem?.(e, `SEO & AEO · ${STEP_RUN[step]?.[1] ?? step}`) ?? ''}` : '';
};
/** A robot check in debug Chrome (1.7.0): Flash never gets around it, so it asks the owner to solve it there. */
const ROBOT_NAME: Record<string, string> = { google: 'Google', chatgpt: 'ChatGPT' };
function robotHelp(chk: any, busy: boolean) {
  const sites = (['google', 'chatgpt'] as const).filter((s) => chk && !chk[s]?.ok && /bot check/i.test(String(chk[s]?.note ?? '')));
  if (!sites.length || busy) return '';
  const names = sites.map((s) => ROBOT_NAME[s]).join(' and ');
  return p(`<b>${names} showed “are you a robot?”</b> That happens with a new browser, and Flash never gets around it. Press the button to open it in debug Chrome, solve the check yourself (tick the box, or pick the pictures), then press <b>Start debug Chrome</b> again.${sites.includes('google') ? '' : ' ChatGPT is optional: without it, it’s skipped in the AI answers check.'}`)
    + sites.map((s) => btn('seoOpenRobot', s, `Open ${ROBOT_NAME[s]} so I can solve it`, false)).join(' ');
}
const runBox = (step: string) => { const r = liveRun(step); return r ? h.runCard({ run: r, kind: 'chrome', title: STEP_RUN[step][1] }) : ''; };
const lock = () => `<p class="cn-note">${icon('lock', 12)} It goes straight to FlashForward on this computer. It isn’t put in this chat, sent to Claude, or shown again.</p>`;

/** Google signed out (phase 5, 1.11.0): a button to Google's account chooser, then Search Console as the remembered
 *  account. With Claude Code it's a link (the owner's own Chrome profile, where the dashboard is); otherwise FlashForward's
 *  Chrome opens it in front. The owner signs in; Flash never does. */
function signInButton(d: any, error: unknown) {
  if (!googleSignedOut(error)) return '';
  if (d?.computer?.agent === 'claude' || !d?.computer?.agent)
    return `<a class="btn sm" href="${esc(signInUrl(d?.site?.gsc_account))}" target="_blank" rel="noopener noreferrer">Sign in to Google</a> `;
  return btn('seoGoogleSignIn', 'gsc', 'Sign in to Google', false) + ' ' + plainSignIn('gsc');
}

/** Google refusing to sign in to FlashForward's Chrome ("This browser or app may not be secure", 1.14.0): reopen it
 *  as a normal Chrome window on Google's sign-in. Folded away unless Google said so (`open`). */
function plainSignIn(service: 'gsc' | 'planner', open = false) {
  const go = btn('seoGooglePlain', service, 'Sign in without Flash’s connection', open);
  if (open) return go;
  return `<details class="ss-more"><summary>Google says the browser may not be secure?</summary>${p('Google won’t sign in to a Chrome a program controls. This reopens FlashForward’s Chrome as a normal window on Google’s sign-in: sign in, quit that window (Chrome → Quit Google Chrome, with it in front), then press Retry. The sign-in stays.')}${go}</details>`;
}

/** Several sites (1.12.0): the sites Flash saw in the accounts when none is exactly this website. One that includes it
 *  (the whole domain) gets "This is my site", which reads it; the others are listed so the owner sees what's there. */
const pickList = (d: any, source: 'chrome' | 'key') => {
  const c = d?.site?.checks?.gsc_sites;
  return c && c.ok === false && c.source === source && Array.isArray(c.sites) && d?.site?.url ? c.sites as { property: string; account: string }[] : [];
};
function sitePicker(tid: string, d: any) {
  const sites = pickList(d, 'chrome');
  if (!sites.length) return '';
  return `<div class="ss-p"><b>Your Search Console sites</b>${sites.map((x) => {
    const fit = propertyFit(x.property, d.site.url);
    return `<div class="li-row"><div class="grow"><b>${esc(propertyName(x.property))}</b> <span>${fit === 'bigger' ? `the whole domain, includes ${esc(host(d))}` : fit === 'exact' ? 'your site' : 'another site'}${x.account ? ` · ${esc(x.account)}` : ''}</span></div>${fit === 'other' ? '' : btn('seoGscPick', `${tid}|${x.property}`, 'This is my site', false)}</div>`;
  }).join('')}</div>`;
}
function keyPicker(d: any) {
  const sites = pickList(d, 'key').filter((x) => propertyFit(x.property, d.site.url) === 'bigger');
  if (!sites.length) return '';
  return `<select class="in" name="property" aria-label="Your Search Console site">${sites.map((x) => `<option value="${esc(x.property)}">${esc(propertyName(x.property))} (includes ${esc(host(d))})</option>`).join('')}</select>`;
}

function googleSignIn(d: any, service: 'gsc' | 'planner') {
  const search = service === 'gsc';
  const label = search ? 'Search Console' : 'Keyword Planner';
  // Several Google accounts in one Chrome (1.10.0): Flash tries each and remembers the one that sees the site.
  const known = String(d?.site?.gsc_account ?? '');
  const account = !search ? 'Choose the Google account that has access to your Google Ads account.'
    : known ? `Flash opens Search Console as <b>${esc(known)}</b>, the account that sees <b>${esc(host(d))}</b>.`
    : `Sign in to Google with the account that can see <b>${esc(host(d))}</b> in Search Console. Signed in to several? Flash tries each one and remembers the one that has it.`;
  if (d?.computer?.agent === 'claude' || !d?.computer?.agent) {
    const url = search ? `https://search.google.com/search-console${known ? `?authuser=${encodeURIComponent(known)}` : ''}` : 'https://ads.google.com/aw/keywordplanner/home';
    return p(`Open <a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a> in the Chrome profile with <b>Claude in Chrome</b> installed. ${account}`);
  }
  const profileName = esc(d?.computer?.chromeProfile?.name ?? 'FlashForward');
  return p(`Chrome profile <b>${profileName}</b>. Flash reopens this profile each time. ${account}`)
    + btn('seoGoogleSignIn', service, `Open ${label} to sign in`, false) + ' ' + plainSignIn(service);
}

function downloadCheck(tid: string, d: any) {
  const status = d?.computer?.download;
  const running = !!liveRun('google_download') || W.busy === 'google_download';
  if (status?.ok && !running) return p('Chrome downloads verified.');
  return btn('seoRunStep', tid + '|google_download', running ? 'Checking…' : status ? 'Retry download check' : 'Check Chrome downloads', false, running || !!W.busy)
    + err('google_download', { site: { checks: { google_download: status } } }) + runBox('google_download');
}

function watchPlanner(t: any, check: any) {
  if (W.plannerTimer || check?.profile !== 'dedicated' || !check.tab || check.ok ||
      !['signed_out', 'sign_in_blocked', 'choose_account', 'confirm_account', 'needs_browser', ...ADS_SETUP_PHASES].includes(check.phase)) return;
  W.plannerTimer = window.setTimeout(async () => {
    const sameTask = () => S.chatId === t.chat && taskOf(t.id)?.chat === t.chat;
    try {
      if (!sameTask() || W.busy === 'planner' || liveRun('planner')) return;
      const update = await h.call('seo', 'observePlanner', { check: check.at });
      if (update.changed && sameTask()) await after(t.id, 'planner');
    } catch { /* Continue is available if the browser is closed or temporarily unreachable. */ }
    finally {
      W.plannerTimer = 0;
      if (sameTask() && W.busy !== 'planner' && !liveRun('planner')) watchPlanner(t, S.mods?.seo?.site?.checks?.planner);
    }
  }, 3500);
}

function plannerSetup(t: any, d: any, busy: boolean) {
  const check = d?.site?.checks?.planner;
  const pending = !check?.ok && check?.phase;
  const profile = d?.computer?.agent === 'claude' ? 'the Chrome profile with Claude in Chrome' :
    (d?.computer?.chromeProfile?.name ?? 'FlashForward');
  if (!busy) watchPlanner(t, check);
  const choices = pending === 'choose_account' && Array.isArray(check.choices) && check.choices.length
    ? `<div class="cn-f col" role="group" aria-label="Google Ads accounts">${check.choices.map((row: any) => row.manager
      ? p(`${esc(row.name)} · ${esc(row.id)} · Manager account`)
      : btn('seoPlannerChoose', `${t.id}|${row.id}`, `Use ${esc(row.name)} · ${esc(row.id)}`, true, busy)).join('')}</div>` : '';
  const confirm = pending === 'confirm_account'
    ? btn('seoPlannerChoose', `${t.id}|current`, `Use ${esc(check.offered?.name || 'this account')}`, true, busy) : '';
  const explanation = busy ? '' : pending ? `<p class="ss-p" role="status">${esc(check.note)}</p>` :
    p(`Flash checks <b>${esc(profile)}</b> for your business’s Keyword Planner account and remembers it after verification.`);
  return explanation + choices + confirm + (busy ? '' : adsChecklist(check))
    + (pending === 'sign_in_blocked' && !busy ? plainSignIn('planner', true) + ' ' : '')
    + (pending && check.profile === 'dedicated' && check.tab ? btn('seoShowPlanner', t.id, 'Show Google Ads tab', false, busy) : '')
    + btn('seoRunStep', `${t.id}|planner`, busy ? 'Checking…' : pending ? 'Continue' : check?.ok ? 'Check connection' : 'Connect Keyword Planner', !choices && !confirm, busy)
    + (W.err.planner ? err('planner', null) : '') + runBox('planner')
    + (pending && !busy ? `<details><summary>Use an open Planner link</summary><form class="cn-f" data-form="mod:seoPlannerCheck" data-arg="${esc(t.id)}"><input class="in" name="url" type="url" required aria-label="Keyword Planner link" placeholder="Paste the Keyword Planner URL"><button class="btn sm" type="submit">Check link</button></form></details>` : '');
}

/** No Google Ads account yet, its payment page or a suspended account (1.14.0, lib/ads-setup.ts): the steps the
 *  owner follows in the Google Ads tab, the one they're at in bold. */
function adsChecklist(check: any) {
  if (!ADS_SETUP_PHASES.includes(check?.phase)) return '';
  const at = ADS_STEP_AT[check.phase] ?? -1;
  return ol(ADS_STEPS.map((x, i) => i === at ? `<b>${esc(x)}</b>` : esc(x)));
}

/** The Chrome chain on this card: the same links as Settings → Agent and Chrome (app 1.10.0, src/chrome-doctor.ts). Its
 *  last link here is this step's own check (Flash opens google.com and reads it), which also passes the app's check. */
function chainHTML(chain: any[], t: any, busy: boolean, d: any) {
  const first = chain.findIndex((l) => !l.ok);
  const mine = d?.site?.checks?.claude_chrome?.ok;
  const cmd = (text: string) => `<span class="chain-cmd"><code>${esc(text)}</code><button class="btn sm ghost" data-act="copyText" data-arg="${esc(text)}">${icon('copy', 12)} Copy</button></span>`;
  const fix = (l: any) => {
    const act = l.action === 'download_chrome' ? `<a class="btn sm primary" href="https://www.google.com/chrome/" target="_blank" rel="noopener noreferrer">Download Chrome</a>`
      : l.action === 'open_chrome' ? btn('chromeOpen', 'open_chrome', 'Open Chrome')
      : l.action === 'open_extension' ? btn('chromeOpen', 'open_extension', 'Open Claude in Chrome’s page in Chrome')
      : l.action === 'copy_link_command' ? cmd('claude --chrome')
      : l.action === 'update_claude' ? cmd('claude update') : '';
    const go = l.action === 'check' ? btn('seoRunStep', `${t.id}|claude_chrome`, busy ? 'Checking…' : 'Check Chrome', true, busy) : btn('chromeReload', '', 'Check again', false, busy);
    return `<div class="chain-fix"><p class="sm-t">${esc(l.say)} ${esc(l.fix)}</p><div class="row">${act} ${go}</div></div>`;
  };
  const items = chain.map((l, i) => `<li class="${l.ok ? 'chain-ok' : l.ok === false ? 'chain-broken' : 'chain-wait'}"><span class="chain-mark" aria-hidden="true">${l.ok ? icon('check', 12) : l.ok === false ? '!' : i + 1}</span><div><b>${esc(l.label)}</b>${l.ok && l.fix ? `<div class="muted sm-t">${esc(l.fix)}</div>` : ''}${i === first ? fix(l) : ''}</div></li>`).join('');
  return `<div class="cchain"><ol class="chain-links">${items}</ol></div>`
    + (first < 0 && !mine ? p('Last: Flash opens google.com in a tab of its own to check it can read pages here. It only reads.') + btn('seoRunStep', `${t.id}|claude_chrome`, busy ? 'Checking…' : 'Check Chrome', true, busy) : '');
}

function body(t: any, step: string, d: any): string {
  const busy = !!liveRun(step) || W.busy === step;
  const site = d?.site ?? {};
  switch (step) {
    case 'claude_chrome': {
      // The app's Chrome chain (app 1.10.0): link by link, the first broken one open with its fix.
      if (Array.isArray(d?.computer?.chain)) return chainHTML(d.computer.chain, t, busy, d) + err('claude_chrome', d) + runBox('claude_chrome');
      const ext = d?.computer?.extension ?? [];
      const agent = d?.computer?.agent;
      return (agent === 'codex' || agent === 'agy'
        ? p(`Connect Chrome in <a href="#/agent">Settings → Agent and Chrome</a>. Open <b>${esc(d?.computer?.chromeProfile?.name ?? 'FlashForward')}</b> in Chrome and sign in to Google in that window.`)
        : ext.length
        ? p(`Found the Claude extension in Chrome (${esc(ext.join(', '))}). Flash opens google.com in a tab of its own to check it can use it. It only reads.`)
        : p('Flash uses Claude in Chrome to read Google Search Console and Keyword Planner in your own Chrome, signed in as you.')
          + ol(['Open the link below in Chrome and click <b>Add to Chrome</b>.', 'Click the Claude icon in Chrome’s toolbar and sign in with the <b>same Claude account</b> as Claude Code.', 'Come back here and click <b>Check</b>.'])
          + `<a class="btn sm" href="https://claude.com/chrome" target="_blank" rel="noopener">${icon('link', 12)} Get Claude in Chrome</a> `)
        + btn('seoRunStep', `${t.id}|claude_chrome`, busy ? 'Checking…' : 'Check Chrome', true, busy) + err('claude_chrome', d) + runBox('claude_chrome');
    }
    case 'debug_chrome':
      if (!d?.computer?.chrome) return p('This needs Google Chrome. Install it from <a href="https://www.google.com/chrome/" target="_blank" rel="noopener">google.com/chrome</a>, then come back.');
      return p('A separate Chrome window opens with its own empty profile, signed in to nothing. Flash uses it to ask Google and ChatGPT your buyers’ questions <b>logged out</b>, so the answers aren’t personalised to you. Plain code drives it, not Claude. Leave it open; you can minimise it.')
        + btn('seoRunStep', `${t.id}|debug_chrome`, busy ? 'Starting…' : 'Start debug Chrome', true, busy) + err('debug_chrome', d) + robotHelp(site.checks?.debug_chrome, busy) + runBox('debug_chrome');
    case 'site':
      return `<form class="cn-f" data-form="mod:seoSite" data-arg="${esc(t.id)}"><input class="in" name="url" value="${esc(site.url || S?.business?.site || '')}" placeholder="example.com" autocomplete="off" spellcheck="false" aria-label="Your website’s address"><button class="btn primary sm" type="submit" ${busy ? 'disabled' : ''}>${busy ? 'Opening…' : 'Save'}</button></form>`
        + p('Flash opens it to see what it’s built on and where it’s hosted.') + err('site', d);
    case 'code': {
      const tabs = `<div class="cn-tabs">${[['folder', 'A folder on this computer'], ['github', 'GitHub']].map(([k, l]) => `<button class="mk-cat ${W.code === k ? 'on' : ''}" data-act="seoCodeTab" data-arg="${k}">${l}</button>`).join('')}</div>`;
      const form = W.code === 'folder'
        ? p('The folder you cloned your site into (a git checkout). Flash reads it to find each page’s file, and later commits approved changes there and pushes them.')
          // Choose folder… (1.9.0): the Mac's own folder window; typing the path stays for anyone who prefers it.
          + `<div class="row">${btn('seoChooseFolder', t.id, W.busy === 'pick' ? 'Waiting for you to choose…' : busy ? 'Reading…' : `${icon('folder', 13)} Choose folder…`, true, busy || W.busy === 'pick')}</div>`
          + `<p class="muted sm-t">A Mac window opens to pick it. The first time, your Mac may ask to let Terminal control System Events: that’s this window, say OK.</p>`
          + `<details${site.source === 'folder' && site.folder ? ' open' : ''}><summary class="sm-t">Or type its path</summary><form class="cn-f" data-form="mod:seoCode" data-arg="${esc(t.id)}|folder"><input class="in" name="folder" value="${esc(site.source === 'folder' ? site.folder : '')}" placeholder="~/Sites/my-website" autocomplete="off" spellcheck="false" aria-label="The site’s folder"><button class="btn sm" type="submit" ${busy ? 'disabled' : ''}>${busy ? 'Reading…' : 'Use this folder'}</button></form></details>`
        : p('For a site that isn’t on this computer. Create a fine-grained token that can only touch this one repo:')
          + ol(['On GitHub: Settings → Developer settings → Fine-grained tokens → <b>Generate new token</b>.', 'Repository access: <b>Only select repositories</b> → your website’s repo.', 'Permissions: <b>Contents</b> read and write, <b>Pull requests</b> read and write.', 'Generate it, copy it, and paste it below with the repo’s name.'])
          + `<form class="cn-f col" data-form="mod:seoCode" data-arg="${esc(t.id)}|github"><input class="in" name="repo" value="${esc(site.repo)}" placeholder="owner/website" autocomplete="off" spellcheck="false" aria-label="Repository"><input class="in" name="token" type="password" placeholder="github_pat_…" autocomplete="off" spellcheck="false" aria-label="GitHub token"><button class="btn primary sm" type="submit" ${busy ? 'disabled' : ''}>${busy ? 'Checking…' : 'Connect GitHub'}</button></form>` + lock();
      return tabs + form + err('code', d);
    }
    case 'publish': {
      const br = site.branch || 'main';
      const o = (k: string, title: string, sub: string) => `<button class="site-o ${site.publish === k ? 'on' : ''}" data-act="seoPublish" data-arg="${esc(t.id)}|${k}"><span class="grow"><b>${title}</b><span>${sub}</span></span>${site.publish === k ? icon('check', 14) : ''}</button>`;
      return p('You approve every change in Ready for you first. Then:')
        + `<div class="site-list">${o('live', 'Straight to the live site', `Flash commits the change to ${esc(br)} and pushes it. Your host deploys it. Your approval is the check.`)}${o('pr', 'A pull request first', 'Flash opens a pull request for each change, with a preview if your host makes one. You or your developer merge it.')}</div>`
        + p(`If the site doesn’t update after a push (some hosts need someone to deploy), Flash adds a task for you to ask whoever runs your hosting.`) + err('publish', d);
    }
    case 'goals': {
      const g = site.goals ?? {};
      return p('So Flash goes after searches that bring buyers, not just visits.')
        + `<form class="cn-f col" data-form="mod:seoGoals" data-arg="${esc(t.id)}">
            <label class="ss-l">Where are your buyers?<input class="in" name="market" value="${esc(g.market ?? '')}" placeholder="India, and English-speaking buyers worldwide" autocomplete="off"></label>
            <label class="ss-l">What counts as a lead?<input class="in" name="lead" value="${esc(g.lead ?? '')}" placeholder="A form fill on the contact page" autocomplete="off"></label>
            <label class="ss-l">Who are they, and what do they search for?<textarea class="in" name="buyers" rows="3" placeholder="Founders of small businesses looking for…">${esc(g.buyers ?? d?.hints?.buyers ?? '')}</textarea></label>
            <button class="btn primary sm" type="submit" ${busy ? 'disabled' : ''}>Save</button></form>` + err('goals', d);
    }
    case 'gsc': {
      const tabs = `<div class="cn-tabs">${[['chrome', 'In Chrome'], ['upload', 'Upload ZIP'], ['key', 'By key']].map(([k, l]) => `<button class="mk-cat ${W.gsc === k ? 'on' : ''}" data-act="seoGscTab" data-arg="${k}" aria-pressed="${W.gsc === k}">${l}</button>`).join('')}</div>`;
      if (W.gsc === 'chrome') {
        const savedError = d?.gsc?.error;
        return tabs + googleSignIn(d, 'gsc') + p('Once the property appears in Search Console, return here and select <b>Read it in Chrome</b>.')
          + p(d?.computer?.agent === 'claude' || !d?.computer?.agent
            ? 'Google exports three ZIPs to Chrome’s Downloads folder. Flash imports them for you.'
            : 'Flash imports Google’s reports automatically. Chrome may show three downloads while it reads them.')
          + downloadCheck(t.id, d)
          + (busy ? '' : signInButton(d, savedError || W.err.gsc) + sitePicker(t.id, d))
          + btn('seoRunStep', `${t.id}|gsc`, busy ? 'Reading…' : savedError || W.err.gsc ? 'Retry read in Chrome' : 'Read it in Chrome', true, busy || !!W.busy || !!liveRun('google_download'))
          + (busy ? '' : err('gsc', { site: { checks: { gsc: savedError ? { ok: false, note: savedError } : null } } })) + runBox('gsc');
      }
      if (W.gsc === 'upload') {
        return tabs + p('Import a snapshot of your Search Console numbers. Upload a new report whenever you want to refresh it.')
          + ol([
            `In <a href="https://search.google.com/search-console" target="_blank" rel="noopener noreferrer">Search Console</a>, open the property for <b>${esc(host(d))}</b> and go to <b>Performance → Search results</b>.`,
            'Select <b>Last 28 days</b> and <b>Web</b>. Clear any other report filters, then choose <b>Export → Download CSV</b>.',
            'Choose the original ZIP below. You can also include the 7-day and 3-month ZIPs.',
          ])
          + `<form class="cn-f col" data-form="mod:seoGscUpload" data-arg="${esc(t.id)}"><label class="ss-l">Search Console ZIP files<input class="in" type="file" name="reports" accept=".zip,application/zip" multiple required ${busy ? 'disabled' : ''}></label><button class="btn primary sm" type="submit" ${busy ? 'disabled' : ''}>${busy ? 'Importing…' : 'Import report'}</button></form>`
          + err('gsc', d);
      }
      return tabs + p(`A read-only service account: Search Console every day, with the daily numbers, and no Claude needed. About 5 minutes, once:`)
        + ol(['In <a href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noopener">Google Cloud</a>, create a project (any name).',
          'Turn on the <a href="https://console.cloud.google.com/apis/library/searchconsole.googleapis.com" target="_blank" rel="noopener">Google Search Console API</a> for it.',
          'IAM &amp; Admin → <b>Service accounts</b> → Create service account (no roles needed). Open it → <b>Keys</b> → Add key → JSON. A .json file downloads.',
          `In <a href="https://search.google.com/search-console" target="_blank" rel="noopener">Search Console</a>, open ${esc(host(d))} → Settings → <b>Users and permissions</b> → Add user: the service account’s email (in the file, “client_email”), permission <b>Restricted</b>.`,
          'Choose the .json file below.'])
        + `<form class="cn-f" data-form="mod:seoGscKey" data-arg="${esc(t.id)}">${keyPicker(d)}<input class="in" type="file" name="key" accept=".json,application/json" aria-label="The key file"><button class="btn primary sm" type="submit" ${busy ? 'disabled' : ''}>${busy ? 'Checking…' : 'Connect'}</button></form>` + lock() + err('gsc', d);
    }
    case 'planner':
      return plannerSetup(t, d, busy);
    case 'backlink_prefs': {
      const bl = d?.backlinks?.settings ?? {};
      const limit = Number(bl.daily_limit) || 3;
      return p('Flash uses this email for directory forms (make sure it’s signed in inside the connected Chrome for Google Sign-In or verification). Every day’s list still asks for your go-ahead first.')
        + `<form class="cn-f col" data-form="mod:seoBlPrefs" data-arg="${esc(t.id)}">
            <label class="ss-l">Email ID for directory submissions<input class="in" name="email" type="email" value="${esc(bl.submission_email ?? '')}" placeholder="founder@yourcompany.com" autocomplete="email"></label>
            <label class="ss-l">Directory listings per day (default 3)<input class="in" name="daily_limit" type="number" min="1" max="20" value="${limit}"></label>
            <label class="ss-chk"><input type="checkbox" name="allow_paid"${bl.allow_paid ? ' checked' : ''}> <span>Allow Flash to include paid directories (Flash will still stop and ask for your approval with a pre-filled form before every paid listing)</span></label>
            <button class="btn primary sm" type="submit" ${busy ? 'disabled' : ''}>Save preferences</button></form>` + err('backlink_prefs', d);
    }
    case 'backlink_existing': {
      const bl = d?.backlinks?.settings ?? {};
      return p('If you’ve already submitted or listed your startup on any directories, paste their names or URLs below (one per line or comma-separated) so Flash marks them done and skips them.')
        + `<form class="cn-f col" data-form="mod:seoBlExisting" data-arg="${esc(t.id)}">
            <textarea class="in" name="existing" rows="4" placeholder="producthunt.com&#10;betalist.com&#10;theresanaiforthat.com">${esc(bl.already_listed ?? '')}</textarea>
            <div class="ss-row">${btn('seoBlSkipExisting', t.id, 'None yet', false, busy)}<button class="btn primary sm" type="submit" ${busy ? 'disabled' : ''}>Save existing listings</button></div></form>` + err('backlink_existing', d);
    }
    case 'backlink_kit': {
      const bl = d?.backlinks ?? {};
      const m = bl.settings?.materials ?? {};
      const kw = bl.keywords ?? { hasResearch: false, targets: [] };
      const kwVal = m.target_keywords || (kw.targets ?? []).slice(0, 3).join(', ');
      const hasDraft = !!(m.tagline || m.short_desc || m.long_desc);
      const resBusy = !!liveRun('research') || W.busy === 'research';
      return p('Flash optimizes your directory tagline and descriptions around your top 2–3 buyer keywords so Google and AI answers rank you for them.')
        + (!kw.hasResearch
          ? `<div class="cn-note">${icon('alert', 12)} Keyword study hasn’t run yet. Run keyword study first so Flash uses real buyer searches, or enter 2–3 main keywords below (like “Indian AI girlfriend”).</div>`
            + `<div class="ss-row">${btn('seoRunStep', `${t.id}|research`, resBusy ? 'Researching…' : 'Run keyword study first', true, resBusy)}${btn('seoBlDraftSetupKit', t.id, busy ? 'Drafting…' : hasDraft ? 'Re-draft with keywords' : 'Draft kit from keywords', false, busy)}</div>`
          : `<div class="ss-row">${btn('seoBlDraftSetupKit', t.id, busy ? 'Drafting…' : hasDraft ? 'Re-draft with keywords' : 'Draft kit from Your business', !hasDraft, busy)}</div>`)
        + runBox('research')
        + runBox('backlink_kit')
        + `<form class="cn-f col" data-form="mod:seoBlKit" data-arg="${esc(t.id)}">
            <label class="ss-l">Main keywords to optimize for (2–3)${kw.hasResearch ? ` · <span class="muted">From keyword study</span>` : ''}<input class="in" id="bl-setup-kw" name="target_keywords" value="${esc(kwVal)}" placeholder="e.g. Indian AI girlfriend, Hindi AI companion"></label>
            <label class="ss-l">Tagline (under 60 chars)<input class="in" name="tagline" value="${esc(m.tagline ?? '')}" placeholder="Clear, keyword-optimized one-liner"></label>
            <label class="ss-l">Short description (1–2 sentences)<textarea class="in" name="short_desc" rows="2" placeholder="What your product does, including your main keyword">${esc(m.short_desc ?? '')}</textarea></label>
            <label class="ss-l">Long description<textarea class="in" name="long_desc" rows="4" placeholder="2 concise paragraphs optimized around your main keywords">${esc(m.long_desc ?? '')}</textarea></label>
            <label class="ss-l">Categories / tags<input class="in" name="categories" value="${esc(m.categories ?? '')}" placeholder="Indian AI Girlfriend, AI Companion, AI Chatbot"></label>
            <div class="ss-two">
              <label class="ss-l">Founder name<input class="in" name="founder_name" value="${esc(m.founder_name ?? '')}" placeholder="Your name"></label>
              <label class="ss-l">Pricing model<input class="in" name="pricing_model" value="${esc(m.pricing_model ?? '')}" placeholder="Free / Freemium / Paid"></label>
            </div>
            <label class="ss-l">Logo image (optional, PNG/JPG/WebP)${bl.logoUrl ? ` · <span class="muted">Logo uploaded</span>` : ''}<input class="in" type="file" name="logo" accept="image/png,image/jpeg,image/webp"></label>
            <button class="btn primary sm" type="submit" ${busy ? 'disabled' : ''}>Save &amp; finish kit</button></form>` + err('backlink_kit', d);
    }
  }
  return '';
}

/** The card in the task's chat: every step in order, the one you're on open. */
function card(c: any, x: FlowCtx): string {
  h = x.h; S = x.S;
  const t = taskOf(c.task);
  const g = groupOf(x.data, t);
  if (!t || !g) return `<div class="fc"><div class="rn-note">Loading…</div></div>`;
  const planner = x.data?.site?.checks?.planner;
  const paused = t.group === 'google' && planner?.phase && !planner.ok;
  const cur = W.edit[t.id] || (paused ? 'planner' : g.steps.find((s: any) => !s.done)?.id) || '';
  const rows = g.steps.map((s: any, i: number) => {
    const open = s.id === cur;
    return `<li class="ss-s ${s.done ? 'done' : ''} ${open ? 'cur' : ''}">
      <button class="ss-h" data-act="seoStepOpen" data-arg="${esc(t.id)}|${esc(s.id)}" aria-expanded="${open}">
        <span class="ss-n">${s.done ? icon('check', 12) : i + 1}</span><span class="grow"><b>${esc(s.label)}</b>${s.done && s.note ? `<span>${esc(s.note)}</span>` : ''}</span>
        ${!open ? `<span class="ss-edit">${s.done ? 'Change' : 'Open'}</span>` : ''}</button>
      ${open ? `<div class="ss-b">${body(t, s.id, x.data)}</div>` : ''}</li>`;
  }).join('');
  return `<div class="fc ss"><ol class="ss-list">${rows}</ol>${g.done ? `<div class="fc-done">${icon('check', 14)} All done</div>` : ''}</div>`;
}

// ---------------------------------------------------------------- Flash says what happened (chat text is escaped when drawn)
const SAID: Record<string, (d: any) => string> = {
  claude_chrome: () => 'I verified the Chrome connection. Search Console and Keyword Planner each have a separate access check in Connect Google.',
  debug_chrome: (d) => `Debug Chrome is running. ${d.site.checks.debug_chrome?.note ?? ''}.`,
  site: (d) => `Got it: **${host(d)}**${d.site.platform ? `, built with ${d.site.platform}` : ''}${d.site.host ? ` on ${d.site.host}` : ''}.`,
  code: (d) => `I found **${d.pages.count} pages**${d.pages.count ? ` and matched ${d.pages.mapped} of them to their files` : ''}. They’re on the Pages tab.`,
  publish: (d) => d.site.publish === 'live' ? 'Approved changes go straight to the live site.' : 'Each approved change becomes a pull request for you to merge.',
  goals: () => 'Saved. I’ll aim for searches that bring those buyers.',
  gsc: (d) => {
    const totals = d.gsc?.totals ?? {};
    const source = totals.via === 'upload' ? 'Search Console report imported. Upload a fresh ZIP to refresh it.' : 'Search Console is connected.';
    // A new site (1.13.0): connected, nothing to show yet.
    if (noDataYet(totals)) return `${source} ${noDataNote(totals.via)}`;
    const missing = totals.missingRanges?.length ? ` Optional ranges still missing: ${totals.missingRanges.join(', ')}.` : '';
    return `${source} The 28-day report shows **${(totals.clicks ?? 0).toLocaleString()} clicks** and ${(totals.impressions ?? 0).toLocaleString()} impressions${totals.asOf ? ` through ${totals.asOf}` : ''}.${missing}`;
  },
  planner: (d) => `Keyword Planner opens in your Chrome${d.site.checks.planner?.account ? ` (${d.site.checks.planner.account})` : ''}. I’ll use it for keyword research.`,
  backlink_prefs: (d) => { const b = d.backlinks?.settings ?? {}; return `Saved: **${b.submission_email}** · **${b.daily_limit}/day** · ${b.allow_paid ? 'paid directories allowed (approval before every paid listing)' : 'unpaid directories only'}.`; },
  backlink_existing: () => 'Got your existing directory list. Flash skips those automatically.',
  backlink_kit: (d) => `Submission kit saved${d.backlinks?.logoUrl ? ' with logo' : ''}. Flash is ready to plan your daily directory list.`,
};
const NEXT: Record<string, string> = {
  computer: 'Your computer is ready. Next, connect your website and Google.',
  website: 'The first audit of your site starts from here: I’ll read every page and check what Google and AI engines see.',
  google: 'Google is connected. Analytics now shows your real numbers.',
  backlinks: 'Backlinks setup is done. Flash will queue your first daily batch of directories in Ready for you for your go-ahead (and you can see everything in SEO & AEO → Backlinks).',
};
/** After a change: say what's newly done in the task's chat, and finish the task when every step is. */
async function after(tid: string, keepStep?: string) {
  await h.refresh();
  const t = taskOf(tid);
  const d = S.mods.seo;
  const g = groupOf(d, t);
  if (!t || !g) { h.render(); return; }
  for (const s of g.steps) {
    const k = `${t.id}:${s.id}`;
    if (s.done && !W.told.has(k)) { W.told.add(k); h.did(t, s.label); h.tell(t, SAID[s.id]?.(d) ?? 'Done.'); }
  }
  if (keepStep && g.steps.some((s: any) => s.id === keepStep && !s.done)) W.edit[t.id] = keepStep;
  else delete W.edit[t.id];
  if (g.done && !W.told.has(`${t.id}:all`)) { W.told.add(`${t.id}:all`); h.finish(t, g.steps.map((s: any) => s.note).filter(Boolean).join(' · '), NEXT[g.id] ?? 'All done.'); }
  h.render();
}
async function call(tid: string, step: string, route: string, body: unknown) {
  W.busy = step; W.err[step] = ''; h.render();
  try { await h.call('seo', route, body); } catch (e: any) { W.err[step] = e.message; }
  finally { W.busy = ''; }
  await after(tid);
}

export const setupFlows: Record<string, Flow> = {
  seo_setup: {
    open(t, x) {
      h = x.h; S = x.S;
      const g = groupOf(x.data, t);
      for (const s of g?.steps ?? []) if (s.done) W.told.add(`${t.id}:${s.id}`);
      h.tell(t, `**${t.title}**\n\n${t.sub ?? ''}\n\nOne step at a time. I check each one really works before we move on. Ask me anything along the way.`, { type: 'mod', mod: 'seo', card: 'setup', task: t.id });
    },
    restore(t, x) {
      h = x.h; S = x.S;
      const g = groupOf(x.data, t);
      for (const s of g?.steps ?? []) if (s.done) W.told.add(`${t.id}:${s.id}`);
      // The task was finished, then something was disconnected: start again with a new message and a fresh card, so
      // the step to redo is right here at the bottom instead of above an old "Done".
      const msgs: any[] = S.chats?.find((c: any) => c.id === t.chat)?.msgs ?? [];
      const lastCard = msgs.map((m) => m.card?.card === 'setup').lastIndexOf(true);
      const lastDone = msgs.map((m) => m.from === 'did' && String(m.text).startsWith('Done ·')).lastIndexOf(true);
      if (g && !g.done && lastDone > lastCard) {
        W.told.delete(`${t.id}:all`);
        for (const s of g.steps) if (!s.done) W.told.delete(`${t.id}:${s.id}`);
        const todo = g.steps.filter((s: any) => !s.done).map((s: any) => `**${s.label}**`).join(' and ');
        h.tell(t, `This needs doing again: ${todo}. It was disconnected, so I’ve opened it below. The other steps are kept.`, { type: 'mod', mod: 'seo', card: 'setup', task: t.id });
      }
      for (const step of Object.keys(STEP_RUN)) {
        const r = liveRun(step);
        if (r && !W.runs[step]) { W.runs[step] = r; h.watchRun(r, (res) => done(t.id, step, res)); }
      }
    },
  },
};
export const setupCards = { setup: card };

function done(tid: string, step: string, r: any) {
  delete W.runs[step];
  if (r.status !== 'done' && r.status !== 'skipped') W.err[step] = r.error || 'It didn’t work.';
  void after(tid, step === 'planner' ? step : undefined);
}

function runSetupStep(tid: string, step: string, input?: Record<string, unknown>) {
  const [name] = STEP_RUN[step];
  W.err[step] = ''; W.busy = step; h.render();
  h.runStep('seo', name, input).then(({ run }) => { W.runs[step] = run; W.busy = ''; h.render(); h.watchRun(run, (r) => done(tid, step, r)); })
    .catch((e) => { W.busy = ''; W.err[step] = e.message; h.render(); });
}

export const setupActions: Record<string, (arg: string, el: HTMLElement) => void> = {
  seoPlannerChoose: (a) => {
    const [tid, choose] = a.split('|');
    runSetupStep(tid, 'planner', { choose, check: S.mods?.seo?.site?.checks?.planner?.at });
  },
  seoShowPlanner: () => {
    void h.call('seo', 'showPlannerTab').catch((e) => h.toast(esc(e.message), 'alert'));
  },
  seoGooglePlain: (service) => {
    void h.call('seo', 'googleSignInPlain', { service })
      .then(() => h.toast('FlashForward’s Chrome opened as a normal window on Google’s sign-in. Sign in, quit that window (Chrome → Quit Google Chrome), then press Retry.', 'globe'))
      .catch(e => h.toast(esc(e.message), 'alert'));
  },
  seoGoogleSignIn: (service) => {
    void h.call('seo', 'openGoogleSignIn', { service })
      .then((result) => result.chromeProfile ? h.toast(`Opened in the ${result.chromeProfile.name ?? 'FlashForward'} Chrome profile.`, 'globe')
        : result.url && window.open(result.url, '_blank', 'noopener')) // Claude Code: Google's page in this Chrome
      .catch(e => h.toast(esc(e.message), 'alert'));
  },
  seoOpenRobot: (site) => {
    void h.call('seo', 'openRobot', { site })
      .then(() => h.toast(`Opened ${ROBOT_NAME[site] ?? site} in debug Chrome, in front. Solve the check there, then press Start debug Chrome again.`, 'globe'))
      .catch((e) => h.toast(esc(e.message), 'alert'));
  },
  seoStepOpen: (a) => { const [tid, step] = a.split('|'); W.edit[tid] = W.edit[tid] === step ? '' : step; h.render(); },
  seoCodeTab: (a) => { W.code = a as any; h.render(); },
  seoChooseFolder: (tid) => {
    W.busy = 'pick'; W.err.code = ''; h.render();
    void h.call('seo', 'chooseFolder', {})
      .then((r: any) => { W.busy = ''; if (r?.folder) return call(tid, 'code', 'saveCode', { source: 'folder', folder: r.folder }); h.render(); })
      .catch((e: any) => { W.busy = ''; W.err.code = e.message; h.render(); });
  },
  seoGscTab: (a) => { if (a === 'chrome' || a === 'upload' || a === 'key') W.gsc = a; W.err.gsc = ''; h.render(); },
  seoGscPick: (a) => {
    const i = a.indexOf('|');
    runSetupStep(a.slice(0, i), 'gsc', { property: a.slice(i + 1) });
  },
  seoRunStep: (a) => {
    const [tid, step] = a.split('|');
    runSetupStep(tid, step);
  },
  seoSite: (a, f) => { void call(a, 'site', 'saveSite', { url: ((f as HTMLFormElement).elements.namedItem('url') as HTMLInputElement).value }); },
  seoCode: (a, f) => {
    const [tid, source] = a.split('|');
    const F = f as HTMLFormElement;
    const body = source === 'github' ? { source, repo: (F.elements.namedItem('repo') as HTMLInputElement).value, token: (F.elements.namedItem('token') as HTMLInputElement).value } : { source, folder: (F.elements.namedItem('folder') as HTMLInputElement).value };
    F.reset();
    void call(tid, 'code', 'saveCode', body);
  },
  seoPublish: (a) => { const [tid, mode] = a.split('|'); void call(tid, 'publish', 'savePublish', { mode }); },
  seoGoals: (a, f) => {
    const F = f as HTMLFormElement;
    const v = (n: string) => (F.elements.namedItem(n) as HTMLInputElement).value;
    void call(a, 'goals', 'saveGoals', { market: v('market'), lead: v('lead'), buyers: v('buyers') });
  },
  seoGscKey: (a, f) => {
    const file = ((f as HTMLFormElement).elements.namedItem('key') as HTMLInputElement).files?.[0];
    if (!file) { W.err.gsc = 'Choose the .json key file first.'; h.render(); return; }
    if (file.size > 20_000) { W.err.gsc = 'That file is too big to be a key file.'; h.render(); return; }
    const property = ((f as HTMLFormElement).elements.namedItem('property') as HTMLSelectElement | null)?.value || undefined;
    void file.text().then((key) => { (f as HTMLFormElement).reset(); return call(a, 'gsc', 'connectGsc', { key, property }); });
  },
  seoGscUpload: (tid, f) => {
    const files = Array.from(((f as HTMLFormElement).elements.namedItem('reports') as HTMLInputElement).files ?? []);
    if (!files.length || files.length > 3 || files.some((file) => file.size > 8 * 1024 * 1024) ||
        files.reduce((sum, file) => sum + file.size, 0) > 12 * 1024 * 1024) {
      W.err.gsc = 'Choose one to three ZIPs under 8 MB each and 12 MB total.';
      h.render(); return;
    }
    W.busy = 'gsc'; W.err.gsc = ''; h.render();
    const read = (file: File) => new Promise<{ name: string; data: string }>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve({ name: file.name, data: String(reader.result).split(',')[1] ?? '' });
      reader.onerror = () => reject(new Error('Chrome couldn’t read the selected ZIP. Choose it again.'));
      reader.readAsDataURL(file);
    });
    void Promise.all(files.map(read)).then((reports) => call(tid, 'gsc', 'importGsc', { files: reports })).catch((e) => {
      W.busy = ''; W.err.gsc = e.message; h.render();
    });
  },
  seoPlannerCheck: (tid, f) => {
    const url = ((f as HTMLFormElement).elements.namedItem('url') as HTMLInputElement).value.trim();
    runSetupStep(tid, 'planner', { url });
  },
  seoBlPrefs: (a, f) => {
    const F = f as HTMLFormElement;
    const v = (n: string) => (F.elements.namedItem(n) as HTMLInputElement);
    void call(a, 'backlink_prefs', 'saveBacklinkPrefs', { email: v('email').value, daily_limit: Number(v('daily_limit').value), allow_paid: !!v('allow_paid').checked });
  },
  seoBlExisting: (a, f) => {
    const existing = ((f as HTMLFormElement).elements.namedItem('existing') as HTMLTextAreaElement).value;
    void call(a, 'backlink_existing', 'saveBacklinkExisting', { existing });
  },
  seoBlSkipExisting: (a) => { void call(a, 'backlink_existing', 'saveBacklinkExisting', { existing: '' }); },
  seoBlDraftSetupKit: (a) => {
    const kw = (document.getElementById('bl-setup-kw') as HTMLInputElement | null)?.value.trim() ?? '';
    runSetupStep(a, 'backlink_kit', kw ? { target_keywords: kw } : undefined);
  },
  seoBlKit: (a, f) => {
    const F = f as HTMLFormElement;
    const v = (n: string) => (F.elements.namedItem(n) as HTMLInputElement | HTMLTextAreaElement)?.value ?? '';
    const file = (F.elements.namedItem('logo') as HTMLInputElement)?.files?.[0];
    const save = async () => {
      if (file) {
        if (file.size > 8 * 1024 * 1024) throw new Error('Choose a logo under 8 MB.');
        const b64 = await new Promise<string>((res, rej) => { const rd = new FileReader(); rd.onload = () => res(String(rd.result ?? '')); rd.onerror = () => rej(new Error('Could not read file.')); rd.readAsDataURL(file); });
        await h.call('seo', 'uploadBacklinkAsset', { kind: 'logo', name: file.name, data: b64 });
      }
      await call(a, 'backlink_kit', 'saveBacklinkKit', { target_keywords: v('target_keywords'), tagline: v('tagline'), short_desc: v('short_desc'), long_desc: v('long_desc'), categories: v('categories'), founder_name: v('founder_name'), pricing_model: v('pricing_model'), approved: true });
    };
    void save().catch((e) => { W.err.backlink_kit = e.message; h.render(); });
  },
};
