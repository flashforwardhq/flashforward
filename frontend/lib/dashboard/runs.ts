/* eslint-disable @typescript-eslint/no-explicit-any */
import { icon } from '../icons.ts';


import { ago, pathOf, profSecs, profileBusy, requirementPhase, secName } from './profile.ts';
import { goesUp } from './social.ts';
import { S, bizName } from './store.ts';
import { LIVE, watchRun } from './tasks.ts';
import { esc, mark } from './util.ts';
// ---------------------------------------------------------------- run cards
/** Why a waiting run is held by its business's settings, and the icon to show with it (as Settings → The loop). */
export const HELD: Record<string, string> = { quiet: 'moon', paused: 'pause', limit: 'chart', module: 'alert' };
// The Claude Code-style activity card: one row per page read or search, with Claude's own notes.
export function runView(c: any) {
  if (!c.run) return S.fileRuns[c.id] ?? null;
  const r = S.runs[c.run];
  if (!r) { watchRun(c.run); return null; }
  const out = r.output ?? {};
  return {
    kind: c.kind, title: c.title, items: out.items ?? [], facts: out.facts ?? [], stop: c.run,
    status: LIVE.includes(r.status) ? 'run' : r.status === 'done' ? 'ok' : r.status === 'skipped' ? 'stopped' : 'err', queued: r.status === 'queued', at: r.run_at, wait: r.status === 'queued' ? r.wait : null,
    count: c.kind === 'search' ? (out.found?.length ?? 0) : c.kind === 'ideas' ? (out.ideas?.length ?? 0) : c.kind === 'study' ? (out.posts?.length ?? 0) : (out.facts?.length ?? 0),
    t0: r.started_at ? Date.parse(r.started_at) : Date.now(), ms: r.ms ?? 0, err: r.status === 'failed' ? r.error : '',
  };
}
export function runCard(c: any) {
  const run = runView(c);
  if (!run) return c.run ? `<div class="fc run"><div class="rn-h">${icon('globe', 13)}<b>${esc(c.title ?? 'Working')}</b><span class="rn-by">Flash</span></div><div class="rn-body"><div class="rn-note">Loading…</div></div></div>` : '';
  const live = run.status === 'run';
  const search = run.kind === 'search';
  const rows = run.items.map((it: any) => {
    if (it.k === 'note') return `<div class="rn-note">${esc(it.text)}</div>`;
    const n = run.kind === 'site' ? run.facts.filter((ff: any) => pathOf(`https://x${String(ff.from ?? '').startsWith('/') ? ff.from : `/${ff.from ?? ''}`}`) === pathOf(it.target)).length : 0;
    const st = it.status === 'run' ? '<i class="rn-spin"></i>' : it.status === 'ok' ? `<span class="rn-ok">${icon('check', 12)}</span>` : `<span class="rn-err">${icon('x', 12)}</span>`;
    const verb = ({ Read: 'Read', WebSearch: 'Search', WebFetch: 'Fetch', Chrome: 'Open', Image: 'Make', Draw: 'Draw' } as Record<string, string>)[it.tool] ?? it.tool;
    return `<div class="rn-row st-${it.status}">${st}<b>${verb}</b><code title="${esc(it.target)}">${esc(it.label)}</code>${it.status === 'ok' && n ? `<span class="rn-n">${n} fact${n === 1 ? '' : 's'}</span>` : it.status === 'err' ? '<span class="rn-n">couldn’t open</span>' : ''}</div>`;
  }).join('');
  const rowsN = run.items.filter((x: any) => x.k === 'row').length;
  const what = search ? `${rowsN} step${rowsN === 1 ? '' : 's'} · ${run.count} found` : run.kind === 'file' ? `1 file · ${run.count} facts`
    : run.kind === 'site' ? `${rowsN} page${rowsN === 1 ? '' : 's'} · ${run.count} facts`
    : run.kind === 'ideas' ? `${run.count} idea${run.count === 1 ? '' : 's'}` : run.kind === 'study' ? `${rowsN} page${rowsN === 1 ? '' : 's'} · ${run.count} posts read` : `${rowsN} step${rowsN === 1 ? '' : 's'}`;
  const stopArg = run.stop ?? (['site', 'search', 'file'].includes(run.kind) ? `${run.id}:now` : run.id); // a chat you're in: stop at once
  // Booked for later (a scheduled post): say when, not "waiting".
  const booked = run.queued ? goesUp({ run_at: run.at }) : '';
  // Held by the business's settings (quiet hours, paused, today's limit used): say so, without a spinner.
  const held = run.queued && HELD[run.wait?.kind];
  const foot = live
    ? `<span class="rn-live">${booked ? `${icon('clock', 12)} Scheduled for ${booked}` : held ? `${icon(held, 12)} ${esc(run.wait.reason)}` : `<i class="rn-spin"></i>${run.queued ? esc(run.wait?.kind === 'behind' ? run.wait.reason : 'Waiting for its turn') : run.items.length ? (search ? `Searching · ${run.count} found so far` : 'Working') : 'Starting'}… <span data-since="${run.t0}">${ago(Date.now() - run.t0)}</span>`}</span><button class="btn sm ghost" data-act="stopRun" data-arg="${stopArg}">${icon('pause', 12)} Stop</button>`
    : `<span>${run.status === 'stopped' ? 'Stopped · ' : run.status === 'err' ? 'Failed · ' : ''}${what} · ${ago(run.ms)}</span>`;
  return `<div class="fc run ${live ? 'live' : ''}"><div class="rn-h">${icon(run.kind === 'file' ? 'file' : 'globe', 13)}<b>${esc(run.title)}</b><span class="rn-by">Flash</span></div>
    <div class="rn-body">${rows || (live ? `<div class="rn-note">${search ? 'Starting the search…' : run.kind === 'site' ? 'Opening the site…' : 'Starting…'}</div>` : '')}${run.err ? `<div class="rn-note err">${esc(run.err)}</div>` : ''}</div>
    <div class="rn-f">${foot}</div></div>`;
}

// One question's details: which section it fills, why Flash asks, and the guess or the file drop.
export function pqCard(c: any) {
  const q = S.prof?.qs[c.i];
  if (!q) return '';
  const now = S.prof.phase === 'ask' && S.prof.qi === c.i;
  const doneL: Record<string, string> = { answered: 'Answered', yes: 'Confirmed', no: 'Removed the guess', unsure: 'Kept as a guess', skipped: 'Skipped', later: 'Saved for later', file: 'File read', followup: 'Continued in chat' };
  return `<div class="fc pq"><div class="pq-m"><span class="chip c-gray">${esc(secName(q.section))}</span>${q.why ? `<span>${esc(q.why)}</span>` : ''}</div>
    ${q.type === 'choice' && q.fact ? `<div class="pq-guess"><span>My guess</span>${esc(q.fact)}</div>` : ''}
    ${q.type === 'file' && now ? `<label class="drop">${icon('upload', 20)}<b>Drop a PDF or screenshot, or tap to choose</b><span>Or just type the answer below</span><input type="file" accept=".pdf,image/*" data-pfile="1"></label>` : ''}
    ${q.done ? `<div class="fc-done">${icon('check', 13)} ${doneL[q.done] ?? 'Done'}</div>` : ''}</div>`;
}

// Short profile summary inside the chat (on phones it stands in for the side panel).
export function profSumCard() {
  return `<div class="fc prof-sum">${profSecs().map((x: any) => `<div class="ps-r ${x.facts.length ? '' : 'ps-none'}"><span>${esc(x.name)}</span><b>${x.facts.length || '–'}</b></div>`).join('')}
    <a class="fc-link" href="#/business">${icon('book', 13)} Open Your business</a></div>`;
}

export const fileCard = (c: any) => `<div class="fc file-c">${icon('file', 18)}<div><b>${esc(c.name)}</b><span>${c.size > 1e6 ? `${(c.size / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(c.size / 1e3))} KB`}</span></div></div>`;

// The profile beside the chat: fills in live as Flash reads.
export const seenAt = new Map<string, number>(); // when each fact first showed up while reading, for the fade-in
export function profPanel() {
  const P = S.prof;
  const steps: [string, string][] = [['site', 'Start'], ['read', 'Website'], ['ask', 'Questions'], ['review', 'Review']];
  const at = ['site', 'read', 'ask', 'review', 'done'].indexOf(requirementPhase(P.phase) ? 'ask' : P.phase);
  const secs = profSecs();
  const all = secs.flatMap((x: any) => x.facts);
  const guesses = all.filter((x: any) => x.guess).length;
  const now = Date.now();
  const reading = P.phase === 'read';
  const current = P.qs[P.qi];
  const secHTML = secs.map((x: any) => `<section class="pf-s ${x.facts.length ? '' : 'pf-s-none'}"><div class="pf-sh"><b>${esc(x.name)}</b>${x.facts.length ? `<span>${x.facts.length}</span>` : ''}</div>
    ${x.facts.length ? x.facts.map((ff: any, i: number) => {
      if (reading && !seenAt.has(ff.text)) seenAt.set(ff.text, now);
      const age = reading ? now - (seenAt.get(ff.text) ?? 0) : 9e9;
      const key = `${x.id}:${i}`;
      // Editable once the read is done (app 1.16.2): click a fact to correct it, × to remove it. Saved like Your business.
      if (!reading && S.editFact === key) return `<div class="pf-f editing"><textarea class="ta" id="fact-edit" rows="3" aria-label="Edit this fact">${esc(ff.text)}</textarea>
        <div class="pf-ea"><button class="btn sm primary" data-act="saveFact" data-arg="${key}">Save</button><button class="btn sm ghost" data-act="cancelFact">Cancel</button></div></div>`;
      return `<div class="pf-f ${ff.guess ? 'guess' : ''} ${age < 1800 ? 'new' : ''}" ${age < 1800 ? `style="animation-delay:-${age}ms"` : ''}>${reading ? `<p>${esc(ff.text)}</p>`
        : `<button class="pf-t" data-act="editFact" data-arg="${key}" title="Edit this fact"><p>${esc(ff.text)}</p></button><button class="pf-x" data-act="delFact" data-arg="${key}" aria-label="Remove this fact" title="Remove">${icon('x', 12)}</button>`}<span>${ff.guess ? '<em>Guess</em> · ' : ''}${esc(ff.src ?? '')}</span></div>`;
    }).join('')
      : `<div class="pf-empty">${reading ? 'Nothing yet' : current?.section === x.id && !current?.done ? `${mark(12)} Asking you` : 'Nothing saved yet'}</div>`}</section>`).join('');
  return `<aside class="prof-panel" aria-label="Business profile">
    <div class="pp-h"><span class="r-ic ic-ok">${icon('book', 16)}</span><div class="grow"><b>${esc(bizName())}</b><span>${esc(S.business?.line || S.business?.site || 'Fills in as Flash reads')}</span></div></div>
    <ol class="pp-steps">${steps.map(([id, l], i) => `<li class="${i < at ? 'done' : i === at ? 'on' : ''}">${i < at ? icon('check', 11) : `<i>${i + 1}</i>`}${l}</li>`).join('')}</ol>
    <div class="pp-stats"><span><b>${all.length}</b> facts</span><span><b>${guesses}</b> guesses</span></div>
    <div class="prof-body">${secHTML}</div>
    ${P.phase === 'review' ? `<div class="pp-f"><button class="btn sm primary" data-act="say" data-arg="Confirm facts" ${profileBusy.has(S.chatId) ? 'disabled' : ''}>Confirm facts</button></div>` : ''}
    <a class="pp-f" href="#/business">Open Your business ${icon('arrow', 13)}</a>
  </aside>`;
}

// ---------------------------------------------------------------- home
