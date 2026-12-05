# Game plan: the loop, then a smaller codebase, then the new frontend

Written 2026-12-02 (Swayam with Claude). This covers the work before FlashForward goes to production. The day-to-day
status of each workstream stays in [PLAN.md](PLAN.md); this file is the plan for these phases and the decisions behind them.

## Decisions so far

| Topic | Decision |
|---|---|
| Where it runs | Local only today. Later both local (open source, on the owner's Mac) and hosted (businesses use us online, jobs run on our machines). Hosting is not designed yet; this plan only keeps the door open. |
| The loop | **One shared loop for every business.** Each business has its own loop settings; the loop checks them on every job. No loop per business: the machine and the Claude account are shared, so one place must decide what runs. |
| Loop settings | **Per business**: quiet hours, time zone, Claude runs per day, pause (later: per-step overrides). **App-wide**, only what belongs to the machine: how many jobs run at once, how often to check and plan. |
| Backend | Stays Node, as it is: API, loop, Postgres, `claude -p`. |
| Frontend | **Next.js with React**, built as a static export and served by the Node server, so it is still one process and `npm start` locally. Same `/api/...` calls as today. When hosted, the same app is deployed on its own and points at the hosted API. Done **after** the loop is frozen. |
| Marketing site | Stays Astro. |
| Order | Task 1 (the loop) → Task 2 (smaller codebase) → frontend. Each one ships on its own. |

## Phase 0: a safety net (½ day) — done 2026-12-02

There are no tests today, so every later phase starts here.

1. A test setup with Node's built-in runner (`node --test`, no new dependency), against its own test database
   (never `data/postgres`).
2. The loop takes its list of tools as a parameter, so tests can give it fake steps (instant, slow, failing, thinking).
3. The quiet-hours and daily-limit checks take "now" as a parameter, so tests can set the time.
4. First checks for how the loop works **today**, so the changes in Phase 1 can be compared with them:
   a job booked for later doesn't start early; a crashed job is picked up again; a failed job is retried once;
   Stop works on a waiting and on a running job; a paused business runs nothing; the daily limit holds.
5. `npm test` runs them; `npm run check` stays as is.

## Phase 1: the loop for several businesses (Task 1, 2–3 days) — done 2026-12-02

### 1a. Quick fixes
- **"Scheduled for Wed 9 Dec, 7:30 pm"** on a job booked for later, instead of "Waiting for Flash to finish other work".
  "Waiting behind <job> for <business>" only when it's due and something else is running.
- Decide and test whether a retry uses a second slot of the daily Claude limit (proposal: no, a retry is the same job).

### 1b. Settings per business
- Move **quiet hours** from the app-wide `settings` table into each business's `settings`, with a **time zone**
  (default `Asia/Kolkata`). A migration copies today's app-wide value into every business.
- **Claude runs per day**: Light / Normal / Busy, or **Custom** with a number. The numbers come out of the code.
- The daily count uses the business's own day (midnight in its time zone), not the database's.
- One file, `src/loop-settings.ts`, lists every setting: default, allowed range, description, per business or app-wide.
  The API, the page and the CLI all read it. Values outside the range are refused.
- The loop reads settings on every check, so a change works without a restart.

### 1c. Fair turns and two lanes
- **Two lanes**, so quick jobs never wait behind long ones:
  - **Quick**: posting, measuring results, refreshing tokens (seconds, often booked for a time).
  - **Long**: Claude jobs, SEO crawls, Reels.
  A step can say `lane: 'quick' | 'long'` (an addition to `Step`, so 1.x allows it). Without it: a step that thinks or
  whose time limit is over 5 minutes is long; the rest are quick.
- **How many at once**, app-wide per lane. Locally 1 quick + 1 long by default.
- **At most 1 running job per business per lane**, so one business can't fill the machine.
- **Picking order** inside a lane:
  1. jobs you started yourself from the dashboard;
  2. jobs booked for a set time (a scheduled post);
  3. everything else, **in turn by business**: the business that ran least recently goes first.
- The rule checks (paused, quiet hours, daily limit) move out of the one big SQL query into plain code that works out
  which businesses are blocked right now; the query just skips them. Easier to read and to test.
- The loop runs jobs in its lanes side by side instead of one after another; leases, recovery, Stop and the sleep
  handling keep working per job.
- App jobs that belong to no business (the daily agent CLI check) keep working.

### Left for later phases
- ~~App version 1.1.0 and Social 1.1.0~~: no bump (decided 2026-12-02); noted in the changelogs.
- The Loop page shows each waiting job's reason (quiet hours, limit reached, waiting behind…): Phase 2. Today the run
  card says "Scheduled for…" or "Waiting for its turn".

### 1d. Checks
Every rule above gets a check in `npm test`, plus: business A's 10 due jobs don't hold up business B; a 75-minute job
doesn't delay a scheduled post; quiet hours in one business don't stop another; changing a setting works at the next check.

## Phase 2: the Loop page and CLI (Task 1, 1–2 days) — done 2026-12-02

Built in today's dashboard code (it moves to React in Phase 5 with the rest).

- **Settings → Loop** for the open business:
  - its settings: quiet hours, time zone, Claude runs per day, pause;
  - what's running now and what's waiting, each with why ("Scheduled for…", "Quiet hours until 7:00",
    "Today's limit reached (10 / 10)", "Waiting behind…");
  - Claude runs used today; when the next planning happens.
- **Settings → Engine** (app-wide): jobs at once per lane, how often to check and plan. Marked as affecting every business.
- CLI: `npm run ff -- loop` (the open business's loop), `npm run ff -- loop set <key> <value>`, `--app` for engine settings.
- Kept in code, not settings: the lease length and the sleep detection. A wrong value there can post twice.

## Phase 3: freeze the loop (½ day) — written up 2026-12-02; real-account run pending

- Done: the loop's rules are in [AGENTS.md → The loop](AGENTS.md#the-loop): what a module can rely on (lanes, picking order, settings,
  retries), and that a change to the loop must keep `npm test` passing.
- ~~App version 1.1.0~~ Decided 2026-12-02: stays 1.0.0; the changes are noted in the changelogs under 1.0.0.
- Run it for a few days with Pillar's real posts before calling it frozen.

**After this, the numbers stay adjustable; the rules don't change without a new check.**

## Phase 4: a smaller codebase (Task 2, 2–3 days) — A, B, C, D done 2026-12-02; E is Phase 5

Today: about 18,400 lines of TypeScript. The biggest files: `web/src/main.ts` 2,408, `modules/social/module.ts` 1,641,
`modules/seo/page.ts` 1,277, `modules/social/page.ts` 1,031.

1. **Measure**: a report of unused files, exports, routes and CSS (`knip`, run once with `npx`, not added to the project).
2. **Cut** what nothing uses. One area per commit; `npm run check`, `npm test`, `npm run versions` each time.
3. **Split `modules/social/module.ts`**: one file per step under `lib/`, as SEO & AEO already does.
4. **Shared once**: where Social and SEO each built the same thing (live run cards, approval cards, Chrome handling),
   move it into the core. Only with Harsh's agreement for anything in SEO or shared files.
5. Check by running the real flow after each area: idea → post → approve → scheduled → posted.
6. `main.ts` is **not** split by hand here: Phase 5 replaces it screen by screen.

Rules: behaviour stays the same; fixes go in separate commits from clean-ups; SEO files untouched unless Harsh agrees.

### Research (2026-12-02): what there is to shrink

Measured with `knip` (unused files, exports, dependencies), `jscpd` (copy-paste) and a scan of the CSS, all run once
with `npx`, nothing added to the project. About 12,300 lines of TypeScript and CSS in `src/`, `web/src/` and `modules/`.

- **No unused files, no unused dependencies, almost no copy-paste** (0.1%). The size is mostly real features.
- **A. Dead code (safe):** 8 exports nothing uses (incl. a leftover sample `HISTORY` in SEO's `page-data.ts`), the old
  `/api/b/<id>/social/<step>` route and its `api.social()` caller, about 40 unused CSS classes (about 90 rules in
  `app.css`). About 150 lines.
- **B. Sample data in SEO & AEO (Harsh's)** (done 2026-12-02 with Swayam's OK: `page-data.ts` deleted, empty states instead, about 270 lines and 36 CSS rules gone): `modules/seo/page-data.ts` (242 lines) is a made-up store ("Saffron &
  Clay") that 17 parts of the SEO pages still read. Replacing it with real data or empty states is Harsh's call.
- **C. Social wired into the core** (done 2026-12-02: `src/approvals.ts`, hooks `approved {now, retry}` and `decided`, 8 checks; the ~40 Social lines in `main.ts` wait for Phase 5): `server.ts` imports 4 Social functions, skips the `approved` hook for Social in 2
  places, and has a Social-only route; `cli.ts` imports `afterApprove`; `main.ts` has about 40 Social-only lines. Moving
  these onto the module hooks (`approved`, `routes`, `review`), as SEO does, makes the core the same for every module.
  Touches posting, so it needs its own checks first.
- **D. Split `modules/social/module.ts` (1,642 lines)** (done 2026-12-02: 517 lines left; `lib/shared, making, write-post, posting, lessons, calendar, routes`; same lines, moved): about 700 lines of helpers, the steps (about 560; `write_post`
  alone 246), routes (about 225) and `plan` (about 67) into `lib/steps/`, `routes.ts`. Same code, easier to work on.
- **E. `web/src/main.ts` (2,444 lines):** actions 457, Ready for you 309, the business-profile task 253. Left for Phase 5,
  which replaces it screen by screen.
- **Not worth doing:** squashing migrations (they've run on every copy), removing `export` from things only used in
  their own file (cosmetic), merging the three small `esc`/`call` helpers.

## Phase 5: the frontend on Next.js (after Phase 4, about 1–2 weeks, in steps)

Folder layout (decided 2026-12-02): `frontend/` inside this project (one `package.json`), with the shell in
`frontend/app/`, screens in `frontend/screens/`, shared parts in `frontend/components/`; each module's React screens in
`modules/<id>/ui/`. `web/` stays until the last screen has moved.

- **1a (done 2026-12-02):** Next.js 16 builds the dashboard into `frontend/out`; today's screens (`web/src`) run unchanged
  inside its one page; the server serves `frontend/out`; `npm run dev` = server on :4390 + `next dev` on :4391 passing
  `/api`, `/media`, `/file` and `/health` through. `npm start` builds only when the dashboard changed. esbuild removed.
  Watch out: the shell's `NODE_ENV=development` breaks `next build`; `scripts/build.ts` sets `production` itself.
- **1b (done 2026-12-02):** the shell is React (`frontend/app/shell.tsx`): sidebar, top bar, phone tab bar, business
  switcher. `web/src/main.ts` draws only the screens, the Flash dock and the welcome page, into its own elements
  (`els`), which React places in the shell (`Mount`); React re-renders whenever `render()` runs (`shell.subscribe`).
  React's buttons keep `data-act`, so the old handlers still work.
- **2 (done 2026-12-02):** the whole Settings screen is React (`frontend/screens/settings/`). The loop (The loop now,
  Engine, Claude runs used today) is React's own state and API calls (every 10 s while open); `web/src/loop.ts` is gone.
  The business's settings still change through the old handlers (`data-act` / `data-change`) and save with `api.sync`,
  until the dashboard's state moves to React. A screen moves by adding it to `SCREENS` (shell.tsx) and `REACT_ROUTES`
  (main.ts). Next: step 3, Ready for you, Flash chat, Activity, Your business, Connectors.
- **3 (done 2026-12-02): every screen is React.** Connectors, Marketplace, Your business, Competitors (with the live
  run card, `components/RunCard.tsx`), Home, Usage (its own data; `web/src/usage.ts` gone), Ready for you, the tool
  pages, Flash (page and dock) and the welcome page. `web/src/main.ts` (2,444 lines before Phase 4, 1,628 now) draws
  nothing: it keeps the state and handles every button (`data-act`, `data-form`, `data-change`), and React reads it
  (`lib/legacy.ts`). What stays HTML: modules' views, previews, review parts and chat cards (their contract, 1.x),
  and a few core chat cards with their own inputs (connect a service, the profile's questions and summary, Allow /
  Deny, a file) and the profile panel (`shell.cardHTML`, `shell.profPanel`).
  How it works: React draws at once when the old code calls `render()` (`flushSync`), so its `focus()` calls work;
  inputs the old handlers read must be uncontrolled (`components/ui.tsx`). Unknown links open Home. Modules can give a
  React page (`register(id, { ui })`). `window.ff` (dev only) is the state, for trying a screen with made-up data.
- **4a (done 2026-12-03): `web/` is gone; the whole dashboard is in `frontend/`.** `web/src/main.ts` is split by what
  it does into `frontend/lib/dashboard/` (store, routing, actions, flash, tasks, profile, rivals, connect, runs,
  social, businesses, index: 13 files, the same code); `api.ts`, `data.ts`, `icons.ts`, `logos.ts` and the module
  registry (`lib/modules/`) moved to `frontend/lib/`, the styles to `frontend/styles/app.css` (with the fonts, in
  `app/layout.tsx`). Modules import `register` from `frontend/lib/modules/index.ts` now.
- **4b (done 2026-12-03): buttons as React.** Every button and form in the core screens calls its action directly:
  `onClick={shell.on('<action>', arg)}`, `onSubmit={shell.onForm('<form>')}` (`lib/dashboard/actions.ts`: `runAct`,
  `submitForm`); none of them uses `data-act` / `data-form` any more. The document listeners stay for modules' HTML
  (their views, previews, review parts and chat cards: the 1.x contract) and the few core cards still drawn as HTML.
- **Next (4c):** the last HTML cards (connect a service, the profile's questions and summary, Allow / Deny, a file,
  the profile panel) as components. Then Social's pages as React (`modules/social/ui/`), and SEO's when Harsh decides.

- `web/` becomes a Next.js app (React, App Router) built with static export; the Node server serves its files and
  keeps every `/api/...` call as it is.
- One catch-all page with routing in the browser (static export can't build a page per business id).
- Development: `next dev` on its own port, passing `/api` through to 4390. `npm start` rebuilds the frontend only when it changed.
- **Step by step**, never a big switch:
  1. The shell (sidebar, business switcher, routing), with today's screens shown inside it unchanged.
  2. Settings → Loop and Engine (new and small: the first React screens).
  3. Ready for you, Flash chat, Activity, Your business, Connectors.
  4. Social posts pages.
  5. SEO & AEO pages, when Harsh decides.
- Modules: `register()` gets a new option to give React components; HTML-string views keep working through 1.x.
- New dependencies, to confirm when we start: `next`, `react`, `react-dom` (and maybe `zod` for checking API input).

## Phase 6: bring in Harsh's features (branch `harsh-newchanges`, commit `d00b2ca`), on top of platform/v1 — done 2026-12-03

Written and approved 2026-12-03 (decisions below). Harsh's branch is one commit (49 files, +4,700 lines) made from 1.0.0, before
Phases 0–5. We don't merge it: about two-thirds of it is new backend files that carry over as they are, and the rest is
dashboard code in `web/src/main.ts`, which no longer exists. We add his features as small commits here instead. Where
there's a simpler way to get what he wanted, we take it. Each step passes `npm run check`, `npm test`,
`npm run versions` and `npm run build`. SEO & AEO is Harsh's module, so in SEO files we keep his code and only adapt it.

Migrations don't need renaming: they run when they arrive (`checkOrder: false`).

### 6A. Choosing the agent CLI: Claude Code, Codex or Antigravity (backend)
- Take as they are: `src/agents.ts` (the choice, saved in `settings.agent_setup`), `src/other-agents.ts` (Codex /
  `agy` in a read-only sandbox), `src/agent-setup.ts` (connect and check), `src/chrome.ts`, `src/chrome-session.ts`,
  `src/chrome-mcp.ts` (the dedicated FlashForward Chrome profile for Codex and Antigravity), and the `/chrome-check/`
  and `/chrome-download-check/` pages and `GET/POST /api/agent` in `server.ts`.
- `brain.ts`: `think()` uses the saved agent. **Keep `--safe-mode` for Claude's Chrome runs**: tested 2026-12-03
  (Claude Code 2.1.334), `--safe-mode --chrome` still loads Claude in Chrome (connected, 20 tools). Take his
  `--no-chrome` on runs without a browser and his cleaner abort handling.
- Usage: `codex` and `agy` as services, `unreported` cost (migration `agent_usage`), totals across agents.
- The daily agent check, `ff status` and `/health` name the chosen agent.
- **Changed from his version:** "no first business before the agent is set up" is checked in the dashboard's flow and
  the API route, not in `store.addBusiness`, so `npm test` and `ff add-business` keep working.
- Allow / Deny working chats still need Claude Code; with another agent they say so (as in his branch).
- Checks: think() picks the saved agent; a Chrome step without Chrome connected fails with the Settings hint.

### 6B. The agent setup screens (React)
- First start: choose the agent → its answer is checked → connect Chrome or **Set up later** → add the business.
  A new screen, `frontend/screens/setup/`, in place of today's welcome-page name box when no agent is saved.
- Settings → **Agent and Chrome**: change agent, check again, connect or reset Chrome. In place of "Your own agents".

### 6C. The business profile interview, with the chosen agent
- Take `src/profile.ts` (each turn: the agent reads the facts and the owner's reply, saves and corrects facts, asks
  the next question) and `POST /api/b/<id>/profile` and `/profile/confirm`, plus `store.applyProfileFacts`.
- **Changed from his version:** the site read, file reads and the interview use the owner's agent, not always Codex.
  Codex returns the turn through `--output-schema`; Claude and Antigravity get the same JSON shape asked for in the
  prompt and checked before saving.
- The new Your business section **Must include** (and "Never say" explained in prompts).
- The site read stops asking its fixed 4–5 questions; the interview asks them instead.
- Dashboard: `frontend/lib/dashboard/profile.ts` moves to the interview. Its cards were already the next Phase 5 step
  (4c), so they become React components at the same time.

### 6D. SEO's first pass never stalls (instead of "runs that wait for other runs")
His goal: the first keyword research and the checks after it run in order, soon after setup, and stopping one
doesn't strand the rest. His way booked all six jobs at fixed times with "wait for these jobs" links; a failed job
left the jobs after it queued forever until the owner rescheduled it by hand. Today on platform/v1 it's worse than he
found it: a stopped or failed first research is never queued again, everything after it needs its keywords, so SEO
stops silently; and the first rankings, top-pages study and game plan wait for a Monday.

**Rule: a step is queued only once the step before it is done.** Nothing ever waits in the queue on another job, so
nothing can be stranded. The order stays where it already is, in SEO's `plan()`.

The first pass (after it, each step goes back to its normal schedule):

| When | Queued |
|---|---|
| Site connected | audit |
| audit done | keyword research |
| research done | buyer questions, and the first rankings check (no waiting for Monday) |
| questions done (and approved, as today) | AI answer check |
| rankings done | top-pages study |
| AI check and study done | game plan |

When a step goes wrong (first-pass steps: research, questions, rankings, study, game plan):
1. The loop's own retry, once, 5 minutes later (unchanged).
2. Still failing, or stopped by the owner with plain Stop: `plan()` queues it again **the next morning** (09:00 on the
   business's clock, after quiet hours), one try a day.
3. After **3 failed days**, no more tries: a Flash task in Ready for you, "<step> keeps failing", with the last error
   and **Try again** (starts it now). So a broken step never uses Claude runs every day unseen.

Core changes (each with a loop check in `npm test` first, since the loop's rules are frozen):
- **Stop and run again at…** on any job: Stop plus the same step queued at the chosen date and time (on the
  business's clock). In the run card, Activity and Settings → The loop now; `ff stop <run> --at <time>` in the CLI.
  Plain Stop stays as it is.
- **When a job finishes, ask its tool's `plan()` again for that business** and start what's now due, so the first
  pass flows in one go instead of a step every 15 minutes. The 15-minute plan stays as it is. Added to The loop's
  rules in AGENTS.md.
- His guards on finishing a run (`AND status = 'running'`), so a stopped run can't be marked done or failed later.

Not built: a "Run first checks at…" choice. The first pass starts when the site is connected; a step that needs
Chrome signed in fails, tries again the next morning and becomes a Flash task, and the owner can move any job with
Stop and run again at…

**Not taken from his branch:** `runs.depends_on` (+ migration `run_dependencies`), `scheduleRuns`, `rescheduleFirst`,
the fixed +45/+60/+140/+195 minute schedule and `scheduleResearchAndChecks` (no screen calls it).

### 6E. SEO: Google setup (Search Console, Keyword Planner)
- Debug Chrome uses the shared Chrome driver (`src/chrome.ts`); the download check; reports read from FlashForward's
  own download folder (no macOS Downloads access needed).
- Search Console: upload the ZIP export (`lib/gsc-export.ts`, migration `seo_gsc_upload`), daily totals from
  Chart.csv, 28-day data kept when other ranges are missing.
- Keyword Planner (`lib/planner.ts`): reuse an open tab, remember the Google Ads account per business. Flash types the
  keywords and market into Keyword Planner (only on `ads.google.com`).
- The setup chat explains which Chrome profile and which Google account (`taskHelp` in `/chat`).
- `page.ts`, `page-setup.ts`, `page.css`: his changes on top of ours (Phase 4B removed the sample data).

### 6F. SEO: Backlinks (directory listings)
- The catalog (`directories.json`, 1,077 directories, 320 KB), matching directories to the business
  (`backlink_qualify`), the submission kit drafted around the target keywords (`backlink_kit`), the Ready for you
  task, the **Backlinks** tab, daily batches the owner approves, paid directories only on request, the site badge as a
  normal site fix, and checking the listing is live (`backlink_verify`). Migrations `seo_backlinks`,
  `seo_backlink_fit`.
- Submitting (`backlink_submit`): Flash fills in directory forms in Chrome with the business's details, only for
  directories in a batch the owner approved. Decided 2026-12-03: as he built it (the first time Flash types into
  other sites; only approved batches).

### 6G. Docs, versions, and Harsh
- AGENTS.md (first time, the agent choice, Chrome, the profile interview, Stop and run again), README, changelogs;
  the app and SEO versions (one minor each for what's new, not his 1.1–1.5 one by one).
- Tell Harsh: his branch is in, `harsh-newchanges` can be dropped, and what changed from his version and why (6A
  gate, 6C agent, 6D, safe mode). He starts his next work from platform/v1.

**Order:** 6A → 6B → 6C, then 6D, 6E, 6F (each on its own), then 6G. 6A–6C are about 2 days; 6D about 1; 6E and 6F
about 1–2 each, mostly porting his pages.

**Decisions (2026-12-03):**
- Merge or port: port, as commits on platform/v1; his branch is dropped after 6G.
- Safe mode stays on for Claude's Chrome runs, as for every run except the Allow / Deny working chats (as today);
  tested: Claude in Chrome works with it.
- The profile interview and site read use the owner's chosen agent, never a fixed one.
- Backlinks submit directory forms in Chrome as he built it, only for batches the owner approved.
- SEO's first pass: steps queued when the step before is done; retry next morning; a Flash task after 3 failed days;
  Stop and run again at…; plan again when a job finishes. No job dependencies in the loop.

**Status (2026-12-03): all of 6A–6G done**, as commits ec3dae4 (6A), 86439a5 (6B), c1d098d (6C), 63bf025 (wording),
f5c9e14 (6D), c8168b1 (6E + 6F, one commit: they share the one `module.ts` merge) and the docs commit (6G). App 1.1.0,
SEO & AEO 1.1.0. `npm test` 75 checks. Tried in a sandbox (throwaway Postgres, own data folder): the agent setup, the
profile interview on Claude Code, Stop and run again at… (dashboard and CLI), the SEO tabs and the Google setup chat.
Not done or not tried yet:
- the profile interview's cards are still HTML from `lib/dashboard/profile.ts`, not React (Phase 5 step 4c);
- not tried on real accounts: Google setup and Backlinks submitting in Chrome, and Codex / Antigravity end to end
  (their structured answers were tried on their own);
- Backlinks has no checks in `npm test` yet (Harsh's branch had none).

## Phase 7: Social posts UX pass (before production)

Written 2026-12-04 (Swayam with Claude). Social posts is what we sell, so every tab should show the owner what Flash
did for them, in plain words, without walls of text.

**Done (Social 1.1.0, 2026-12-04):**
- **Overview**: the weekly-loop stepper, this week's counts, and what Flash learned.
- **Plan**: the week first, days to post on, plain wording, and presets for how posts end.
- **Brand**: moved to Styles, with palettes and two preview slides.
- **Calendar**: month tiles and the day drawer (1.0.1).
- **Ideas & Research, Results, Setup, Styles library** and the cross-tab items: 7A–7E below, all done.
- **Fixes**: the "Review" button in list rows (app 1.1.1), and dark mode checked on all of the above.

**The steps** (all done 2026-12-04). Each step passes `npm run check`, `npm test`, `npm run versions` and `npm run build`,
and is checked in the browser on desktop and phone, light and dark.

### 7A. Ideas & Research (the worst one: about 5,000px, mostly text) — done 2026-12-04 (now about 2,100px; lessons and competitors' posts moved)
- **The next two weeks.** Each idea prints its angle and the full text of every finding it cites as one paragraph
  (up to 8 lines). Change it to:
  - the title and the angle on one line;
  - a "Based on 3 findings" chip that opens them;
  - a single action that matches the state: Review, Open, or **Write an idea** on "No idea yet" days.
  - This list repeats the Calendar's days, so keep it short: the ideas, not the calendar.
- **What Flash found**:
  - tabs by kind (Moments, What buyers say, Trends, Competitors), with counts;
  - 5 findings each, then "Show all";
  - the source as a short domain link;
  - "used" as a quiet tick, not a chip;
  - the last research date next to "Research again".
- **Competitors' posts** move here from Results: they are research, not our results.
- **Lessons and your rules** move to Results (see 7B).
  - Today "From your choices" is a raw log with repeats (the same post "Approved" four times).
  - It should show your rules (editable) and Flash's lessons. The log goes into a folded "History".

### 7B. Results — done 2026-12-04
- **A summary on top**:
  - posts this week, total reach, and the best post (the same numbers as the Overview's Measure step);
  - each post's main number, chosen by its purpose (saves for Teach, shares for Entertain…), as today.
- **By purpose / By style** tables: hide them until there are about 6 measured posts ("Comparisons appear after 6
  posts"). Posts from before the Plan say "Before the plan" instead of "–".
- **What Flash learned** (moved from Ideas & Research): the latest lessons and what they changed in the Plan, with
  Learn now. It matches the Overview and the Plan's tuning note.
- Posts you put up yourself: make "log numbers" a visible button on the post's row.

### 7C. Setup — done 2026-12-04 (not "used in N posts": posts don't record which photos they used yet)
- **A status line on top**, e.g. "Ready: Flash makes pictures and posts on Instagram on its own". Each connection says
  what it unlocks, with Manage.
- **Product photos**:
  - one tile shape (4:5, cropped), with no repeated captions ("Pillar: Best Indian …" ×24);
  - the name shows on hover, and the × only on hover;
  - select several to remove at once;
  - "used in N posts" where we know it.
- **Remove "How Social posts works"**: the Overview's loop says this now.

### 7D. Styles library — done 2026-12-04
- **One grid with filters** in place of a heading per group (most groups have 1 style). The group becomes a filter
  next to Ready / Coming / Formats / Purpose.
- **"Coming 71"**: one compact list, not full cards.
- **Each style shows how it's been used**: "Used 3 times · best: 120 reach", from the posts' `style`.
- **The on/off switch gets a label** ("Flash can use it").

### 7E. Across the tabs — done 2026-12-04 (one label per step: Research now, Write ideas, Study competitors, Learn from results)
- ~~**Tab order**~~: Overview, Calendar, Ideas & Research, Plan, Styles, Results, Setup (done 2026-12-04).
- **The same words for the same action** everywhere: Review (waiting for you), Open (anything else), Write an idea.
- **Empty states** for a new business on every tab: what will appear, and when.
- **The floating "Ask Flash" button** must not cover the last row of a table (padding at the bottom of the page).

**Decided 2026-12-04:**
1. Lessons and your rules move to Results.
2. Competitors' posts move to Ideas & Research.
3. Tab order (Swayam's): Overview, Calendar, Ideas & Research, Plan, Styles, Results, Setup. Done.

## Later: hosting (not designed yet, kept in view)

What Phases 1–5 already prepare: one shared queue that several machines can work from, settings per business with time
zones, a frontend that can be deployed on its own. What hosting will still need:
- Claude through **API keys** (Anthropic's terms don't allow serving other businesses on a Claude subscription);
  the brain must switch between `claude -p` and the API. The `usage` table already records cost per business.
- Logins and accounts; keys encrypted in the database; each job isolated from other businesses' files and keys.
- Files in object storage instead of `data/businesses/<id>/`.
- Replacements for Claude in Chrome (the owner's own Chrome isn't on our servers).
- Who pays for Claude: each business's own key, or us and we bill.

## Open questions

1. ~~Retries and the daily limit~~ Decided 2026-12-02: a retry doesn't use a second slot.
2. ~~Default lanes~~ Decided 2026-12-02: 1 quick + 1 long locally.
3. ~~Per-step overrides~~ Decided 2026-12-02: after the freeze (1.2).
4. ~~Harsh~~ Decided 2026-12-02: no heads-up needed now; his agent picks up the core changes when he merges.
