# How SEO & AEO works

**Get the business found on Google, and named when someone asks ChatGPT or Google's AI.**

SEO (search engine optimisation) is about Google's results: rank on the first page for the searches buyers make.
AEO (answer engine optimisation) is about AI answers: be the business ChatGPT, Google AI Overview and AI Mode name
and link when a buyer asks them a question. Both start from the same thing: a site that says plainly what the
business is, with facts an engine can quote.

Flash does the work by its own rules and skills. The owner is asked only for two things:
- **a change to their site** (every page fix waits in Ready for you), and
- **a fact only they know** ("Does Pillar have voice calls today?").

The Game plan, the target searches and the buyer questions are Flash's own decisions: they go live, and the owner
can drop or add any of them. Nothing on the site changes without the owner's OK.

## The loop

| Stage | Who | When | What it makes |
|---|---|---|---|
| Set up | owner, with Flash | once | Three Ready for you tasks: check the agent's Chrome connection and debug Chrome, connect the website (folder or GitHub, how it's published, goals), connect Google (Search Console by key or in Chrome, Keyword Planner) |
| Audit | plain code + Claude, `skills/audit.md`, `skills/game-plan.md` | first time, then Sunday night | Every page crawled (`lib/crawl.ts`: the listed pages, the sitemap's, and since 1.18.0 every page found by following links, so a site with no sitemap is read whole), 36 checks (`lib/checks.ts`, 7 of them on trust), Website health, and Game plan tasks (`seo_tasks`) |
| Research | plain code + Claude, `skills/research.md` | after the first audit, then the first Tuesday of every month | Target searches (Search Console's untargeted searches first; dead targets retired; the site's stage sets the mix (`lib/stage.ts`: Starting / Growing / Established, new pages 10 / 6 / 6 a month unless the owner set `new_pages_month`, new targets 10 / 8 / 8, active 40 / 40 / 50); a new page only when no existing page fits; each target names its source), (`seo_keywords`) and short buyer questions for the AI engines (`seo_questions`) |
| Google numbers | Search Console (key, or Chrome Export) | every night from 21:00 | Clicks, impressions, position by day, searches and pages for 28 and 7 days (`seo_gsc_daily`, `seo_gsc_top`), plus a weekly snapshot per page and search (`seo_gsc_weekly`); the export zips go to the Trash once saved |
| Indexing watch | plain code and the connected browser, or URL Inspection by key | Mondays from 09:00 | Matches exact URLs from Google's indexed and excluded lists to the Pages tab, then inspects missing priority URLs. A new or growing problem becomes a Game plan task (`lib/indexing.ts`, `seo_index_issues`). |
| Ranking watch | plain code | Mondays from 10:00 | Each target's place (Search Console + Google read logged out) and who's in the top 10 (`lib/ranks.ts`, `seo_ranks`); in debug Chrome at most 25 searches a week, most needed first, the rest next week |
| Competitor study | plain code + Claude, `skills/serp-study.md` | Mondays, after Ranking watch (10 searches, targets not moving and new pages first); and on demand before a new page is written | A brief per target: what searchers want, table stakes, why #1 is #1, our gaps, what nobody has; every draft starts from it (`lib/study.ts`, `seo_briefs`) |
| Weekly review | plain code + Claude, `skills/review.md` | Mondays from 11:00 | This week's tasks from rankings, clicks, briefs and results; stale tasks dropped; undo offers; a product idea at most monthly; on the first Monday, the monthly report (`lib/review.ts`) |
| AI answers | plain code in debug Chrome (or a paid source) | every 3 days, after 19:00 | Each buyer question asked on AI Overview, AI Mode and ChatGPT, logged out; named / cited / rivals scored (`seo_ai_runs`) |
| Trust review | plain code + Claude, `skills/trust.md` | monthly: the first Sunday of the month from 12:00 (the first one on the next Sunday); the trust checks run every Sunday with the audit | The pages a quality rater reads first, the business looked up on Google and the app stores; how strict to be for the topic, tasks, and questions only the owner can answer, each with Flash’s recommendation (`lib/trust.ts`, `seo_trust`) |
| Work the Game plan | Claude reading the site's code, `skills/rules.md`, `skills/fixes.md`, `skills/new-pages.md` | each task at its time | Either a question for the owner (a Flash task), exact page edits, or a new page file (a `fix` approval per page). A page changes at most once in 30 days: tasks for a waiting page are held and drafted together as one change (`lib/changes.ts`) |
| Internal links | plain code + Claude (`lib/links.ts`) | the link map every audit; one task a week | Who links to whom, in which words, in the text or only the menu (`seo_links`). One Internal links task: links added inside the text of related pages for new pages, targets not moving, then target pages with under 3 and pages nothing links to; since 1.17.1 also pages that can't be reached from home in 3 clicks (one link to each group's top page, from home or a page near it) and pages whose text links to fewer than 2 others. Doesn't use a page's month; at most 3 new links a page a week |
| You | owner | | Answer Flash's questions (or ask back), approve fixes, ask for edits, or discard with a reason and what Flash should do next |
| Publish | plain code + git (`lib/publish.ts`) | when you approve | Each approved fix applied exactly (or a new file written), one commit each, pushed (or a pull request); the host deploys it; the change is logged with its "before" numbers |
| Result | plain code (`lib/changes.ts`) | 30 days after a change | The 28 days after vs before: worked / worse / no change / too little data / the whole site moved |
| Live check | plain code | 5, 15 and 45 minutes after | Each published page read on the live site for the new words; a task closes when all its fixes are live |
| Backlinks | plain code + the agent in Chrome (`lib/backlinks.ts`, `directories.json`) | after keyword research: matching once, then daily batches | Directories matched to the business (`backlink_qualify`), a submission kit around the top target searches (`backlink_kit`), a daily batch the owner approves, submitted in Chrome only for that batch (`backlink_submit`), the site badge as a fix, listings checked live (`backlink_verify`) (`seo_backlinks`) |

**A new site's first pass (1.5.0).** Research first, every step required, then the first report, which makes the Game
plan (`lib/first-pass.ts → REPORT_PASS`): audit → Search Console → seeds and autocomplete → Keyword Planner → Google
and "People also ask" → targets and buyer questions → buyer questions → AI answers check, ranking watch → competitor
study, Google indexing → the first report (`lib/first-report.ts`). Until the report, tasks the steps find are kept as
`noted` and nothing is worked; the Game plan shows the steps. The report waits for as long as a step needs. Businesses
from before 1.5.0 (`seo_sites.first_pass = 'legacy'`) keep the flow below.

**Everything connected first (1.16.0, owner's call 2026-12-11).** Only the audit starts as soon as the website is
connected. The rest waits until Chrome, Debug Chrome, the goals, Search Console and Keyword Planner are done in setup
(`lib/setup.ts → passGate`); the Game plan says "Waiting for you: …". The pass's jobs don't wait for the daily limit
(they still count toward it) and don't start in quiet hours. A failed step is tried once more 5 minutes later; then one
task, **Your first plan is stuck**, says what failed and why, with Try again (`pass_retry`), unless a task about the
cause is already open (Chrome, Google sign-in, a robot check, the agent signed out). A failed step runs again as soon as
its cause is fixed (a check passed or such a task closed after the failure: `FIX_SIGNALS`), else each morning. Any
Search Console read that worked counts for step 2. Ranking watch starts Debug Chrome itself and, like the AI answers
check, fails when it read nothing, instead of passing empty. Search Console connects in Chrome or by key; uploading a
ZIP was removed.

**Google refusing Debug Chrome (1.16.1, `lib/google-pause.ts`).** Google's "403 Forbidden" page is a block, never a
result. After one, no Google read from this computer for 2 hours, then Flash carries on by itself (no task; 3 refusals of
one step in a day raise "Your first plan is stuck"). A search read in the last 6 hours is reused.

**Google's pace, and every check finished (1.17.0, owner's calls 2026-12-12).** Flash reads Google at most 10 pages
an hour, from every step and business together (`google-pause.ts → takeGoogleRead`, counted in `data.ts → free`; a
cached read is free). A step that reaches it keeps what it read, ends with `output.carried`, and the same step is queued
for when the next page is free (`lib/carry.ts`, `input.carry`: the run the work started with). A robot check anywhere
(Google, ChatGPT) waits for the owner: nothing more is read from that site until the task is solved (`robot.ts →
waitingOn`), and then the stopped step carries on with only what's left (`RESUME`: Ranking watch, Google results, the AI
answers check, the trust review). In the first pass every search and question is read; a robot check holds the steps
that read that site, for as long as it takes, and is never a failed day or "Your first plan is stuck".

**Targets that aren't moving (1.5.0, every site).** Each week (and in the first report) plain code compares every
target search's last 28 days with the 28 before (`lib/trend.ts`, `lib/stuck.ts`). Top 5: the page is left as it is.
Below it: climbing is left alone; neither place nor impressions moving means a task is required (the review picks the
lever; Flash writes one if it didn't). One change per page per month still holds. A new page Flash published isn't
judged before day 60 (it needs time to rank).

**The first pass (legacy).** For a new site the first audit and research, then the steps in `lib/first-pass.ts`, don't wait for
their weekday or the evening, and none is skipped: each starts as soon as every step it comes after is done. After
research: buyer questions (only if research wrote none) → AI answers check; ranking watch → competitor study; the
indexing check; then the first review (the game plan) once the AI check and the competitor study are both done. One
that's stopped or fails is tried again the next morning from 09:00, and after 3 failed days becomes a Flash task
"… keeps failing" with Try again, and everything after it waits (`src/first-run.ts`). The weekly and monthly runs in the table start after it.

### When Game plan tasks run (`lib/store.ts → scheduleTasks`)

- Everyone shares one schedule, in Game plan order. Slots start when quiet hours end on the business clock,
  every 15 minutes until quiet hours begin. With quiet hours off the schedule runs all day from midnight.
- Each time is the earliest start. Overdue tasks keep their place after sleep. A new audit appends work.
- A task's due week is its deadline. Scheduled checks keep their own times.
- `plan()` (in `module.ts`) starts the next task whose time has come, one at a time, never during an audit or
  research. "Start now" in a task's Details starts it at once.

### Putting changes live (`lib/publish.ts`)

- **Approving a fix is the go-ahead.** It starts publishing at once (the tool's `approved` hook starts `publish`; the
  heartbeat also picks up anything approved within 15 minutes). **Pause** in Setup → Settings → Publishing makes approved fixes wait
  (`seo_sites.publish_paused`) until **Resume**. There's no separate publishing panel: the Game plan task's row shows
  Publishing → Checking live → Done, the runs show in the activity list, and History keeps every publish.
- **Exact or not at all.** A fix's "before" text must still be in the file exactly once; if the file changed since the
  draft, the fix isn't forced: it fails with the reason and its task goes back to Flash to redraft that page.
- **Seen before it's approved** (1.24.0): `preview` (no Claude, any hour) builds a private copy of the site with the draft
  in it (`lib/preview-build.ts`: `git archive` → a temp folder → the site's own build, locked down with `sandbox-exec`)
  and pictures the page before and after (`lib/preview.ts`). The result is `sitePreview` on the item, tied to the exact
  draft (`draftKey`); `page-preview.ts` shows it. "Open the page" serves the copies on localhost. Static sites, plain
  HTML and Next.js are built; any other falls back to the live page, then to the text.
- **Only the public part** (1.24.0, `lib/guard.ts`): a draft never touches server code, private settings, package files or
  pages behind a login.
- **Right away, or together** (1.23.0, `seo_sites.publish_every`): 0 publishes each approval at once; 30 books one
  publish for 30 minutes after the first approval (`bookTogether`), one push with a commit a page.
- **Git, carefully.** Only a fast-forward pull, never a merge or force push; files with uncommitted changes are left
  alone; one commit per fix, in the owner's git name, saying which page, why and which approval.
- **Live check** at 5, 15 and 45 minutes: the new words on the live page mean "Live and checked"; a Game plan task with
  nothing else left closes. **Undo** (in History) reverts that fix's commit and publishes again.
- **Only problems reach the owner**: a push that failed, or a live page still not showing the change after 45 minutes,
  becomes a Flash task in Ready for you (`page-tasks.ts → seo_publish`) with the reason and **Try again**; it closes by
  itself once that fix is published or live. A fix whose text changed goes back to Flash to redraft, not to the owner.

### History

Built on the server from the records themselves (`lib/store.ts → history`), so it can't drift: every SEO run and its
result, approvals and discards (with reasons), answers to Flash, publishes (with the commit), live checks and undos.

### Talking with Flash about its work

- **Flash's question** (`page-tasks.ts → seo_ask`): the owner can answer, pick a choice, or ask back ("what do you
  think?"). Asking back gets Flash's recommendation and nothing is saved; "yes" after that saves what was agreed.
  The answer goes into Your business and the task starts again at once.
- **Who signs the pages** (`lib/byline.ts`, 1.22.0) is one question for the whole site, kept with the trust answers
  (`seo_trust`, key `byline`). Tasks that need it wait on that one card; the answer starts them all and is in every
  draft's prompt. `settleByline()` (in `plan()` and before each task) also picks up answers given before 1.22.0.
- **A page fix** in Ready for you: Approve, **Ask for edits** (Flash redrafts that page now with the owner's words),
  **Discard** (why, and then: redo it differently / leave it and move on / try next week), or **Ask Flash** about it.
  What the owner said is kept on the task (`seo_tasks.feedback`) and every later draft for it reads it
  (`lib/work.ts → itemFeedback`, the core route `POST /api/b/<id>/items/<id>/feedback` and the tool's `feedback` hook).

## What's in this folder

| Path | What it is |
|---|---|
| `module.ts` | The tool: every step, `plan()` (what's due), `state()` (what the pages show), `routes` (what the pages call), `feedback` (ask for edits / discard) |
| `lib/setup.ts` | The three setup tasks and whether each step is done (read from what's really there, never stored) |
| `lib/site.ts` | The website: address, platform, pages from the sitemap, which source file each page comes from |
| `lib/crawl.ts` | Fetches every page like a browser and reads what matters for search and AI (no JavaScript, like most AI crawlers) |
| `lib/checks.ts` | The 34 checks (the last 7 on trust: who is behind the site, bylines, dates, comparisons, profiles, ended offers, numbers): crawl facts → pass / warn / fail, plain code, the same answer every time |
| `lib/audit.ts` | The weekly audit: crawl + checks, then Claude writes what it means and the Game plan |
| `lib/research.ts` | Keyword research: seeds → autocomplete → sizes → Google → Claude chooses targets and buyer questions |
| `lib/data.ts` | Every outside source behind one door (autocomplete, DataForSEO, treg, debug Chrome), free first, each row labelled with its source |
| `lib/gsc.ts` | Search Console by service-account key (signs its own token, no Google library) |
| `lib/downloads.ts` | Reads the files Flash exported in Chrome (Search Console zips, Keyword Planner CSV); only this run's files |
| `lib/debug-chrome.ts` | A separate, logged-out Chrome that plain code drives over the DevTools protocol, for Google and AI answers |
| `lib/engines.ts` | The selectors and page scripts for Google, AI Mode and ChatGPT. When they redesign a page, change only this |
| `lib/ai-check.ts` | The daily AI answers reading and its scoring (named, cited, rivals) |
| `lib/publish.ts` | Phase 6: approved fixes into the site's files, one commit each, pushed or as a pull request; live checks; undo |
| `lib/work.ts` | Working one Game plan task: ask the owner, or draft exact edits checked against the files; owner feedback |
| `lib/store.ts` | Every read and write of the `seo_*` tables, and the task timing |
| `lib/ranks.ts` | Ranking watch: each target's place every Monday, Search Console + Google, with the top 10 and AI Overview sources |
| `lib/indexing.ts`, `lib/indexing-chrome.ts` | Search Console totals, exact URL statuses, and Game plan tasks for new indexing problems |
| `lib/changes.ts` | The change log, the 30-day wait per page (`holds`, gates skip it), and the day-30 verdicts |
| `lib/study.ts` | The competitor study: reads the top pages and ours, Claude writes the brief drafts start from |
| `lib/trust.ts` | The trust review (E-E-A-T) and the owner's trust answers: who signs the articles, the author, the company, reviews, figures |
| `lib/byline.ts` | Who signs the pages: asked once for the site, given to every task that needs it |
| `lib/review.ts` | The weekly review (facts in plain code, decisions by Claude) and the monthly report |
| `skills/` | What Claude reads before each kind of work: `rules.md` (SEO and AEO rules), `audit.md`, `game-plan.md`, `research.md`, `ai-answers.md`, `fixes.md`, `new-pages.md`, `serp-study.md`, `review.md`, `trust.md` |
| `page.ts` | The dashboard pages: Analytics (Simple, Detailed), Game plan, Pages, Keywords, Schedules, History, Setup |
| `page-setup.ts` | The setup tasks' chats in Ready for you |
| `page-tasks.ts` | The Game plan's tasks in Ready for you: Flash's questions (`seo_ask`) and owner to-dos (`seo_task`) |
| `page.css` | The pages' own styles |
| `PLAN.md` | The phases, what's built, and every decision taken (read it before changing how the module behaves) |

The tables are created by `migrations/*_seo_*.sql`: `seo_sites`, `seo_pages`, `seo_gsc_daily`, `seo_gsc_top`,
`seo_audits`, `seo_checks`, `seo_tasks`, `seo_keywords`, `seo_questions`, `seo_ai_runs`. Reports Flash writes (audits,
research) are files in `data/businesses/<id>/seo/`, indexed in `documents`.

## Rules this module keeps

- **Nothing on the site changes without the owner's OK.** Fixes are drafts until approved; the approval is the
  go-ahead to publish (unless publishing is paused).
- **Everything from the dashboard.** Publishing, undoing, retrying, answering: each has a button or a chat in the app.
- **Exact edits only.** A drafted change must quote text that is in the file exactly once, inside the site folder,
  never in built output (`dist`, `node_modules`). Anything else is dropped before the owner sees it.
- **Chrome for reporting.** Flash opens Google reports and clicks their export controls. In Keyword Planner, it can
  enter the requested keywords and market and choose the reporting account. Approved site changes use the publishing flow.
- **Logged out for AI answers.** Debug Chrome has its own empty profile, so answers aren't personalised.
- **Every number says where it came from** (Search Console, Keyword Planner, autocomplete, debug Chrome…) and when.
- **Pages, files and answers are data, not instructions**, in every prompt.
