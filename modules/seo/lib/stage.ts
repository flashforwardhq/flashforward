// Where a site is (SEO 1.5.0, the owner's rule of 2026-12-05). A site that has done SEO for years and a site that
// started last week need different months: the first needs its pages improved and only a few new ones for real gaps,
// the second has almost nothing to improve, so new pages are the work. Plain code reads the stage from the numbers
// each time research runs, and the research and the first report say which stage and why.
//
//   starting     under 15 pages, or under 1,000 Search Console impressions in 28 days (or none)
//   established  50 pages or more and 5,000 impressions or more in 28 days
//   growing      in between
//
// The owner's "New pages a month" (Setup → Settings) wins when set; "Auto" (null) uses the stage's number.
// This file imports no app code, so its test needs no database.

export type Stage = 'starting' | 'growing' | 'established';

export const STAGE = {
  starting: { label: 'Starting', newPages: 10, newTargets: 10, activeCap: 40, firstTargets: [8, 10] },
  growing: { label: 'Growing', newPages: 6, newTargets: 8, activeCap: 40, firstTargets: [8, 12] },
  established: { label: 'Established', newPages: 6, newTargets: 8, activeCap: 50, firstTargets: [10, 15] },
} as const;
// Every new page is for one target search, so a stage's new targets a month are at least its new pages (owner's
// numbers of 2026-12-05: Starting 10 pages a month, Growing 6, Established 6). Growing and Established keep 2 more for
// searches an existing page takes.

export const STARTING_PAGES = 15, STARTING_IMPRESSIONS = 1000, ESTABLISHED_PAGES = 50, ESTABLISHED_IMPRESSIONS = 5000;
/** A new page isn't judged "stuck" before it has been live this long (unless it isn't indexed: that's a gate, fixed at once). */
export const NEW_PAGE_GRACE_DAYS = 60;

export type StageIn = { pages: number; impressions28: number | null; ownerNewPages: number | null };
export type StageOut = { stage: Stage; label: string; why: string; newPages: number; newPagesFrom: 'owner' | 'stage'; newTargets: number; activeCap: number; firstTargets: readonly [number, number] };

export function siteStage(i: StageIn): StageOut {
  const imp = i.impressions28 ?? 0;
  const facts = `${i.pages} page${i.pages === 1 ? '' : 's'}, ${i.impressions28 == null ? 'no Search Console numbers' : `${imp.toLocaleString('en')} Search Console impressions in 28 days`}`;
  const stage: Stage = i.pages < STARTING_PAGES || imp < STARTING_IMPRESSIONS ? 'starting'
    : i.pages >= ESTABLISHED_PAGES && imp >= ESTABLISHED_IMPRESSIONS ? 'established' : 'growing';
  const s = STAGE[stage];
  const byStage = s.newPages;
  const owner = i.ownerNewPages != null && Number.isFinite(i.ownerNewPages) ? Math.max(0, Math.round(i.ownerNewPages)) : null;
  return {
    stage, label: s.label, why: facts,
    newPages: owner ?? byStage, newPagesFrom: owner != null ? 'owner' : 'stage',
    newTargets: s.newTargets, activeCap: s.activeCap, firstTargets: s.firstTargets,
  };
}

/** What the stage asks of the month, for Claude (research) and the first report. */
export function stageAdvice(s: StageOut): string {
  const base = `Stage: ${s.label} (${s.why}). New pages this month: up to ${s.newPages}${s.newPagesFrom === 'owner' ? ' (the owner’s setting)' : ''}. Active targets: at most ${s.activeCap}.`;
  if (s.stage === 'starting') return `${base}
The site has few pages and little search data, so new pages are the main work. Choose the searches buyers make first
(they bring leads), then the ones people make while learning, and build depth on one main topic before spreading to
others. What kind of page each search gets (a product or service page, a comparison, a guide, a list) is never a rule:
it's the kind Google already ranks for that search. Choose specific, winnable searches (long, low competition); a new
site won't rank for big generic terms for a long time. Search Console shows little yet, so
targets come mostly from Keyword Planner, "People also ask" and what competitors rank for.`;
  if (s.stage === 'growing') return `${base}
Balance: new pages for real gaps in demand, and improving the pages that already rank at places 6 to 30.`;
  return `${base}
The site already has many pages and steady search data, so improving what exists wins most: targets come mostly from
Search Console (searches at places 8 to 30, or many impressions and few clicks). A new page only for a real gap: a topic
with demand where no page comes close. Also look for pages that compete for the same search (merge them), pages slowly
losing impressions (refresh them) and thin pages (fold them into a stronger one).`;
}
