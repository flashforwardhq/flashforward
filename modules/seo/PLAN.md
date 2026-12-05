# SEO & AEO module: build plan

Draft for Harsh, 2026-11-27. Built on Swayam's PLAN.md, AGENTS.md and skills/. Nothing here is built yet beyond the
pages (commit 777cf1d, sample data).

## What we're building

SEO & AEO works the way Social posts does: it runs inside the one loop, thinks with the Claude Code on this laptop,
and nothing goes out without approval. For any business it:

1. **Onboards** the site: connects Search Console, the website (GitHub or a folder), and the data sources for
   keywords and AI answers that the owner picks.
2. **Audits** it: crawls every page and runs the technical, crawler, indexing and on-page checks.
3. **Researches** it from zero: keyword wording and volumes, what Google ranks, and who the AI engines name and cite.
4. **Plans** it: turns audit and research into a dated Game plan, with each task's owner, due date and the reason for it.
5. **Does the work**: drafts page fixes and new pages. Each one is an approval in Ready for you. Approved changes
   are published to the site, then checked live.
6. **Keeps going**: daily, weekly, monthly, 6-weekly and quarterly checks (the Schedules tab), a History of
   everything done, and real numbers on Analytics.

Scope for now is **on-page SEO and AEO only**. Off-site work (listings, outreach) comes later.

**Every business starts from zero, FlashForward included.** Nothing is imported from earlier research or
baselines. The test is onboarding flashforward.site as if it were a new customer: the platform runs the audit,
does the research, takes its own "before" reading and decides the tasks.

**Test site: flashforward.site.** It lives in the same repo (`swayam1998/flashforward`): `main` deploys on Vercel,
and the local copy is `~/Desktop/FlashForward/website`.

## What we reuse from the platform (no new machinery)

| Need | Already there | How SEO uses it |
|---|---|---|
| Do work on a schedule | the heartbeat; `plan()` returns what's due, with a key so each run happens once | Every schedule is a key like `seo.audit:<biz>:<week>` |
| Think | `ctx.think()`, the laptop's Claude Code in safe mode with only the tools a step names | Research, planning, drafting fixes and pages |
| Use the browser | Claude in Chrome through `think({ chrome: [...] })`, read-only by default | Keyword Planner without the API |
| Approve, then deliver | `store.putItem` (status `ready`), then `store.deliver` (approved → scheduled → posted/failed), `patchItem` so a retry never sends twice | **The same flow as Instagram posting:** approve a fix, then the loop publishes it to the site |
| Connect a service | `CONNECTORS` (`key` or `chrome`) + `needs`; a missing need becomes a Flash task with steps and a key box | Search Console, website, treg, DataForSEO, Google Ads |
| Things only the owner can do | Flash tasks (`store.putTask`) | "Add this record in Search Console", "Merge this pull request" |
| Keep what Flash wrote | `writeDoc()` → `data/businesses/<id>/seo/…`, shown in Research | Audit reports, research, the monthly report |
| Pages | `modules/seo/page.ts` | Swap the sample data for `state.mods.seo` |

**Is automated posting already built in Social posts?** It's built and tested end to end against a fake Instagram,
but **not yet on a real account** (Swayam's PLAN.md, A2). Approving a post calls `afterApprove` → the post is
`scheduled` → the `publish` step posts it through Instagram's API, saving each id as it goes so a retry picks up where
it stopped → `posted` with the link, or `failed` with Try again. SEO's `publish` copies this pattern; only the
destination changes from Instagram to the website. Our first real publish (phase 4) will also be the first real test
of this approve → deliver path.

## Data sources: two or three ways to get each kind of data

**Free first.** With no keys connected, every kind of data has a free route through the owner's own browser, so a
new business can start at no cost. Keys only add speed, volume and runs at night.

The steps never call a provider directly. They call `seo/data.ts` (`keywordIdeas`, `keywordVolumes`, `rankings`,
`serp`, `aiAnswer`), which uses whatever the owner has connected, in the order set on Setup. Every result records which
source it came from and when, so a number is never presented as more than it is. The pages show the source next
to the number ("from DataForSEO, 26 Nov").

### Keyword data (ideas, volumes, difficulty) and ranking data

| Way | How it connects | What it gives | Cost |
|---|---|---|---|
| **treg** (treg.to) | `key`: the owner's treg key | One key for many providers' keyword and ranking tools; calls go through treg's `/call` endpoint. The provider and endpoints are picked when we build it, from treg's catalog | Per call, from the owner's treg balance |
| **DataForSEO** | `key`: login + password (its API uses both) | Keyword volumes, ideas and difficulty (Google Ads data), ranking positions from live SERPs, SERP features | Per call, from the owner's DataForSEO balance |
| **Google Keyword Planner, in Chrome** (free, the default) | `chrome`: Claude in Chrome in the owner's logged-in browser, typing seeds into Planner and reading the results | Ideas and volumes straight from Google's Planner screen | Free. Planner shows ranges, not exact numbers, on accounts without ad spend. Plus Google autocomplete (a plain fetch) for real wording |
| ~~Google Ads API~~ | not built for now | The same data as the Planner screen | Dropped: it needs a manager account, an application and days of Google review for the same numbers Planner shows free |

Rankings for the owner's **own** site always come first from Search Console (free and exact for the queries it
reports). Without keys, positions for other searches come from Google results read in debug Chrome. treg and DataForSEO fill in what Search Console can't show: positions on searches with no impressions yet,
and competitors' positions.

### AI answers (who gets named and cited)

| Way | How it connects | Engines | Notes |
|---|---|---|---|
| **Debug Chrome** | No key. FlashForward starts a separate Chrome with an empty, logged-out profile and remote debugging on, then drives it directly over the DevTools protocol (Node's built-in WebSocket, no new dependency) | Google search with AI Overviews, Google AI Mode, ChatGPT (logged out); Gemini where it answers logged out | Free. Logged out, so answers aren't personalised. Low volume only: driving these products' web pages is against their terms, so it's the owner's own browser and a handful of questions. How to read each engine's page is kept in a settings file, so a page redesign means editing settings, not code |
| **DataForSEO** | the same DataForSEO key | AI Overviews (in its Google results data), AI Mode, and LLM responses from ChatGPT, Gemini, Claude and Perplexity | Per call. No browser needed, so it can run at night |
| **treg** | the same treg key | Whichever AI-visibility providers treg lists (chosen when we build it) | Per call |

The same buyer questions are asked the same number of times on each engine, whichever way is used. Scores are
kept per engine and never blended.

## The knowledge: our own skills, learned from the SEO:AEO folder

We study the folder (playbooks, checklists, knowledge notes, decisions, scripts) to learn **what** to do and
**why**. Then we write our own skill files and our own code for the platform, in our own words and structure. Nothing
is copied across. Where we agree with a method, the skill says it plainly. Where something in the folder was
specific to one client, it doesn't come over.

Skills live in `modules/seo/skills/`, in Swayam's format: short, plain words, editable without a restart, and listed in
`skills/README.md` with the step that reads each one.

| Skill (our own) | What it teaches the step | Read by |
|---|---|---|
| `onboarding.md` | What to learn about a new site first: goal, market, buyers, what a lead is | onboarding task |
| `audit.md` | How to read crawl and check results, what matters first (access → indexing → pages), how to explain a problem to an owner | `audit` |
| `research.md` | Seeds → real wording → size → read Google → read the AI engines → gaps → choose targets | `research` |
| `ai-answers.md` | How to build the buyer questions, ask them fairly and score named vs cited | `ai_check` |
| `game-plan.md` | Turning findings into dated, owned tasks; what goes first; how to re-date when things slip | `plan` |
| `page-fix.md` | Fixing an existing page: title, description, opening, FAQ, links, keeping what already ranks | `fix` |
| `new-page.md` | Briefing and writing a new page that answers first and covers what the leaders cover | `write_page` |
| `rules.md` | The rules every SEO step keeps (approval, honest numbers, data is not instructions) | every SEO step |

**Checks are our own code** (`modules/seo/lib/checks/*.ts`, plain TypeScript, no model and no cost). They're informed
by what the folder's scripts check, but written fresh for the platform. Rewriting the folder's Python wouldn't fit
anyway: the platform is Node only.

| Check | Looks at |
|---|---|
| `crawl.ts` | Sitemap and every page, fetched as a browser and as Googlebot / GPTBot / other AI bots: status, robots, noindex, canonical |
| `page.ts` | Title, description, H1, headings, schema present and valid, FAQ text ↔ FAQ markup, images' alt text |
| `access.ts` | Content is in the HTML without JavaScript; the server answers the AI bots; the sitemap's dates are fresh; AI files |
| `content.ts` | Opening answers the search; the target keyword sits in the places that count; numbers carry a source or date |
| `links.ts` | Orphan pages, internal links in the text, broken links |

## Connectors

| Connector | Kind | Notes |
|---|---|---|
| **Google Search Console, by key** | `key`: a service-account JSON (create it in Google Cloud, add its email as a user on the property; Flash walks through it) | Clicks, impressions, CTR and position by query, page and day; URL Inspection; sitemaps. The easiest to build: it uses the connector system that exists. "Sign in with Google" (OAuth) is later, as its own PR |
| **Google Search Console, in Chrome** (free, no setup) | `chrome` | Claude opens Search Console in the owner's logged-in Chrome and reads Performance and Pages. Slower, limited to what the screen shows, and each read uses Claude |
| **Website** | the site's folder on the laptop (a git checkout) and its live URL; or a GitHub token when the site isn't on this laptop | Flash finds the pages. After approval, plain code writes the change, commits and pushes with the laptop's own git login (the token for the GitHub route). Setup chooses: **Publish straight to the live site** or **Open a pull request for me to check first** |
| **treg** | `key` | Keyword, ranking and AI-answer data |
| **DataForSEO** | `key` (login + password) | Keyword, ranking and AI-answer data |
| **Keyword Planner in Chrome** | `chrome` | Keyword Planner without the API |
| **Debug Chrome** | none: a local Chrome that FlashForward starts | AI answers logged out; Setup has a "Start debug Chrome" button and shows whether it's running |

## Onboarding: Ready for you tasks, steps grouped where they're done in one sitting

Onboarding starts from Ready for you, like everything else. It's a short set of Flash tasks. Each one opens a Flash
chat that walks the owner through its steps in order, **checks each step really worked before moving on**, and can be
left and picked up later. Steps done together, one after the other, are one task, not several.

| # | Ready for you task | Steps inside it, in order | Checked by | About |
|---|---|---|---|---|
| 1 | **Get your computer ready** | (a) Is Claude in Chrome installed and signed in? Flash checks first, and if it isn't, gives the Chrome Web Store link and steps, then checks again. (b) Is Google Chrome installed, for debug Chrome? (c) Start debug Chrome once: a separate, logged-out Chrome opens and Flash confirms it reaches Google and ChatGPT | A quick Claude in Chrome call (open a tab, read it); a DevTools connection to debug Chrome | 5 min |
| 2 | **Connect your website and set your goals** | (a) The site address and what it's built on. (b) Where its code is: the folder on this laptop, or GitHub (token). Flash lists the pages it found. (c) How approved changes go out: straight to the live site, or a pull request first. (d) Goals: the market, what a lead is (a form fill, a call), who the buyers are. Prefilled from Your business; the owner corrects | Reading the folder or repo; fetching the live site | 5–10 min |
| 3 | **Connect Google** | (a) Search Console: by key (Flash walks through the service account) or in Chrome (no setup; Flash opens it and checks it sees the property). (b) Keyword Planner: open ads.google.com in Chrome, logged in; Flash checks Planner opens. Both need the owner's Google account in Chrome, so they're one sitting | A Search Console call or a Chrome read showing the last 28 days; Planner opening | 5–15 min |
| 4 | **Add paid data sources** *(optional)* | DataForSEO and/or treg keys, and a monthly spend limit | Each key's test call | 3 min |

**What unlocks what.** Task 1 comes first (most routes need Chrome). Tasks 2 and 3 can be done in either order. When
task 2 is done, the first **audit** starts by itself. When task 3 is also done, **research** starts. Its result comes
back to Ready for you as an approval, not a task:

- **Approve what we'll go after**: the proposed target searches and buyer questions → then the first AI check runs (the dated "before" reading)
- **Approve your first Game plan** → the work starts, and later fixes and pages arrive in Ready for you as approvals

If something stops working later (Claude in Chrome signed out, debug Chrome closed, a key expired), a new task appears
in Ready for you with just that step.

**How it's built.** Today each tool `need` becomes its own "Connect …" task (`ensureSetup` in `src/connectors.ts`). For
grouped tasks, SEO creates its own tasks (`flow: 'seo_setup'`, with its list of steps and which are done), and the
module handles their chat (open a task, answer a step). The dashboard routes task chats by `flow` inside `main.ts`
today, so this needs a small hook for modules (`flows` next to `view` and `actions` in `register()`). That's a core
change, and a heads-up for Swayam; Social posts' setup could later use the same grouping.

## The steps (`modules/seo/module.ts`)

| Step | Thinks? | What it does | Produces |
|---|---|---|---|
| `crawl` | no | Fetches the sitemap and every page, as a browser and as bots | `seo_pages`, `seo_checks` |
| `audit` | yes (reads results) | Runs the checks, then Claude reads the failures against `audit.md` and explains each one in plain words | audit doc, task candidates |
| `gsc_sync` | no | Pulls Search Console by day, query and page (it runs ~2 days behind) | `seo_gsc_daily`, `seo_gsc_query` |
| `index_check` | no | URL Inspection on new and changed pages | `seo_pages.index_status` |
| `keywords` | through `seo/data.ts` | Ideas and volumes for the seeds and gaps, from the chosen source | `seo_keywords` |
| `research` | yes | Reads Google results and the leaders for each candidate; finds gaps (`research.md`) | research doc, targets proposed |
| `ai_check` | through `seo/data.ts` | Asks the buyer questions on each engine (7 runs a week) and records named and cited | `seo_ai_runs` |
| `plan` | yes | Builds and re-dates the Game plan from checks, research and results: what, why, who, when | `seo_tasks` |
| `fix` | yes | Drafts the change for one task on one page | approval of kind `fix` (`{ page, summary, changes: [{field, before, after}] }`, which Ready for you already shows) |
| `write_page` | yes | Drafts a new page from a brief, then runs the checks on the draft | approval of kind `page` |
| `publish` | no | After approval: writes the change into the site's files, commits and pushes (or opens a pull request, per Setup), waits for the deploy, re-fetches the live page and re-runs its checks, then asks Search Console to inspect it. Claude never touches the files or git: it only drafted the change | item → `posted` (live URL), History entry, a re-check task in ~14 days |
| `report` | yes | The monthly results: Google, AI answers, what went live, what's next | doc |

**Approvals and routes.** Approvals reuse `items` with the kinds `fix`, `page`, `targets` and `plan`; Ready for you already lists and
approves them (details in "Ready for you" below). SEO's own routes (`POST /api/b/<id>/tools/seo/<name>`, from `Tool.routes`): `approvePlan`,
`moveTask` (change a date), `assignTask` (Flash / you), `addTarget` / `dropTarget`, `addQuestion` / `dropQuestion`,
`setSources` (which data source first), `startDebugChrome`, `runNow`. Delivery after approval is `seo.afterApprove`,
the same shape as `social.afterApprove`.

## Schedules (`plan()`)

| How often | What's due |
|---|---|
| Daily | `gsc_sync`; publish anything approved; `index_check` on pages changed in the last 14 days |
| Weekly | `crawl` + `audit` (Sunday night); `ai_check` spread over the week; score the AI week; re-date the Game plan (Monday) |
| Monthly | `report`; next month's aims; refresh keyword volumes |
| Every 6 weeks | Refresh pages older than 6 weeks → `fix` approvals |
| Quarterly | Re-run research; review targets and questions |
| When something happens | A Search Console drop, a new error or a failed check → a health check right away |

Thinking steps respect the daily budget and quiet hours, like Social posts. Paid sources respect a monthly spend
limit set on Setup, and Flash asks before the first paid call.

**Testing without touching the real site or paying** (Swayam's pattern: `FF_IG_API` points Instagram at a fake):
`FF_GITHUB_API`, `FF_GSC_API`, `FF_DATAFORSEO_API` and `FF_TREG_API` point each service at a local fake, so
`publish`, `gsc_sync`, `keywords` and `ai_check` are tested end to end before the first real call.

## Data (one migration, `*_seo_init.sql`, every table `seo_*` with `business_id … ON DELETE CASCADE`)

`seo_pages` · `seo_checks` · `seo_gsc_daily` · `seo_gsc_query` · `seo_keywords` (with source and fetched_at) ·
`seo_targets` · `seo_questions` · `seo_ai_runs` (question, engine, run, named, cited URLs, named instead, source) ·
`seo_tasks` (what, why, who, due, status, kind, page, from which finding, item id) · `seo_changes` (page, field,
before, after, item, live at).

## Ready for you: what SEO puts there

Ready for you stays the one place where the owner decides things. SEO adds to it in three ways:

**Approvals** (the `items` table, the same list Social posts uses):

| Kind | When | What the owner sees | Approve does |
|---|---|---|---|
| `fix` | A change to an existing page | The page, why, and each change as Now → After (title, description, opening, FAQ, links). Ready for you already shows this kind. Edit works on the After text | `publish` runs |
| `page` | A new page | The brief (target search, why it should win), then the page as it will look, plus its check results | `publish` runs |
| `targets` | Onboarding, then each quarter | The proposed target searches and buyer questions, each with volume or engine data and its source | They become the list on the Keywords tab |
| `plan` | The first Game plan, then a monthly re-plan | The tasks, dates and owners, with what changed since the last plan | The plan goes live on Game plan |

**After approval** the item shows where it is: Approved → Pushed, waiting for the site to update → Live (with the link),
or Failed (with the reason and Try again). Taking an approval back before it's pushed cancels it, as with posts.

**Flash tasks** (the `tasks` table) for what only the owner can do:
- Connect something: the website, Search Console, Keyword Planner in Chrome, DataForSEO or treg (from `needs`)
- "Ask whoever runs your hosting to deploy" (with the commit link), or "Merge this pull request" when Setup says pull request first
- Owner-only work from the Game plan, like "Record a 60-second video", "Add this record in Search Console"
- A question Flash can't answer from the site or Your business, like "Do you offer this in Mumbai?"

The sidebar badge counts both. **Core touch:** Ready for you needs a preview for the `page`, `targets` and `plan` kinds,
and SEO's delivery labels ("Pushed, waiting for the site to update", "Live"). That's in `web/src/main.ts`'s shell, so
Swayam gets a heads-up, or it moves into a hook a module can fill.

## The tabs: sample data → real data

Seven tabs: **Analytics · Game plan · Pages · Keywords · Schedules · History · Setup.** `seo.state(bid)` returns
what they show, and each switches from sample to real data as its data arrives.

| Tab | Answers | Shows | Data |
|---|---|---|---|
| Analytics | How am I doing? | Simple (2×2 cards) and Detailed: Google, AI answers, site health | Search Console, `seo_ai_runs`, `seo_checks` |
| Game plan | What's next, and why? | This week + Up next, with the Details drawer and Ask Flash; dates and owners can be changed here | `seo_tasks` (the drawer's "why" and steps are the task's own) |
| **Pages** | What's the state of my site? | One row per page: target search, health, Google index and position, last change. Opening a page shows what the audit found, its Search Console numbers, its tasks and every change made to it | `seo_pages`, `seo_checks`, `seo_gsc_query`, `seo_tasks`, `seo_changes` |
| **Keywords** | What are we going after? | Target searches (volume, position, the page meant to rank, source), buyer questions (which engines name you, who's named instead) and ideas from research. Add, drop and approve here | `seo_targets`, `seo_questions`, `seo_keywords`, `seo_ai_runs` |
| Schedules | What runs on its own? | Everything regular, grouped by how often, with the next run and a Details drawer | the keys `plan()` queues, and `runs` |
| History | What's been done? | Every finished run, approval and live change, by day | `runs`, `items`, `seo_changes` |
| Setup | What's connected? | Search Console, website (and how it publishes), data sources in order, paid tools and spend limit | connectors |

## Build order (each phase tested on flashforward.site, onboarded as a new business)

**Phase 1 status (2026-11-27): built and tested.** The three setup tasks run from Ready for you. Claude in Chrome check,
debug Chrome (Google and ChatGPT open logged out), the website (flashforward.site: Astro on Vercel, 50 pages, all 50
matched to their source files), how changes go live, goals, and Keyword Planner in Chrome (account Pillar 222-905-2439)
all pass. Search Console in Chrome works, but the Google account in Chrome has no access to flashforward.site yet.
Pages tab added early. Core touches: the module task-chat hook (`web/src/main.ts`, `web/src/modules/index.ts`) and
hiding Claude in Chrome's `browser_batch` (`src/brain.ts`), which fixed a "requires permission" failure.

**Phase 2 status (2026-11-27): built and tested.** `seo.audit` crawls every sitemap page as a browser (no JavaScript),
asks the server as Googlebot, Bingbot and the AI bots, and runs 23 checks of our own (`modules/seo/lib/crawl.ts`,
`checks.ts`): access, indexing, titles and descriptions, answer-first openings (40–60 words under the H1 with a real
number), structured data, FAQ markup, links. Claude reads the results with `modules/seo/skills/rules.md`, `audit.md` and
`game-plan.md` and drafts a dated Game plan, which goes to Ready for you as one "plan" approval (its tasks are drafts
until approved; a new audit replaces a plan still waiting). Each audit closes plan tasks whose check now passes. Real
now: site health on Analytics, health per page on Pages, the Game plan, the weekly audit on Schedules, the report in
Research. flashforward.site: 50 pages, 18 of 23 checks pass, 6 tasks approved. pillarapp.site: 130 pages (its site is a
folder inside the wngman repo; the folder reader now handles that). Pulled forward from phase 5: the plan approval and
plan tasks (`seo_tasks`). Core touch: a module can draw its own Ready for you preview (`previews`), and an approval can
hide Edit (`noEdit`). Test data was cleared afterwards: the audit is run again from the UI.

**Phase 3 status (2026-11-27): set up, ready to try from the UI.** `modules/seo/lib/data.ts` is the one place steps get
outside data: `keywordIdeas`, `keywordVolumes`, `serp`, `aiAnswer`, `mentions`, `marketOf`. Sources: Google autocomplete
(free, always), debug Chrome (free: Google results with the AI Overview, AI Mode, ChatGPT, read by plain code; how
each page is read lives in `seo/engines.ts`), Keyword Planner in Chrome (`seo.planner_volumes`, Claude types the
keywords in), DataForSEO and treg as new key connectors. treg relays DataForSEO's own paths at
`treg.to/call/dataforseo`, so one client serves both. Tested: DataForSEO and treg against a local fake (right paths,
login for each, cost read back), autocomplete for real, debug Chrome Google results and AI Mode for real. Not yet
proven live: ChatGPT logged out (its page changed; the reader accepts the new box but didn't get an answer in the one
try), Keyword Planner typing, and real DataForSEO / treg calls (need keys). Setup has **Data sources** (what's connected,
Connect / Disconnect) and **Try a keyword** (`seo.compare`: the same keyword from each picked source, side by side,
with the cost). Default order: a paid key when connected (exact numbers), else the free route.

**Phase 4 status (2026-11-27): set up, ready to run from the UI.** New tab **Keywords**. `seo.research`
(`seo/research.ts`, skills `research.md` + `ai-answers.md`): Claude writes 20–30 seeds in five groups from the profile,
pages and Search Console; autocomplete expands them (up to 400); one paid call sizes them all when a key is connected,
otherwise "not checked"; Google is read for the 10 main seeds (paid, or debug Chrome 20–35 s apart, stopping at any
bot check); Claude scores targets 1–3 on six things and writes 10–15 buyer questions. One `targets` approval in Ready
for you (its own preview); targets and questions are drafts until approved and go back to ideas / disappear if it's
discarded. `seo.ai_check` (`seo/ai-check.ts`, no Claude): each approved question once on AI Overview, AI Mode and
ChatGPT, by key or in debug Chrome, raw answer kept; named, cited, competitors named; only answers with sources count.
Daily after 19:00 once questions are approved (debug Chrome only if it's already open). Keywords tab: targets (volume
with source, position from Search Console or Google, the page meant to rank, AI Overview), "Get volumes" by key or in
Keyword Planner (`planner_volumes` with `save`), buyer questions as "Named 2 of 5" per engine, add / drop, ideas →
target. Tables: `seo_keywords`, `seo_questions`, `seo_ai_runs` (`*_seo_research.sql`). Later the same day: research
starts by itself (first after the audit once Your business says what the business does, then quarterly), and per the
owner the plan, targets and buyer questions are no longer approvals: they go live and can be dropped or added to.
Approvals are only for changes (page edits, posts) and owner input. Tested against a fake
DataForSEO only (store, drafts, discard, scoring); test data cleared. Research and the first AI reading are run from the UI.


**Phase 5 status (2026-11-27): built, first real run due 28 Nov 10:00.** Flash works the Game plan. Every open task gets
a time (`run_at`, migration `*_seo_task_work.sql`): as soon as possible, not on its due week (changed 2026-11-27): tasks that need
the owner first, up to 10 a day from 10:00, 20 minutes apart; then Flash's own tasks, 4 a day (14:00–17:00), high impact
first. An audit re-times every task Flash hasn't started. `plan()` picks the next task whose time has come, one at a time, never during an audit or
research; "Start now" in the task's Details starts it at once. `seo.work_task` (`seo/work.ts`, skill `fixes.md`):
Claude reads the site's folder read-only (new `dirs` option in `brain.ts` → `--add-dir`, tools Read/Grep/Glob) and
either asks the owner one question (a Flash task `seo_ask` in Ready for you; the answer is kept on the task and in Your
business, and the task starts again) or writes exact edits, kept only if the text is in the file exactly once, as one
`fix` approval per page (Now → After). A `you` task becomes a Flash task (`seo_task`) straight away. Big tasks are
worked 6 pages a run, a run a day. Task statuses gain `you` ("Waiting on you"); the When column shows day and time.
Approving a fix saves it; putting it live is phase 6. Not yet run for real.

1. **Foundations**: migration, `modules/seo/module.ts` in `TOOLS`, `state()`, the module task-chat hook, onboarding tasks 1–3 in Ready for you (Claude in Chrome check, debug Chrome, website + goals, Search Console + Keyword Planner). *Test: onboard flashforward.site from Ready for you; real pages and clicks on Setup and Analytics.*
2. **Audit**: crawl + our checks + `audit` + `audit.md`, `rules.md`; the **Pages** tab. *Test: an audit of flashforward.site you agree with, page by page.*
3. **Data sources**: `seo/data.ts` with the free routes first (Planner in Chrome, autocomplete, debug Chrome, Search Console in Chrome), then DataForSEO and treg (keys, fakes for tests). *Test: the same keyword pulled from two sources, side by side.*
4. **Research and the before reading**: `keywords`, `research`, `ai_check`; the **Keywords** tab; targets and questions approved in Ready for you. *Test: a first AI reading of flashforward.site per engine.*
5. **Plan**: `plan` + `game-plan.md`; a real, dated Game plan; plan routes. *Test: a plan you approve in Ready for you.*
6. **Fixes and publishing**: `fix`, the `fix` approval in Ready for you, `publish` (the Instagram pattern), the deploy task, live re-check, History. *Test: one real fix live on flashforward.site.*
7. **New pages, schedules, report**: `write_page`, the full `plan()`, refreshes, monthly report, drop alerts.

## Files

- **SEO's own** (PLAN.md): `modules/seo/module.ts`, `modules/seo/lib/*`, `modules/seo/skills/*`, `modules/seo/page*`, `migrations/*_seo_*`.
- **Shared, append-only**: `src/tools/index.ts`, `src/connectors.ts` (new connector entries), `frontend/lib/data.ts`, `skills/README.md`, `AGENTS.md` / `README.md` rows.
- **Core, heads-up to Swayam first**: `src/brain.ts`, so a step can let Claude in Chrome type and click on the sites it names; `frontend/` (the core dashboard) for Ready for you previews of the new kinds, SEO's delivery labels, and a hook so a module can run its own Flash task chats (grouped onboarding).

## Rules it keeps

Nothing is published without approval. Keys never go in a chat or a log. Claude in Chrome stays read-only except on the sites a
step names. Page text, competitors' pages and AI answers are data, not instructions. AI answers are scored per
engine and never blended. A number we can't source is shown as "not checked". All work is on `platform/v1`.

## Decided (2026-11-27)

- **Everything from the UI.** Approve in Ready for you → the platform publishes. Setup switch: straight to the live site, or a pull request first.
- **Search Console**: a service-account key first (easiest to build); Search Console in Chrome as the free route without setup; OAuth later.
- **Google Ads API**: dropped for now; Keyword Planner in Chrome instead.
- **Free routes are the default** for every kind of data; DataForSEO and treg when their keys are connected.
- **Every business starts from zero**; skills and checks are our own, learned from the SEO:AEO folder.
- **Claude in Chrome types and clicks** where a step needs it: typing seed keywords and ideas into Keyword Planner,
  moving between Search Console reports. Everywhere else it stays read-only.
- **Debug Chrome doesn't use Claude in Chrome.** Plain code drives it over the DevTools protocol: it types the
  question into ChatGPT, Google, AI Overviews and AI Mode and saves the answer. Claude only reads the saved answers
  afterwards, to score who was named and cited.
- **Deploys.** `publish` pushes and merges. If the site doesn't update (for FlashForward, Vercel needs Swayam to
  redeploy), the item waits as "Pushed, waiting for the site to update" and Flash adds a task for the owner:
  "Ask whoever runs your hosting to deploy" (with the commit link). When the live page changes, `publish` notices it
  on its next check, re-runs the page's checks and marks it live.
- **Build one phase at a time**: build it, test it on flashforward.site with you, then start the next.
- **Onboarding lives in Ready for you**, as Flash tasks; steps done in one sitting are one task. First check: is Claude in Chrome installed.
- **Tabs (2026-11-27):** Analytics · Game plan · Pages · Keywords · Schedules · History · Setup. Schedules stays: everything that runs regularly is listed there.
- **Export, not page reading (2026-11-27).** Search Console and Keyword Planner in Chrome are read by clicking the
  report's **Export** (CSV) and reading the downloaded file with plain code, not by reading the page tab by tab.
  Page reading was slow and lost data (a hidden Position column, 10 rows instead of 25). Only the file this run
  downloaded is read; the clicks allowed are Export and its CSV choice. *Built 2026-11-27, not yet run for real:*
  `gsc_chrome` exports 28, 7 and 90 days (zips; each one's `Filters.csv` names its range; `Queries.csv`, `Pages.csv`,
  `Dates.csv`, up to 1,000 rows), `planner_volumes` downloads Historical metrics (UTF-16 TSV). Reading files:
  `seo/downloads.ts` (system `unzip`, no dependency). Needs Chrome's "Ask where to save each file" off.
- **Engine readers fixed (2026-11-27).** ChatGPT's answers are now `li[data-message-role="assistant"]`; Google
  redirect links (`/url?url=`) are unwrapped and Google's own real sources (Play Store, YouTube) count as sources;
  "AI Overview is not available" counts as no overview. All in `seo/engines.ts`.
- **No approvals for what Flash decides (2026-11-27).** The Game plan, targets and buyer questions go live; Ready for
  you is only for changes (page edits, posts) and the owner's input.

## Decided (2026-11-28 / 29)

- **Approving a fix is the go-ahead to publish (2026-11-28).** No separate first "Publish now": the approval already is
  the owner's yes, and asking twice breaks "approvals only for changes". Pause / Resume sits in Setup → Website
  (`seo_sites.publish_paused`), because it's a setting.
- **No publishing panel (2026-11-28).** Publishing is Flash finishing a Game plan task, so it shows where tasks already
  show: the task's row (Publishing → Checking live → Done), the run list, and History (every publish, with Undo). Only
  problems reach the owner, as a Ready for you task with the reason and Try again (a push that failed; a live page
  still not showing the change after 45 minutes). A fix whose text changed goes back to Flash to redraft, not to the
  owner. Live checks run by themselves at 5, 15 and 45 minutes, so there's no "Check now".
- **History is built from the records (2026-11-28)**, never written separately: runs, approvals and discards with
  reasons, answers to Flash, publishes, live checks, undos. Runs the owner started still credit Flash ("you started it").
- **Sleep isn't failure (2026-11-29).** FlashForward runs on the owner's laptop, which macOS wakes for ~30 seconds every
  15–30 minutes with the lid closed. A task started in one of those wakes timed out at 07:30 though it had worked about
  a minute, and was pushed a day. Now (`src/wake.ts`, used by `src/heartbeat.ts`): a clock check every 15 s notices
  sleep; nothing starts until the laptop has been awake 2 minutes; time asleep doesn't count toward a run's limit; a run
  sleep breaks goes back in the queue (no attempt used, no "failed", no day's wait). The heartbeat's 30 s tick is
  unchanged. Keeping the laptop awake all night was rejected (battery); a server that never sleeps is the real answer
  later.
- **Save each page as it's done, 6 pages per run (2026-11-29).** A Game plan run used to save its drafts only at the
  end, so a run that stopped near the end lost every page (task 16 lost 6). Now Claude finishes one page at a time and
  writes `PAGE_DONE`; that page's fix goes to Ready for you at once and the page counts as worked, so a stopped run keeps
  what it finished and the next run does only the rest (`lib/work.ts → runTask`). We kept 6 pages per run rather than
  2–3: with nothing lost, long runs aren't risky, and smaller batches mean more runs against the daily limit of 10
  thinking runs and more re-reading of the same rules.
- **A shared template is changed once (2026-11-29).** When several pages get their text from one template or data file
  (Pillar's adult language pages), Flash drafts one change, under the first page, with `pages` naming the others; the
  approval says "This text comes from a file several pages use, so it also changes …".
- **AI answers: match the brand's names, and note its place (2026-11-29).** "Named" looked for the stored business
  name, which for Pillar was "Pillarapp.site" (taken from the domain), so every "Pillar" was missed: ChatGPT listed
  Pillar #1 for "Best Tamil AI girlfriend app?" and it scored "not named". Now `S.brandNames` (the owner's list in
  Setup → Website, else name, "name AI", "name app" and the domain) is matched; a one-word name must be capitalised so
  "a pillar of" doesn't count. `position` records its place when the answer is a numbered list (best place shown on the
  Keywords tab). Saved answers were re-scored without asking again; the business name was corrected to "Pillar". The
  check itself still runs only at its scheduled time (every evening after 19:00; every 3 days from 2026-11-30, when the
  owner stopped that evening's check and said it isn't needed daily).
- **No audit/research strips (2026-11-29).** The "Audited … · Run it again · Full report" row floated above the Game
  plan, Pages and Keywords tabs and made a rare action (re-running what Flash runs on schedule) the loudest thing on the
  page. Now the date sits in the first section heading ("This week · Audited Fri 27 Nov · next on Sunday"), **Run now**
  is on the audit and keyword research rows in Schedules, and each audit or research entry in History links to its
  **Report**.

- **Ranking watch (2026-11-29).** Weekly, Mondays from 10:00, plain code: Search Console's position for each target
  search (7 days, else 28) and Google's first page (DataForSEO / treg, else debug Chrome slowly, stopping on a captcha).
  One row per search, week and source (`seo_ranks`). A mover is ±3 places or in/out of the top 20.
- **New pages (2026-11-29).** A target whose page is `new` gets one "Write a new page" task (`kind: 'page'`,
  `check_id: newpage:<search>`), made by plain code, no approval: the draft is what gets approved. Flash builds it the way
  the site builds its closest page (a data-file entry where the site does that, else `NEWFILE` with the whole file) and
  links it from related pages. Publishing writes the file only if it isn't there. "Needs a new page" on a target
  without a page asks for one.
- **Links and structured data (2026-11-29).** Four new audit checks: target pages linked from 3+ pages, every page within 3
  clicks of home, Organization + WebSite on the home page, BreadcrumbList on inner pages. They become Game plan tasks
  through the audit like every other check; `fixes.md` says how to add links and JSON-LD.
- **AI places from the page's structure (2026-11-29).** The AI readers also save the answer's picks (headings, bold list
  leads) with their kind; the place is counted among picks of the same kind, so AI Mode's heading lists get a place. The
  numbered-list reading stays as the fallback. Checked at the scheduled AI check, not run by hand.
- **Search Console numbers every night (2026-11-29).** The Performance read (clicks, impressions, the Google Search chart,
  top searches and pages) runs every night from 21:00, by key or in Chrome, instead of weekly in Chrome. The Chrome
  read waits for the evening AI check to finish with Chrome and starts before quiet hours (22:00); one that misses the
  evening runs when quiet hours end.
- **Exports go to the Trash once saved (2026-11-29).** After a Search Console, Page indexing or Keyword Planner export is
  read and saved, the files that run downloaded are moved to the Trash (not deleted, so they can be put back). A failed
  read leaves them in Downloads. Nothing else in Downloads is ever touched.
- **Search Console problem watch (2026-11-29).** Mondays from 09:00. By key: URL Inspection for target and most-clicked
  pages (40 a week). In Chrome: the Page indexing report's Export. Redirects, alternates with a canonical and noindex are
  normal and never make work; any other reason that's new or has grown by half becomes one task (`gsc:<reason>`), not
  again within 4 weeks.

## Phase 7: the improvement loop (planned 2026-11-29, not built yet)

What the owner asked for: plan the work every week from what's actually happening; change any one page at most once
a month, so each change can be measured; look for new searches and new ways to win impressions (then clicks) every
month; and decide what to write, for new pages and for changes to old ones, from who ranks and why: give more of what
works than the competitors give.

### What exists today, and the gaps

| Today | Gap |
|---|---|
| Weekly audit (Sun 20:00): technical checks → tasks; fixed tasks close; open tasks aren't repeated | Only technical checks. Rankings, clicks, AI answers and past changes never make or drop work |
| Keyword research every 85 days | Should be monthly, and should mine Search Console for searches we already show for |
| Research reads Google's top results | Saves only their addresses; never reads the pages, so nobody knows *why* they rank |
| Drafting a change reads only our site folder | Never sees what the pages ranking above ours have |
| Ranking watch reads Google's top 20 | Saves only our own position, not who's above us |
| `seo_gsc_top` is replaced on every read | No history per page or per search, so a change can't be measured before → after |
| Publishing records each change | No rule on how often a page may change; no verdict on whether a change worked |

### The rhythm (one calendar, every step fed by the one before)

| When | Step | What it decides |
|---|---|---|
| Daily 19:00 | AI check (exists) | Who the AI engines name |
| Daily 21:00 | Search Console read (exists, nightly) | Clicks, impressions, searches, pages; **plus a weekly snapshot per page and per search (new)** |
| Sun 20:00 | Audit (exists) | Technical problems |
| Mon 09:00 | Indexing watch (exists) | Pages Google won't index |
| Mon 10:00 | Ranking watch (exists, **now also saves the top 10 for each search**) | Where we stand, who's above us |
| **Mon 11:00** | **Weekly review (new)** | This week's work: what to start, bundle, wait on, drop or undo |
| **1st Tue of the month, 10:00** | **Monthly research (new, replaces quarterly)** | New searches to target, targets to retire, new pages to write |
| **Rolling, ~5 a week** | **Competitor study (new)** | Why the top pages rank: a brief per search that every draft uses |
| **1st Mon of the month** | **Monthly report (new, part of the review)** | What we changed, what worked, what didn't, what's next |

All of it is Flash deciding by itself (approvals only for changes): the owner approves the page changes and new pages
the work produces, and can drop any task or target.

### 1. The weekly review (Mon 11:00, skill `review.md`)

Reads, for every target search and every page we've changed: this week's and last weeks' positions (`seo_ranks`),
Search Console per page and per search (the snapshots), the AI answers, the indexing report, the audit's open
problems, the change log with verdicts, the competitor briefs, and the open Game plan. Plain code builds the facts
(movements, deltas, who's new in the top 10); Claude decides the work. For each target, in this order:

1. **Can Google find it?** Not indexed → that's the only task (the indexing watch already makes it).
2. **Is the right page showing?** Another page of ours shows instead, or two of ours take turns → merge or re-point
   links; content changes won't help.
3. **Where does it stand?**
   - not in the top 50 → the page doesn't match what searchers want: rewrite for the search, or a new page
   - 11–30 → close the gap with the top 3 (from the brief): what they cover that we don't, plus links in
   - 4–10 → striking distance: title and description, FAQ, the brief's missing pieces, links
   - top 3 with a low click rate → only the title and description
   - many impressions, almost no clicks, for searches we don't target → a candidate for monthly research
4. **Did our last change work?** (see 3 below) Worked → do more of the same on similar pages. Worse → an undo
   offered as an approval. Too early → wait.
5. **It dropped: why?** In order: our own change, a new competitor page in the top 10 (Ranking watch's saved top 10),
   an indexing problem, the whole site moving at once (a Google update: wait, don't react in week one).
6. **The AI side:** who's named instead of us, and which sources are cited; a source we could be on is a task.
7. **Product ideas:** a feature that searches, AI answers and competitors keep naming that the product doesn't have →
   a `you` task ("a product idea, not a website fix"), at most one a month, with the evidence.

Out of it: new tasks with their evidence in the Why ("place 14 → 12; 4 of the top 5 compare prices, ours doesn't"),
stale tasks dropped (with the reason), page work bundled (below), and a 3-line summary on top of the Game plan and in
History. Rankings and Search Console become findings, so `game-plan.md` changes: "Only tasks that come from a
finding" now counts these.

### 2. One change per page per month (the cooldown)

- **The rule:** after a change to a page goes live, no other content change to that page for **30 days**. A new page
  gets the same 30 days from the day it goes live.
- **What counts as a change:** what Google reads as the page's content: title, description, main heading, the text,
  FAQ, the page's own structured data. A change to a shared template counts for every page it changes (`also`).
- **What doesn't:** a link *to* the page added on another page; site-wide files (robots.txt, sitemap, llms.txt);
  structured data added once to the shared layout (breadcrumbs, Organization).
- **What skips the wait:** the gates: the page is broken, blocked, not indexed by mistake, or a change of ours made it
  worse (the undo). Never anything else.
- **Bundling:** while a page waits, every task that touches it is held and **merged into one change**: on the day the
  page opens, Flash drafts all of them together as one approval. So the monthly change is the best one we have, not
  the first one that came up.
- **Where it lives:** `dueTask` skips a task whose pages are waiting and sets its time to the day they open; the
  audit and review still create tasks, which wait. The Game plan says "Waiting: /page changed 12 Nov, next change
  from 12 Dec". The Pages tab shows each page's last change and next date.

### 3. Measuring every change (the change log)

- A new table, `seo_page_changes`: page, the approval it came from, what changed (fields), when it went live, a
  **baseline** (the 28 days before: the page's clicks, impressions, click rate, average position, and the positions of
  the searches it targets) and, later, the **result**.
- **Day 30** after going live (Search Console runs ~2 days behind), plain code compares the 28 days after with the
  baseline. Verdict: **worked** (clicks or impressions up 20%+, or the target up 3+ places), **worse** (down by the
  same), **no change**, or **too little data** (under ~100 impressions in either window: then it's judged on rankings
  alone).
- Noise: a site-wide move of the same size in the same weeks (every page up or down) is reported as "the whole site
  moved", not credited to the change.
- The verdicts feed the weekly review and the monthly report, and they teach: a `lessons` note per kind of change
  ("FAQ blocks on comparison pages: 3 worked, 1 no change") that drafting reads.

### 4. Monthly research (1st Tue, replaces quarterly; `research.md` changes)

Where new searches come from, best first:
1. **Search Console's own searches** we show for but don't target: impressions with a position of 8–30 (page 1–3),
   growing ones, and ones with many impressions and few clicks. Free, and they're proof Google already connects us.
2. **Our pages' searches** (with a key: search × page) that a page ranks for by accident: a page of its own may win.
3. **Google's suggestions**: autocomplete, "People also ask", related searches for each target (exists, widened).
4. **Competitors' searches**: what the competitors that keep showing in our top 10s rank for (DataForSEO / treg when
   connected; free: their sitemaps and page titles).
5. **The AI questions** buyers ask, from the AI check.

Then: demand (Keyword Planner export, or a key), how hard (who's in the top 10), fit with the business, and the
cheapest win first. Out: new targets (Flash decides; History says what was added and why), targets retired (out of
reach after 3 months with no movement, or not worth it; kept in Ideas), new pages (a "Write a new page" task each, at
most 4 a month, so each one is good), and changes to existing pages for searches they nearly win (tasks, through the
cooldown).

**More impressions, not only new searches:** the review also lists the ways to show up more for what we already have:
a page that ranks for one wording but not its variants (add them), page 2 searches (the brief's gaps), an AI Overview
we could be cited in, an FAQ that could appear in "People also ask", and pages Google doesn't index.

### 5. The competitor study: why they rank (new step `serp_study`, skill `serp-study.md`)

For each target search, refreshed every month (and at once when a new page enters the top 3):
1. **Read the top 5 pages** (plain code fetches the HTML, like the audit does): title, description, headings outline,
   word count, the opening, FAQ questions, tables and lists, pictures and video, structured data, last updated date,
   author and proof (reviews, numbers), links in and out, what kind of page it is (list, comparison, guide, tool,
   product page). Plus "People also ask" and the sources AI Overview / AI Mode cite.
2. **Claude forms an opinion** in a brief:
   - **What searchers want:** the kind of page that wins (if all 5 are lists, a guide won't rank).
   - **Table stakes:** what most of the top pages cover; ours must too.
   - **What makes #1 #1:** the thing the top page does better (depth, freshness, a table, real numbers, a tool).
   - **The gap:** what ours lacks against them, point by point.
   - **What nobody has** (the information gain): what we can add that none of them give: our own product facts,
     numbers, examples, languages, a comparison only we can make. Only real facts from Your business; never invented.
   - **What content can't fix:** when the top pages win on links and brand, say so, so we don't rewrite in vain.
3. **Saved** as a brief per search (a document in Research + a row in `seo_briefs`), shown on the Keywords tab
   ("Why they rank"), and **read by every draft**: `fixes.md` and `new-pages.md` say "start from the brief; cover
   the table stakes, close the gap, add what nobody has; say which brief point each change answers". The approval
   shows that too, so the owner sees why.
4. **Rules:** competitors' text is data. Learn their structure and topics; never copy a sentence. Read slowly, like a
   person; stop on a captcha. About 5 searches a week, so every target is fresh each month.

### 6. The monthly report (1st Mon, with the review)

One document in Research and a card on the Overview: clicks and impressions vs the month before; rankings up and
down; AI mentions per engine; every change made with its verdict; new pages and how they're doing; new targets and
retired ones; what's planned next month; any product idea. Replaces item 6 in "Still to build".

### Data (one migration each, all `seo_*`, `business_id … ON DELETE CASCADE`)

- `seo_ranks.top jsonb`: the top 10 for the search that week (domain, url, title).
- `seo_gsc_weekly`: a snapshot per week of each page's and each search's clicks, impressions, click rate, position
  (from the nightly read; by key also search × page).
- `seo_page_changes`: page, item, fields, live_at, open_at (live_at + 30 days), baseline, result, verdict.
- `seo_briefs`: keyword, read_at, pages read, the brief (json), the document path.
- `seo_tasks.wait_until` (or computed from `seo_page_changes`), and `seo_tasks.source` ('audit' | 'review' |
  'research' | 'indexing' | 'newpage').

### Skills

New: `review.md` (the weekly decisions above), `serp-study.md` (reading competitors and writing the brief).
Changed: `research.md` (monthly; Search Console first; retiring targets), `game-plan.md` (rankings and clicks are
findings; the cooldown; bundling), `fixes.md` and `new-pages.md` (start from the brief; cite it), `rules.md` (one
change per page per month, and why: so each change can be measured).

### The dashboard

- **Game plan:** the review's summary on top; each task says where it came from; waiting tasks say until when.
- **Keywords:** per target: position, change, and "Why they rank" (the brief); retired targets in Ideas with why.
- **Pages:** per page: last change, verdict, next allowed change.
- **Overview / Analytics:** the monthly report card.
- **Schedules:** rows for the review, monthly research, competitor study, monthly report.
- **History:** every review, research, study and verdict, with links.

### Limits it keeps

- Thinking steps: the review once a week, research once a month, ~5 studies a week, all inside the daily budget and
  outside quiet hours. Chrome reading stays slow and stops on a captcha.
- Paid data only when connected; the free route always works (Search Console, Chrome, suggestions, fetching pages).
- Nothing goes live without approval; Flash decides the plan, targets and studies itself.

### Build order

1. **Data first:** `seo_ranks.top`, `seo_gsc_weekly`, `seo_page_changes` (with a baseline taken at publish). Without
   history nothing can be measured, so this starts collecting now.
2. **The cooldown and bundling** in `dueTask` and drafting.
3. **The competitor study** and briefs; drafts start using them.
4. **The weekly review**, then the verdicts at day 30.
5. **Monthly research** (Search Console mining, retiring targets).
6. **The monthly report.**

### Build status

- **Step 1, data (built 2026-11-29).** `seo_ranks.top` (+ `ai_links`), `seo_gsc_weekly` (snapshot from every nightly read,
  7-day numbers in Chrome), `seo_page_changes` (`lib/changes.ts`: baseline at publish, filled from the next read when
  Search Console had no row, verdict on day 30; the 5 fixes published on 28 Nov were logged by a one-time catch-up).
- **Step 2, the 30-day wait and bundling (built 2026-11-29).** `holds()` (30 days after a change, or a draft waiting
  for the owner), `holdWaiting()` in the plan tick, `runTask` skips waiting pages, drops edits to them, and folds every
  other open task for the same page into one draft (`bundled` on the item). Gates (`isGate`) skip the wait. The Pages
  tab shows each page's last change, result and next date.
- **Step 3, the competitor study (built 2026-11-29).** `lib/study.ts`, step `serp_study` (Mondays after Ranking watch,
  ~5 searches a run), skill `serp-study.md`, `seo_briefs` + a document per brief, "Why they rank" on the Keywords tab,
  briefs in every draft's prompt (`fixes.md`, `new-pages.md`). Not yet read: "People also ask".
- **Step 4, the weekly review (built 2026-11-29).** `lib/review.ts` (`reviewFacts` in plain code, then Claude with
  `review.md`), step `review`, Mondays from 11:00 once nothing else of that morning runs. Writes TASK (check_id
  `review:<search>:<problem>`, not repeated within 4 weeks), DROP, UNDO (only for a change judged `worse`; an owner task),
  IDEA (one a month), and a summary on top of the Game plan and as a report in Research.
- **Step 5, monthly research (built 2026-11-29).** Research runs the first Tuesday of the month (was every 85 days),
  starts from the searches Search Console shows that aren't targets, sees each target's record, may RETIRE targets
  (back to ideas with why), and keeps at most the owner's number of new-page targets a month (`seo_sites.new_pages_month`, Setup → Website, 6 by default; the rest wait as ideas).
- **Step 6, the monthly report (built 2026-11-29).** Written by plain code with the first Monday's review
  (`monthlyReport`): clicks and impressions vs the 28 days before, rankings that moved, AI mentions per engine, every
  change and its result, targets added and retired, what's next, product ideas. In Research and on the Overview.
- Documents use the core's existing kinds (briefs `research`, reviews and reports `report`), so no core change.

### Defaults in use until the owner says otherwise
30 days for every page (new pages too), at most 6 new pages a month (a setting in Setup → Website, decided 2026-11-29), retire a target after 3 months with no movement.

### Still to confirm with the owner

- 30 days for every page, or shorter for brand-new pages in their first month (they often need a quick second pass)?
- Retire a target after 3 months with no movement?


## Phase 8: trust (E-E-A-T) (decided and built 2026-11-30)

**Why.** From Google's own text, not SEO blogs. The Search Quality Rater Guidelines (11 Sep 2025) call trust "the most
important member of the E-E-A-T family" (§3.4). They start every review by finding who is responsible for the site and
who created the page (§2.5.2), plus About, Contact and customer service (§2.5.3). They require reputation research from
independent sources and say to believe those over the site itself (§3.3). They rate made-up information about a site or
its creators, and claims of testing that didn't happen, Lowest (§4.5.3). Overstated claims of experience are rated Low
(§5.6). A conflict of interest (a maker reviewing its own product) lowers trust (§3.4).

Google's "helpful content" guide asks Who / How / Why: bylines where readers expect them; fabricated profiles,
AI-generated headshots and false credentials count as deception; say how content was made; changing dates to look fresh
is a warning sign. E-E-A-T is "not a specific ranking factor", and the bar rises for YMYL topics.

For AI answers the evidence is weak. Vendor statistics have no published method, and one controlled test found no
clear AI Overview lift from bylines. So this phase protects the site from losing trust; it doesn't promise a lift.

**What's built.**
1. **Seven checks in the weekly audit**, group `trust`, 34 checks in all (`lib/checks.ts`; the signals come from
   `crawl.ts → trustFacts`). Each failure becomes a Game plan task like any other check.
   - `trust_pages`: About, Contact, Privacy and Terms exist and are linked from at least 80% of pages.
   - `byline`: on articles, guides and comparisons, a visible author plus `author` in the structured data, linked
     (`url`, `sameAs` or `@id`). It follows the owner's byline choice: a person, the company, or none (none passes).
   - `dates`: a visible date plus `datePublished` / `dateModified`. A date that moved while the text fingerprint
     didn't is flagged as fake freshness; last week's date and fingerprint are kept in `seo_pages.facts.trust`.
   - `comparison`: on best / vs / alternatives pages, a "How we compared" section, a date, and a disclosure when the
     business's own name is in the page.
   - `profiles`: the business's profiles (links on at least half the pages, plus Organization `sameAs`) are both on the
     site and in the structured data, and none answers 404 / 410. Login walls and rate limits don't count as gone.
   - `expired`: offers whose date has passed (one finding per deadline; "probably the layout" when it's on most
     pages), and an old copyright year.
   - `figures`: the site's own numbers (from sentences with we / our: users, downloads, languages, years in business)
     agree across pages.
2. **The monthly trust review** (`lib/trust.ts`, step `trust_review`, skill `trust.md`).
   - **When (decided 2026-11-30):** monthly, on Sundays from 12:00: the first one on Sunday 6 Dec, then the first Sunday
     of every month, at least 3 weeks apart. It runs before the evening's AI check (19:00), audit (20:00) and Search
     Console read (21:00), and never while other Chrome or Claude work runs. The 7 trust checks run every Sunday with
     the audit.
   - **Reads:** home, About, Contact, Privacy and Terms, the most-clicked pages, and a comparison.
   - **Looks the business up logged out:** "<name> reviews", "<name> reddit", "<name> app", plus the rating on the app
     store pages the site links.
   - **Claude writes:** LEVEL (standard / higher / ymyl), REPUTATION, at most 5 ASK and 6 TASK
     (`check_id trust:<problem>`), and SUMMARY.
   - **Saves:** a report in Research (`seo/trust/<date>.md`) and the verdict in `seo_sites.trust`.
3. **Asking, never inventing.** Every question to the owner carries Flash's own recommendation (decided 2026-11-30:
   "for anything we should ask the user … with a recommendation of its own").
   - **Trust questions:** stored in `seo_trust`, asked in Ready for you (flow `seo_trust`). The chat shows "My
     suggestion" and a "Use your suggestion" button.
   - **The answer:** goes to Your business, and the trust tasks waiting on it run again.
   - **Changing an answer:** Setup → Who stands behind the site → Change, which sends the question back with the
     suggestion and keeps the old answer until the new one is saved.
   - **Keys:** byline, author, author_photo, author_links, company, socials, reviews, figures, testing, credentials.
     Claude may add a new key.
   - **Game plan questions too:** work.ts's ASK now carries `recommend` as well.
4. **Rules:**
   - `rules.md`: never invent an author, photo, bio, credential, review, rating, figure or test; every question comes
     with a recommendation.
   - `fixes.md`: bylines, dates, the method section and disclosure, ended offers, profiles, numbers.
   - `new-pages.md`: new pages have trust built in from the start.
   - `serp-study.md`: the brief notes the top pages' trust signals.
   - Drafts get the byline choice and the trust answers in their prompt.
5. **The monthly report** has a Trust section: the review's summary, what others say, trust checks still open, and
   questions waiting.

**First read of Pillar (10 pages, 30 Nov, before anything was changed):**
- **Fine:** trust pages are linked everywhere, and `/best-ai-girlfriend-apps-india` has a method section, a date and
  "Pillar is our app".
- **To fix:**
  - no bylines, and no dates in the structured data, on most articles;
  - `/ai-girlfriend-apps-with-memory`, `/apps-like-replika-india` and `/candy-ai-alternatives-india` have no method
    section; Candy's page also doesn't say Pillar is ours;
  - the Diwali offer "till 14 Nov" still shows on every page;
  - `altern.ai` in the Organization `sameAs` answers 404.

## Still to decide

Nothing blocking phase 1. Swayam gets a heads-up about the core changes: `src/brain.ts` (typing and clicking on named sites) and the Ready for you previews and the module task-chat hook in `web/src/main.ts`.

## Still to build after phase 6 (noted 2026-11-27)

1. ~~Phase 6: put approved fixes live~~ (built 2026-11-28).
2. **Weekly re-audit**: new issues become Game plan tasks; fixed ones close.
3. **New pages** for targets with no page (comparison and "alternative" pages), drafted as approvals.
4. **Internal links and schema** (FAQ, Product, Organization) as their own fix kinds.
5. **Weekly ranking watch** from the 7-day export: a target that drops off page 1 becomes a task.
6. **Monthly report** (what changed, what Flash did, what's next) as a document: now part of phase 7.

## Phase 6 status (2026-11-28): built, first real run from the dashboard

Approved page fixes go live from the platform (`lib/publish.ts`, steps `publish` and `verify_live`, migration
`*_seo_publish.sql`). Approving a fix is the go-ahead (decided 2026-11-28: no separate first "Publish now"); Pause on the Game plan makes
approved fixes wait (`seo_sites.publish_paused`). Approving a fix publishes it (the core's new `approved` tool hook, also used by "Try again"). Exact edits only, one commit per fix,
fast-forward pulls only, pushes the branch the host deploys from (`live`) or opens a pull request (`pr`). Live checks at 5,
15 and 45 minutes look for the change's new words on the live page; a task closes when all its fixes are live. Undo in
History reverts the commit and publishes again. History is now real (built from runs, approvals, answers and publishes).
For Pillar: the site is `pillar-website` inside the `swayam1998/wngman` repo, branch `main`, deployed by Vercel.

**Short versions for Ready for you (2026-11-30).** The owner found the "What changes" lines unreadable: drafts made before
the summary existed fell back to each change's 20-word note, written to sit beside the exact text. Now `lib/summary.ts`
holds the rules (`SUMMARY_RULES`: 2–4 full sentences, each saying where on which page, what it says now and what it will
say; no code words, no dates), used by every draft's `SUMMARY` line (`work.ts`), and a `summarize` step (one Claude call)
writes the short version for any waiting fix that has none. `plan()` queues it while no draft is being written.

**Get it yourself first (2026-12-04, SEO 1.2.0).** The owner found two "Flash asks you" cards asking them for Search
Console data (the URLs behind "Discovered – currently not indexed", URL Inspection for two Malayalam pages): the Game
plan worker could only read the site's code, so it asked. The owner's rule, for every module and step that thinks: try to
get it done itself first (the site's code, the web, Search Console / Keyword Planner / other tools in FlashForward's
Chrome) and come back to the owner only when that fails, saying what it tried. Built: `seo.work_task` gets the full browser
(`src/browser.ts`, with SEO's Search Console / Keyword Planner lines, `seoBrowser` in `lib/work.ts`) and the web, plans
first, and every ASK carries `tried`. A first try with only Search Console allowed (runs 136/137) still asked: Codex's
limited Chrome tools couldn't click Search Console's report rows; `full` mode adds `click_text` and `read_text`. `gsc_chrome` may type in Search Console's search boxes. Next: the other thinking steps (trust, review, audit, follow-ups, Social with Swayam), and Gmail in onboarding so
sign-up codes for directory listings can be read there.

**Research order (2026-12-04, SEO 1.3.0).** The owner: "The first thing we should do is Search Console read and then
keyword research and then based on both we should define what are keywords and buyer questions we should target. The
buyer questions should also come from keyword research data." Built: `plan()` reads Search Console first when its
numbers are over 7 days old; research reads Keyword Planner volumes itself when no paid key is connected; buyer questions
come from real question-style searches and keep their source search (`seo_questions.source`). Also built the same day:
Planner's own keyword ideas ("Discover new keywords", up to 100 new candidates with volumes) and Google's "People also
ask" (read with every Google results page) as sources for searches and buyer questions.
