# SEO & AEO changelog

This module's own versions (`version` in [module.ts](module.ts)). The major always matches FlashForward's; bump the
patch for fixes and tuning (a better skill, a UI fix), the minor for something new (a check, a step, a screen).
How versions work: [AGENTS.md → Versions](../../AGENTS.md#versions) and [RELEASING.md](../../RELEASING.md).

## 1.24.1 (2026-12-19)

**Switching the agent CLI no longer reopens finished setup tasks for no reason.**
- The Chrome check is kept for each agent and Keyword Planner's connection for each browser profile, so switching the
  agent and back finds them done again.
- "Flash can use the connected Chrome" counts the app's own Chrome check for the chosen agent (Settings → Agent and
  Chrome) when SEO hasn't run its own for that agent, so it's never asked twice.
- When a setup task does come back because the agent changed, its chat says so ("You switched the agent to Claude
  Code…") instead of "It was disconnected".

## 1.24.0 (2026-12-17)

**See a website change before you approve it** (owner's call, 2026-12-17). Ready for you showed the new words and the
code, never the page.
- Every website draft gets pictures of its page before and after, on a desktop and a phone, with what changed outlined
  (`lib/preview.ts`, the `preview` step). They're made right after the draft, without Claude.
- **Only in the panel** behind "See exact changes": the card in Ready for you stays short, words only. In the panel
  (`page-preview.ts`): one picture, close up on what changed, with a Before / After switch; then the old and new words;
  then closed rows for the phone, Google and the code. Only the Google result when that's all that changes.
- **A new page** has no before: its address, the top of the page, Read the page, and its full text in a closed row.
- **Open the page** opens the site with the change in it, at an address only this computer can open
  (`http://localhost:4600/…`): scroll, click, side by side with the page as it is now, phone size. It stops by itself
  when nobody has used it for 30 minutes.
- How the page reads in Google, before and after, when its title or description changes.
- A draft that stops the site from building says so on the card, before it's approved.
- How: a private copy of the site on this computer (`lib/preview-build.ts`), from git, built with the change. Nothing is
  pushed and the site's own folder is only read. The build is locked down by macOS: it can't read the home folder, write
  outside the copy, reach FlashForward, or start other programs, and it gets no keys.
- A site that can't be built here (it needs private keys, or its host makes the pages): the live page with the new words
  put in, marked approximate; if that doesn't work either, the text changes as before, with the reason.
- **Only the public part of the site.** Flash no longer drafts changes to server code, private settings, the package
  files, or anything behind a login (`lib/guard.ts`).
- **Updating:** nothing to set up and no migration. Drafts already waiting get their pictures by themselves. The first
  preview installs the site's packages in the private copy, so it takes longer on a big site.

## 1.23.0 (2026-12-17)

**Approved changes can go live together** (owner's call, 2026-12-17). Each approval was pushed on its own, so a round of
approvals meant a deploy on the host for each.
- Setup → Settings → Publishing → "When approved changes go out": right away, or together. Together: the first approval
  starts a 30-minute wait, and everything approved by its end goes out in one push. Each page keeps its own commit, so
  one can still be undone alone.
- While they wait, the Overview and Game plan say when they go live, with Publish now. Each one can be taken back.
- Try again and Undo don't wait. Pause cancels the wait; Resume publishes what's approved.
- If the computer is off when the time comes, they go out once FlashForward runs again.
- A change taken back just as publishing starts no longer goes out.
- **Updating:** a site from before stays on "right away" until its owner changes it. New sites start together.
  Migration: `seo_publish_together` adds one column (`seo_sites.publish_every`).

## 1.22.0 (2026-12-17)

**Who signs your pages is asked once, for the whole site** (owner's call, 2026-12-17). A Game plan task that needed a
byline asked on its own card and kept the answer to itself, so every new page asked again.
- The answer signs every article, guide and comparison, and a free tool's "Made by" line. Flash doesn't ask again.
  See it or change it in Setup → Who stands behind the site. "Only this page" in an answer keeps it to that page.
- While the question is open, other tasks that need it wait on the one card. Your answer starts them all.
- Discard the question and those tasks carry on with no byline.
- "Ana, linked to the About page" is read as Ana, not the company; "No name on it" is read as no byline.
- **Updating:** nothing to do, and no database change. If you already answered on a task's card, Flash uses that for the
  site and closes other open cards asking the same. If your answers named different people, or said no name, it asks
  once more when a page next needs it. Drafts already waiting in Ready for you aren't changed.

## 1.21.0 (2026-12-16)

- Count up to two new page drafts per business day alongside the monthly allowance. Save capacity for scheduled jobs and wait out agent usage limits.
- Owner-only tasks go to Ready for you without an agent run. Answers and requested revisions take priority.
- The Overview and Game plan share start times and explain daily limits and reservations.
- Game plan tasks share 15-minute slots from the end of quiet hours. Start now reuses queued work.
- After failures on three different days Flash asks for a retry.
- Stopped or interrupted jobs step aside. Changes requested during a draft survive later progress saves.

## 1.20.0 (2026-12-16)

Needs app 1.16.2. **Flash's to-do list and the first pass know about the limits shown since app 1.16.2.**
- A first-pass step about to start says "Up next", with when Flash starts it as the detail.
- Flash's to-do list shows when a step stopped at the agent's usage limit carries on, instead of "Up next".
- The to-do list's status says "Usage limit" (and when it resets) or "Daily limit used" when SEO jobs wait for one, as
  the top bar does.

## 1.19.2 (2026-12-15)

Needs app 1.16.0. The Overview's two lists sit under one title, "Flash's to-do list", and look like it: a circle per job, ticked when done, its time as a chip, a progress bar for a
job that's part-way ("34 of 45 answers in", "Continues today at 19:30"), and rows that line up across both lists. A
status in its corner says what Flash is doing for SEO & AEO, or which other module it's working on. The "How SEO & AEO works"
intro card is gone. Finished jobs open History.

## 1.19.1 (2026-12-15)

Needs app 1.16.0. **Each first-pass step says what it's for** (owner's call, 2026-12-15), in the Overview's Next 5 and
the Game plan's table (`about` in `REPORT_PASS`), instead of "First pass". "The first report" is now "Your action plan":
it turns the research into the Game plan, with how many improvements are noted so far. Details wrap onto two lines.
The card's two lists are headed "What Flash will do next" (button: See full Game plan) and "What Flash finished recently"
(button: See full History).

## 1.19.0 (2026-12-15)

Needs app 1.16.0. **The Overview says what Flash does next and what it finished** (owner's call, 2026-12-15).
- **Next 5**: one list from every source, in the order it happens: jobs running or queued, the first pass, Game plan
  tasks, approved changes to publish, and the routines (`lib/next-up.ts`). Times follow the scheduler, quiet hours and
  the daily limit. Before, the card showed fixed routine times, so it looked like nothing was happening.
- **Last 5 done**: finished work only. A run that stopped for Google's pace counts once it's complete; failures and
  setup checks stay in History.
- The card's button and every Next 5 row open the Game plan. Its first-pass table says when a step continues and how
  far it got ("Continues 18:47", "25 of 45 answers in") instead of "Starting" (`passSays`).

**Connecting Keyword Planner no longer asks for the same account again and again.** The owner's "Use
Acme" was never passed to the agent, so Google's account list came back and the question started over.
- **Plain code decides, the agent only reports** (`lib/planner-account.ts`): it opens the exact address it's given,
  clicks at most the one row it's told to, and answers in a fixed format that is checked. One more look, at most, when
  the first can't be read or Google shows its list.
- **The choice is kept** (`checks.planner.chosen`) until it's connected: through a sign-in, a Chrome problem, a closed
  tab or Try again. Pressing twice, or after the card refreshed, no longer says "That choice changed".
- Choosing another account than the remembered one no longer connects the remembered one. Two accounts with the same
  name are told apart by customer ID, also when Google shows it without dashes.
- When the chosen account can't be opened, the card says why (not in this Google account's list, or Google kept showing
  its list). While confirming, the other accounts are offered too, and "Continue" there is now "Check again" or "Try
  <account> again".
- Claude in Chrome closes the tab it opened unless the owner has something to do in it, so tabs don't pile up.
- Codex and Antigravity: the same rules, and a closed tab is opened again.

## 1.18.3 (2026-12-15)

Needs app 1.16.2. **A new site's first pass no longer stops for a day at the agent's usage limit.** A step that failed
because Claude Code (or Codex, Antigravity) had used up its plan's limit counted as a failed day, so it waited until the
next morning, while its error said "Flash tries again after it resets". Now it's a wait, like Google's pace: the step
runs again once the limit resets (the time the agent gave, else an hour), never counts toward "Your first plan is stuck",
and the Game plan says "Starts at 15:30: your agent (Claude Code) hit its usage limit…". A step that's next but not
queued yet says "Flash starts it at its next check, within 15 minutes" instead of a bare "Next", and **the first pass
starts as soon as a setup task is finished** (`whenSetupDone` in `lib/setup.ts`), not at the loop's next plan.
**The setup chats say which step is next** after each one is done ("Next: **What a win looks like**, the last step. It's
open in the card above."), so the chat never reads like the end while a step is still open.

## 1.18.2 (2026-12-15)

Needs app 1.16.0. **A new site's Search Console report imports.** A day with no impressions has a blank Position and
CTR in Google's `Chart.csv`; that used to reject the whole 28-day report ("The daily clicks and impressions in this
export couldn’t be read"), so every site under a few weeks old failed. Such a day now reads as zero; a blank position on
a day that had impressions is still refused, and the error names the row. Errors no longer point at the removed Upload
ZIP tab (they say By key).

## 1.18.1 (2026-12-12)

Needs app 1.16.0. Works in the owner's browser, Chrome or Edge: Keyword Planner's "Google refused to sign in" help says
which (`signInBlockedMessage`); the debug browser SEO reads Google with is the chosen one (it uses the core's
`chromePath`, which follows the choice).

## 1.18.0 (2026-12-12)

Needs app 1.14.0. **The sitemap, fixed end to end, and sites without one** (owner's call, 2026-12-12).
- **Pages found by following links.** The audit read only the pages listed at setup (the sitemap's, or just the home
  page when there was none), so a new site with no sitemap was audited on one page. Now the crawl also reads every
  page the sitemap lists and every page linked from a page it read, the way Google finds them (`crawl`, `foundBy`; at
  most 200 more than the listed pages, files and `/api/` skipped). Pages found are added to the site's pages
  (`S.addPages`, `found_via` `link` or `sitemap`) with their source file.
- **New checks.** "The sitemap lists the right pages" (`sitemap_pages`): nothing in it that redirects, fails, is
  noindex or names another page as the original; every page that loads and may be indexed is in it. "Google has read
  your sitemap" (`sitemap_google`): from Search Console's Sitemaps report, read each week with the indexing report (by
  key from the API, in Chrome from the Sitemaps page, read only), kept in `seo_sites.gsc_sitemaps` (migration
  `seo_gsc_sitemaps`). robots.txt now passes only when it has its `Sitemap:` line. No sitemap says how many pages were
  found by links instead.
- **Flash makes and fixes the sitemap.** A Game plan task on `sitemap`, `sitemap_pages` or `robots_txt` gets the
  audit's findings, every page that should be in it with the date its source file last changed in git (its
  `lastmod`), and the site's own way to make one (`lib/sitemap-work.ts`: Next's `app/sitemap.ts`, an Astro endpoint, or
  a `sitemap.xml` in `public/`); it may add a new file (the sitemap, or a robots.txt). Never a new package, never
  today's date on every page. Submitting it in Search Console stays the owner's. Sitemap and robots files never hold a
  page for 30 days and never count as a new page.

## 1.17.1 (2026-12-12)

Needs app 1.14.0. **The internal links track works every link check** (owner's call, 2026-12-12). The audit leaves
"Close to home" (`depth`) and "Linked from its own text" (`text_links`) to the track (`LINK_CHECKS`), but the track only
worked target pages and orphans, so those two never became work: the free tools couldn't be reached from the home page
and only the first report's reading caught it. Now `linkNeeds` reads them from the last audit: far pages as groups
(`farGroups`: one link to the group's top page, on the home page or a page 1–2 clicks from it, `near`) and pages whose
text links to fewer than 2 others (links added in their own text). A page an open links task already works on is left
to it. The weekly task's title and why say each kind (`linkTaskText`).

## 1.17.0 (2026-12-12)

Needs app 1.14.0. **Google read gently, and every check finished** (owner's calls, 2026-12-12). On 12 Dec Google showed
its robot check at the 26th page in about 40 minutes, right after the owner had solved it, and the AI answers check
stopped at 8 of 15 questions.
- **Google's pace** (`google-pause.ts`): at most 10 Google pages in any hour, from every step and business together
  (`takeGoogleRead`, taken in `data.ts → free`; a read from the cache doesn't count). It replaces the first pass's
  30-minute gap between steps (`googleWait`).
- **Carrying on** (`lib/carry.ts`): a step that reaches the pace keeps what it read, ends with `output.carried` and a
  summary saying when, and queues itself for when the next page is free with `input.carry` (the run the work started
  with). The next run does only what's left: the AI answers check asks only unanswered questions (ChatGPT goes on
  meanwhile), the Ranking watch reads only searches not read since, Google results keeps the searches it has, and the
  trust review stops before its agent part. A carried run isn't complete: the first pass doesn't count it as done.
- **A robot check waits for the owner, anywhere** (`robot.ts`): while its task is open, that site isn't read at all
  (`waitingOn`; any business, it's one Debug Chrome), and the step sees a robot check. Once solved, every stopped step
  carries on where it stopped (`RESUME` now has the AI answers check and the trust review; a task from before 1.17.0
  carries on its `after` steps from their last run). ChatGPT's robot task is needed like Google's (not discarded).
- **The first pass finishes every check**: every target search (`ranks.ts → missingRead`, was `shortRead` at half),
  every Google result (`research.ts → runSerpPart`), and every question on every site that refused it (any block, was
  before half). A robot check holds the steps that read that site (`plan()`), the Game plan row says "Waiting for you",
  and it's never a failed day or "Your first plan is stuck"; once solved the step carries on at once
  (`passRun`). A slow site still doesn't fail the AI answers check.

## 1.16.5 (2026-12-12)

Needs app 1.14.0. **The first report can be written again** (owner's call, 2026-12-12): `first_report` with
`{ again: true }` writes a new report from the fuller data, "The first report, written again", in a file of its own
(`seo/reports/first-report-again-…`), so the first one stays. The model sees the Game plan as it stands and is told
what the fuller data changed; the plan keeps every task, its order and its times, and gets only tasks it doesn't
have (not the same check, not the same title, and for a required search not a page a plan task already works on).
Without `again` a written first report is never written twice, as before. `runFirstReport(ctx, { write })`: a stand-in
writer for tests, so they never write in `data/`.

## 1.16.4 (2026-12-12)

Needs app 1.14.0. **A solved robot check stays solved.** Google let a popular search ("what is seo") through while it
still sent the business's own searches to its robot page. The robot task's window opened that popular search, so the
owner saw no check, "I've solved it" looked at the same page and passed, and the next Ranking watch was refused after
1 search, three times in a row.
- **The task opens and re-checks the page the job was refused on** (`robot.ts → robotPage`, `debug-chrome.ts →
  rememberBlocked`): this session's refused page, else the one saved on the task (`url`), else the fixed page.
  "I've solved it" checks the task's own page, not any business's.
- **Google searches are read at their plain address** (`debug-chrome.ts → serpUrl`): no `num=20` or `pws=0`. Google
  sent a search carrying them to its robot page while the same search without them opened (and it ignores `num=`
  since 2025, so nothing was lost). After this, the Ranking watch read all 10 searches.

## 1.16.3 (2026-12-12)

Works with app 1.14.0; the new chat for a task that comes back needs app 1.15.1. A directory sign-in retried and an
undo of a dropped task reopen it in the same chat (`setTask(…, { again: false })`).

## 1.16.2 (2026-12-12)

Needs app 1.14.0. **The first plan no longer goes on with thin Google data** (owner's call, 2026-12-12). On the first
real pass the Ranking watch read 1 of 10 searches before Google's robot check, the AI answers check got no Google
answers, both counted as done, and the first report came out on that.
- **A step waiting for Google's 30-minute gap still counts as done** (`first-pass.ts → firstPass`): a finished
  Ranking watch held the Competitor study back until the gap was over, while the Game plan said "Next".
- **The first Ranking watch fails below half** (`ranks.ts → shortRead`): "Google was read for only 1 of 10 target
  searches (…). Solve the robot check in Debug Chrome…". What it read is kept; it runs again once the robot task closes.
- **The first AI answers check fails when a site refused it before half its questions** (a robot check, a rate limit,
  a login wall; not a slow site), with how many answers were kept. The run after it asks only what's missing: in the
  first pass an old block isn't carried over and a failed answer is asked again.

## 1.16.1 (2026-12-11)

Needs app 1.14.0. **Google refusing Debug Chrome** (`lib/google-pause.ts`). In the first real pass, Google answered the
ranking watch with "403. That's an error. Your client does not have permission…" after about 20 searches in 6
minutes, and Flash saved every search as "not in the top 20".
- That page is now a block (`debug-chrome.ts → blocked`), never a result.
- After one, Google gets a 2-hour break: no Google read from this computer, then Flash carries on by itself. No task
  (there's nothing to click); the Game plan says "Starts at 20:15: Google refused Debug Chrome…". Only 3 refusals of
  one step in a day raise "Your first plan is stuck".
- A Google search read in the last 6 hours is reused (the ranking watch right after "Google results", the AI
  Overview of the same search), not read again.
- The first pass leaves 30 minutes between two steps that read Google.
- In the first pass, the AI answers check stops when Google refuses and carries on where it stopped after the break.

## 1.16.0 (2026-12-11)

Needs app 1.14.0. **The first pass, connected first** (owner's calls, DECISIONS.md 2026-12-11).
- Only the audit starts before setup is done; the rest waits for Chrome, Debug Chrome, the goals, Search Console and
  Keyword Planner (`lib/setup.ts → passGate`). The Game plan says "Waiting for you: …", why a queued step hasn't
  started (the loop's reason), and when quiet hours end.
- The pass's jobs run like work the owner started (`now`): past the daily limit (they still count), tried twice. They
  aren't queued in quiet hours.
- **Your first plan is stuck**: one task as soon as a step fails, with what failed and why, and Try again (step
  `pass_retry`). Not while a task about the cause is open; it closes once the steps work. The pass no longer uses
  `firstRun()` (`passRun` / `passNext` instead), so no "… keeps failing" task for it.
- A failed step runs again as soon as its cause is fixed (`FIX_SIGNALS`: a check passed, a task closed); any Search
  Console read that worked counts for step 2.
- Ranking watch starts Debug Chrome itself in the first pass and fails when it read nothing; the AI answers check fails
  when no engine answered.
- Uploading a Search Console ZIP is removed (the tab, the `importGsc` route, the upload branches).

## 1.15.0 (2026-12-11)

Needs app 1.14.0. The extra failure points (onboarding, after the 7 phases).
- **Downloads**: an export that didn't arrive says why: Chrome asks where to save each file (said before the test
  download spends a run), or saves outside the folder Flash reads; Flash now reads Chrome's own download folder.
  Search Console, Keyword Planner and the indexing report all use it (`noDownloadHelp` in `lib/downloads.ts`).
- **Google refusing to sign in to FlashForward's Chrome**: Keyword Planner's reader recognises it (`sign_in_blocked`)
  and the card offers **Sign in without Flash's connection**; Search Console's sign-in has it folded under "Google
  says the browser may not be secure?" (route `googleSignInPlain`, refused while a job runs).
- **Keyword Planner**: the Keywords tab says ranges like 1K – 10K are normal while no ads run; a Planner file in
  another language says to set Google Ads to English instead of "found no keywords".

## 1.14.0 (2026-12-11)

Needs app 1.11.0. **Keyword Planner without a Google Ads account** (onboarding phase 6).
- Keyword Planner lives inside Google Ads. An owner with no Ads account landed on Google's sign-up, and Flash said
  "Open Tools → Planning → Keyword Planner", which they don't have. Now Flash recognises three pages, in FlashForward's
  Chrome and in Claude in Chrome (`lib/ads-setup.ts`):
  - **no Ads account yet** (Welcome to Google Ads, New Google Ads account, a first campaign, Switch to Expert Mode);
  - **payment details** asked: that step is the owner's, nothing is charged while no ad runs, and
    **Flash never types card details**;
  - **a suspended account**: why Planner won't open, appeal or make a new one.
- The Keyword Planner card shows **a 5-step checklist** to make the account (sign in yourself, New Google Ads account,
  Expert Mode and "Create an account without a campaign", country, time zone and currency, payment yourself, then
  Continue), with the step the owner is at in bold. In FlashForward's Chrome the card follows the page as it changes.
- An account's overview still goes on to Keyword Planner first (a "add a payment method" banner there isn't a stop).

## 1.13.0 (2026-12-11)

Needs app 1.11.0. **A new site with no data yet** (onboarding phase 5, the last Search Console case).
- When Search Console has the site but says "Processing data" or "No data" (Google hasn't counted any searches yet),
  Flash no longer fails with "couldn’t find the export": **Search Console counts as connected**, with zero numbers,
  and the nightly read brings the numbers once Google has them.
- The setup chat, the Search Console card and Analytics say so plainly: "Google has no searches for this site yet.
  New sites usually take a few days to a few weeks to show up. Flash reads it again every night." (An uploaded report:
  "Upload a fresh ZIP in a week or two.")
- A site that had numbers before and shows none one day keeps its last numbers (Google catching up), with a note.

## 1.12.0 (2026-12-11)

Needs app 1.11.0. **Several sites in Search Console: you pick yours** (onboarding phase 5, owner's call 2026-12-11).
Flash still finds the site's own property by itself; this is for when none is exactly the business's website.
- **Flash lists the sites the accounts have** (it reads Search Console's property picker) and says what it saw. One
  that includes the website, the whole domain (`acme.com` for `blog.acme.com`), gets **This is my site**: pressing it
  reads that one, and Flash keeps reading it from then on. Before, it only said "can't see it";
- **a bigger property is allowed:** only the website's own pages are kept, and the card says "totals and searches
  cover all of acme.com". Before, its export was refused ("pages outside the business website");
- **none fits** (another site, or the website moved): the list, and what to do (change the address in Connect your
  website, or add the site in Search Console);
- **By key:** the same, with the bigger property chosen in a list next to the key file;
- **old `http://` properties** are tried in Chrome too (By key already did).
Only property and email shapes are kept from what Flash reads (`lib/gsc-account.ts`: `cleanSites`, `propertyFit`,
`pickMessage`; `lib/gsc-export.ts`: `wider`; tests in `test/gsc-account.test.ts`).

## 1.11.0 (2026-12-11)

Needs app 1.11.0. **Signed out of Google** (onboarding phase 5). When Google shows its sign-in page instead of Search
Console, Flash now says so plainly and which account to sign in with, and gives a **Sign in to Google** button:
- **No Google account signed in** (never, or signed out later): "Google isn’t signed in, in Chrome… sign in as
  <the remembered account>" (or "with the account that has <site> in Search Console" before one is known). Before, it
  said "Select Open Search Console", a button the card didn't have;
- **the remembered account removed** while others stay: "<email> is no longer signed in to Google in Chrome. That’s
  the account that has <site>…". Before, it said the other accounts can't see the site, which isn't the fix;
- **Sign in to Google** opens Google's account chooser (signed-in and signed-out accounts, "Use another account"), then
  Search Console as the remembered account. With Claude Code it opens in your own Chrome (a link); with another agent,
  FlashForward's Chrome comes to the front. You sign in; Flash never signs in, adds or removes an account;
- **the task "Sign in to Google in Chrome"** (raised when any Google job hits a signed-out Google, closed by itself
  once one works) now names the right Chrome (your own profile with Claude Code, not "FlashForward’s Chrome") and the
  account.

Fixed: that task was raised by any error with "sign in" in it: the owner's "can't see flashforward.site" error
(2026-12-11, whose advice said "Sign in to Search Console…") raised "Google signed FlashForward’s Chrome out", and so
would "Claude in Chrome isn’t signed in". Now only a signed-out Google raises it (`googleSignedOut`), and the
can't-see message no longer says "sign in". `lib/gsc-account.ts`, `test/gsc-account.test.ts`.

## 1.10.0 (2026-12-11)

Needs app 1.11.0. **Search Console with several Google accounts** (onboarding phase 5; the owner's case: two Google
accounts in the same Chrome profile, the site under the second). Google links that name no account open the first
one, so reading Search Console in Chrome failed with "can't access", and its advice, "switch accounts in Search
Console", changed nothing for Flash's next run.
- **Flash tries each account signed in** (the first, then `authuser=1, 2…`, read from the account button), stops at the
  first that has the site (a number showing the first account again means there are no more), and **keeps its email** (`seo_sites.gsc_account`, migration `seo_gsc_account`). From then on every
  Search Console address opens as it (`authuser=<email>`): the export, the indexing read, its URL details, the links
  Flash gets for its Game plan tasks, and the setup card's link. A remembered account that's gone: it tries the others.
- **None has it:** the error names the accounts Flash tried and what to do ("I checked a@… and b@… in Chrome: none
  of them can see flashforward.site. … add one of these with Full permission"). Signed out as the remembered account:
  it says which account to sign in with.
- Flash never signs in, adds or removes an account. Only an email shape is kept from what it writes back
  (`lib/gsc-account.ts`, `test/gsc-account.test.ts`).

## 1.9.0 (2026-12-11)

Needs app 1.11.0. "Connect your website" → **Where its code is**: **Choose folder…** opens the Mac's folder window to
pick the site's folder, then reads it like before; typing the path is still there under "Or type its path". Pressing
Use this folder with nothing in it now says to choose the folder, instead of "There's no folder at (empty)".

## 1.8.0 (2026-12-10)

Needs app 1.10.0. "Get your computer ready" → **Flash can use the connected Chrome** shows the app's Chrome chain:
each link of what Flash needs in Chrome, the first broken one open with what to do and a button where FlashForward can
do it (Download Chrome, Open Chrome, Open Claude in Chrome's page, the command to copy), then this step's own check.
A robot check's **Open the window**, pressed again, replaces the tab it opened last time instead of adding another.
Also fixes 1.7.2 saying it works on app 1.8.0: it uses `chromeFailed`, added in app 1.9.0.

## 1.7.2 (2026-12-10)

An error on a setup step (Check Chrome, debug Chrome, Search Console, Keyword Planner…) has **Ask Flash about this**
and **Copy a report for support** under it (app 1.9.0's `h.problem`; on app 1.8.0 the error shows as before). Chrome
errors are kept for the support report under "SEO & AEO · Chrome".

## 1.7.1 (2026-12-10)

Needs app 1.8.0. Chrome errors on Setup say why and what to do (app 1.8.0's `src/chrome-doctor.ts`), instead of "Flash
couldn't use the connected browser. Check Settings → Agent and Chrome." **Check Chrome** on "Get your computer ready"
and the Keyword Planner check work after "Set up later": they run the app's Chrome check, which marks Chrome connected
when it passes (before, they were refused while Chrome was skipped, with no way past it there). It no longer stops
early when it can't find the extension's folder: the check itself says what's missing. Reading Search Console says
why when a Chrome tool failed. The extension check moved to the app (`claudeExtension`, still exported here).

## 1.7.0 (2026-12-10)

Needs app 1.7.0. **A robot check on the free path asks you for help** (owner's call, 2026-12-10). Debug Chrome is a new,
signed-out browser, so Google or ChatGPT sometimes ask it "are you a robot?". Before, that was only a red line on the
setup card, or a note in a run, and the job stopped. Flash still never gets around a check itself; now it asks you:
- **Setup** ("Debug Chrome opens Google and ChatGPT"): under the error, **Open Google so I can solve it** (and ChatGPT)
  brings that page to the front in debug Chrome. Solve it there, then press Start debug Chrome again. The note no
  longer sends you to DataForSEO or treg: paid sources come later.
- **Anywhere else**: every free read (debug Chrome reading Google, AI Mode or ChatGPT) goes through one place in
  `lib/data.ts`, so a robot check in any job, today's (ranking watch, reading Google, research, the AI answers check,
  the trust review, Compare) or one added later, raises the task below.
- **Jobs that run on their own** (ranking watch, reading Google, research, the AI answers check): a robot check raises
  one Flash task per site, "Help Flash past a robot check on Google". **Open the window** shows the page in front;
  **I've solved it** (or telling Flash so, which it proposes first) looks at the page again, free and at once. Still
  blocked: the task stays open (it can be moved, not closed by hand; ChatGPT's is optional and can be discarded).
  Solved: the ranking watch or Google read that was stopped starts again by itself with the same input; the AI answers
  check and research use it on their next run. A rate limit or a login wall doesn't raise it: clicking can't fix those.
- `lib/robot.ts` (new), `seoReady.seo_robot` (strict, a free check), the `openRobot` route, the `seo_robot` flow.

## 1.6.0 (2026-12-10)

Needs app 1.7.0. The backlink and publishing tasks follow Ready for you's method (owner's call, 2026-12-10): the chips
still act in one tap, but typed words go to Flash, which proposes, and nothing runs before you say yes.
- **"<directory>: free queue or paid?"**: a message with "free", "paid" or "skip" anywhere in it used to act ("is the
  free one any good?" submitted to the free queue). Now Flash proposes the choice;
- **"Add <directory> badge"**: "done" or "live" typed used to close it. Now it's checked: Flash looks for the badge on
  your live site and closes it only if it's there (the button does the same);
- **"<directory> asks for details"**: whatever you typed was saved as the answer, even a question. Now Flash proposes
  saving each detail; the task stays open until the last one;
- **"Help Flash finish <directory>"**: anything typed retried at once and closed the task. Now Flash proposes trying
  again with what you said, and the task closes only once that try works (Try again does the same);
- **"Publishing <page> didn't work"**: Try again closed the task as soon as it started. Now it closes once the change is
  published, and comes back if the live page doesn't show it;
- discarding a backlink task skips the directory, so it isn't asked again;
- a follow-up's REDO, SWAP_BATCH and BADGE_REDO still happen at once; LATER, DROP, SKIP_DIRECTORY and UNDO_LIVE are
  offered first (`seoDrafts`).

## 1.5.0 (2026-12-10)

For FlashForward `1.6.0` (it uses the app's new task checks: `check`, `settle`, `strict` in `seoReady`, and `h.check`).
**Tasks you do are checked before they close.**
- **Your Game plan tasks:** "It's done" (the button or your words) now proposes a check. Once you say yes, a new step,
  `check_proof` (`lib/check.ts`), reads the live site against the task's proof, using your agent. The result is one of:
  - **done:** it closes, on the Game plan too, with what Flash saw;
  - **not yet:** it stays open, with what Flash saw and what's left. "Close it anyway" still works;
  - **later:** the proof can only be seen in a later report, so it closes as "to be confirmed".

  A check that couldn't run never counts as done.
- **Setup tasks** (Connect Google, Get your computer ready…): "it's done" runs the same check as the card's button for
  the first step that isn't working yet (Check Chrome, Read it in Chrome, Connect Keyword Planner, Debug Chrome). A step
  that's a form on the card says so and starts nothing. These can't be closed by hand: they close once every step works.
- **"Sign in to <directory> for Flash":** "Done in Chrome — retry" tries the directory again. The task stays open
  (it used to close at once) until that try shows the sign-in worked. Typed words go to Flash, which proposes the same
  check.

## 1.4.0 (2026-12-09)

For FlashForward `1.4.0` (it uses the app's new ready hooks: `seoReady` in `module.ts`). Answering Flash's questions works again: on 9 Dec an
answer to a trust question couldn't be saved (the app's changelog has the cause).

- **Your answer is saved once you say yes.** In a Flash asks you or trust (E-E-A-T) task, Flash proposes what it will
  save ("Save as your answer: …"), and **Yes** (or typing yes) saves it to Your business and closes the task
  (`ready.seo_ask.save` / `ready.seo_trust.save`, the same `answerTask` / `answerTrust` as before). "Use your
  suggestion" and the choices propose it the same way.
- **"It's done"** in a task only you can do proposes marking it done on the Game plan (`ready.seo_task.done`).
- The flows no longer handle Save / Change it themselves (`page-tasks.ts`), and "Not now" says to tell Flash a day
  instead of pointing at a Later button that's gone.

## 1.3.0 (2026-12-06)

For FlashForward `1.3.0` (it uses the app's `agentLimit`). A directory batch never just disappears after your OK (the owner's ask of 2026-12-06: on
6 Dec all 3 approved directories turned out to be paid only, and nothing said so).

- **What came of a batch.** Once every directory you approved has reached an end (listed, waiting on you, skipped),
  the batch is written up (`lib/backlinks.ts` → `settleBatches`, after each submit run and from `plan`): History shows
  it on the approved batch ("0 of 3 listed · 3 paid only"), and each directory's end is kept in `outcome.lines`.
- **Other directories for today.** Directories Flash skipped by itself (paid only while you list on free directories
  only, submissions closed, not a directory for this business) don't use up the day: Ready for you gets "3 other
  directories I can try posting today", saying what happened to the batch you approved, waiting for your OK as any
  batch. At most three of these a day; never when outreach is paused or another batch is waiting.
- **Otherwise an update from Flash** in Ready for you says how the batch went, directory by directory, and what's next.
- **Today on Backlinks**: a line under Directory outreach ("Today: 3 approved → 0 listed · 3 paid only, skipped"), a
  link to the batch waiting for your OK, and a **Today** filter showing those directories. A directory Flash skipped
  says why on its chip ("Paid only, skipped", "Couldn’t be listed").
- New column `seo_backlinks.skipped_by` ('flash' or ''), filled for the paid-only skips so far (migration
  `seo_backlinks_skipped_by`). Batches approved before 6 Dec only get their outcome in History, no update about old days.
- **Paid directories marked paid in the catalog** (`directories.json`), checked on their own submit pages on 6 Dec:
  Toolify.ai ($99), TopAI.tools ($47+), Aitoolnet ($9.90), There's An AI For That, AITopTools ($59), BetaList (payment
  always required), AIxploria ($79+). They were listed free or freemium, so a batch could offer them. Businesses that
  already have them get the price too (migration `seo_backlinks_paid_checked`). The next 50 free-listed directories in
  the queue were checked the same way: 13 have a free option, 20 show their plans only after a login, 14 are down or
  aren't submit directories.
- **Dead directories taken out of the catalog** (`directories.json`, 1024 → 1015), re-checked live on 7 Dec. Dead:
  neeed.com and aistash.co (domains for sale), launchtoday.co (redirects to a gambling site), saashubdirectory.com (no
  longer exists), easywith.ai (only a certificate error). Not directories at all: MAGNiTT, GodOfPrompt, AIhub, Sidebar.
  Migration `seo_backlinks_dead_removed` deletes their rows where they were never tried. Hot100.ai, Sitelike.org,
  Startup Ranking and NaNAI, first thought dead, are live directories and stay.
- **AlternativeTo's false "Application Icon is required".** Filling the Website makes AlternativeTo load that site's
  icon by itself, and its form checks the icon a moment before it records one, so the error shows next to an icon that
  is set (found on 7 Dec: the agent re-uploaded the logo through both tries and never submitted). Our upload was fine
  all along. The directory skill (`skills/directory-submit.md`) now says: an error that contradicts what the page
  shows may be stale; don't re-upload, press Submit, and judge by the errors after it.
- **A failed try keeps the whole story.** Its note (what blocked it and everything the agent tried) is kept up to
  1,500 characters instead of 400, which cut AlternativeTo's off mid-sentence on 7 Dec.
- **Keyword Planner's check never comes forward** (the owner's rule of 2026-12-07: nothing a job does changes your
  screen). It used to when its run was marked as yours, and that also covered a run you rescheduled ("Stop and run
  again at…") and research you started that connects Keyword Planner on the way, so it could jump in front at any
  time. The tab stays open behind; the Google setup task in Ready for you and Setup's Show open it when you're ready.
- **Your agent running out of usage pauses submissions, without using tries** (the owner's ask of 2026-12-06: Codex
  hit its usage limit and the run counted a failed try for each of 3 directories, with each note blaming the
  directory). The run stops at the first directory that gets the limit, puts it back in the queue with its try
  given back, and waits until the time the agent gave (new columns `seo_backlink_settings.agent_wait_until` /
  `agent_wait_note`). Until then `plan` and a batch's go-ahead don't start a submit run (the owner's own Submit /
  Try again buttons still do); once it resets, the next plan starts them. The run's summary says "Paused until
  10:08 PM: Codex hit its usage limit · 3 directories wait, no tries used", and Backlinks shows the same line.
  Migration `seo_backlinks_agent_wait` gives back the tries run 290 used on 6 Dec.

## 1.2.0 (2026-12-06)

For FlashForward `1.2.0`. The AI answers check, per the owner's rules of 2026-12-06.

- **Our own glitch isn't an error any more.** Reading a page in the half second it switches (a redirect, the jump after
  Enter) failed with "Cannot find default execution context"; debug Chrome now reads again a moment later
  (`lib/debug-chrome.ts` → `steady`). On 6 Dec it failed 12 of 28 checks.
- **A site that blocks us is skipped, not retried.** Google (AI Overview + AI Mode, one site) and ChatGPT are asked
  until they answer everything or block us: a bot check, a rate limit, a login wall, no message box, or 2 timeouts in a
  row on one engine. A blocked site isn't asked again in that check, the other carries on, and the check still counts
  as complete. What was blocked, after how many questions and why, is in the run (`output.blocked`) and its summary.
  A timeout now says what the page showed.
- **Failed answers are left out of the numbers** (new column `seo_ai_runs.failed`, filled for older rows): a timeout, a
  block or our glitch isn't "asked, not named". Google showing no AI Overview is still a real result. An empty AI Mode
  reply is a failure, not a result.
- **Complete = every question asked on every site that didn't block us.** A crash (or debug Chrome dying: 3 errors in a
  row) or a plain Stop isn't complete. The first check retries each morning until one is complete; after it, the check
  runs every 3 days in the evening from the last complete one, and a due check that was cut off is carried on the next
  morning from 09:00, asking only what it didn't get to (`input.fill`, `aiCheckDue`).
- Checks from before 1.2.0 that asked every question but were marked "Stopped part-way" because FlashForward restarted
  are counted as done (migration `seo_ai_complete_runs`). For Pillar that's 4 and 5 Dec, so the first pass moves on.
- **Google's results are read again.** Since 5 Dec the script that reads Google's page (`lib/engines.ts`, the "People
  also ask" line) didn't parse: a `\n` written once inside the template string. Every debug Chrome read of Google came
  back empty, so the AI Overview was saved as "No AI Overview shown" and a Google results read found nothing. Fixed,
  and `test/seo-engines.test.ts` now compiles every engine script. The 21 empty AI Overview reads of 5–6 Dec are
  marked failed and left out of the numbers (migration `seo_ai_overview_unread`).
- **Debug Chrome works behind what you're doing.** Each read opens in a window of its own behind yours (FlashForward
  1.3.0, `openTab`), so a check never switches you to its window. Keyword Planner comes forward only when you started
  the check and it needs you.

## 1.1.1 (2026-12-05)

For FlashForward `1.2.0` (Later from a chat).

- **One directory batch waits at a time** (`planDailyBatch`): while an earlier batch is still in Ready for you (or moved
  to a later day), no new one is planned, so the same directories aren't offered twice and a batch moved later comes
  back as that day's batch. The Backlinks bar doesn't offer "Review today’s batch" while it's moved later.
- "Not now" in a Game plan or publishing task chat points to **Later** above the message box.

## 1.1.0 (2026-12-05)

For FlashForward `1.1.0`. Harsh's branch merged onto the 1.0.0 baseline: its 1.2.0–1.6.2 are kept below as they were written.

### Was 1.6.2 on Harsh's branch (2026-12-05)

- **Backlinks table, calmer** (`page-backlinks.ts`): one main action per directory, only when it needs you (Review, Open
  task, Add URL, Include), and the rest under ⋮ (Submit now, I listed it myself, Not a fit, Skip, Back to pending, Fill it in myself, which was
  "Form"). Under each name only the category, plus why it fits while it's still to decide (parts that repeat the DR,
  link or category columns dropped). Flash's notes on each try moved to the status chip's tooltip (still searchable).
  The actions column lines up with the table again (its cell was a flex box).
- **Directory outreach bar, calmer**: Flash plans, submits and checks listings by itself every day, so the buttons that
  only start one early (Plan a batch now, Submit queued now, Check listings now, Match directories again) moved under ⋮
  with Settings & kit, Add a directory and Pause outreach. Only "Review today’s batch" stays a button, when a batch waits
  for you.
- **Setup: connections first, then Settings** (`page.ts` `settingsSection`, `page-backlinks.ts` `backlinkSettingsCard`):
  the connections stay together (Search Console, website, Keyword Planner, this computer, data sources), and below them a
  Settings section holds how Flash works: Publishing (how changes go live, Pause), New pages a month, Names Flash looks
  for in AI answers, Who stands behind the site, and Directory outreach (on or paused, the email for listings, how many a
  day, paid or not, how Flash matches directories with Match again). Backlinks' "Settings & kit" is now just the
  Submission kit, with "Outreach settings" in its ⋮ and a Change link on the bar, both scrolling to Setup → Settings.
- Game plan shows only open work: to do, in progress, and waiting for you. A task that is done or dropped leaves the
  Game plan, instead of staying at the bottom crossed out (the owner's rule). It goes into History with what was done
  or why it closed: "Done: …", "Dropped: …" (you) or "Flash dropped: …". `planTasks` reads open tasks only;
  `history` adds closed tasks. Marking a task done or dropping it yourself, and the audit closing one whose check
  passes, now each leave a note that History shows.

### Was 1.6.1 on Harsh's branch (2026-12-05)

- The weekly indexing check reads individual URLs from Search Console’s indexed and excluded lists in Chrome. It inspects up to five missing priority URLs and shows exact matches and crawl dates inside each page. The site-wide report is available under Indexing details.
- Google’s “Alternative page with proper canonical tag” is treated as an expected exclusion.
- Deploy check: a `www.` site address is matched to its own host project again (`siteChecks` in `lib/deploy.ts`). Before,
  `https://www.pillarapp.site` was matched as "www", so another Vercel project on the same repo (blocked) decided for
  the site's own (deployed), and a live change stayed "didn’t deploy" with its task open.
- **A playbook for directory forms** (`skills/directory-submit.md`, in every submission's prompt, any agent): the patterns
  real forms are built from (embedded forms, rich-text editors, hidden uploads, checkboxes under labels, pop-ups,
  styled dropdowns, multi-step forms, Submit waiting for a choice, validation errors) and their fixes; never leave a
  form after typing into it; don't repeat a failure; try three ways before "failed", listed in `tried` (shown in the
  directory's notes with the blocker first).
- Directory submissions get the logo as a square 500×500 JPG and PNG on white too (`logoFormats`, drawn by headless
  Chrome next to the kit's logo, made again when it changes): ToolPilot's form takes only a 500×500 JPG, and the kit's
  logo was WebP.
- Live check: a change with no words a visitor reads (a directory badge: a link and an image) is checked by its new
  link and image addresses (`wantsOf` in `lib/publish.ts`), so it becomes "Live and checked" instead of "couldn’t check".

### Was 1.6.0 on Harsh's branch (2026-12-05)

Backlinks finish what they start: every directory ends submitted and checked, skipped with the reason, or waiting on
the owner with a task that says exactly what Flash needs. Migration `seo_backlink_attempts` (tries per directory, the
owner's note for the next try).

- **Details Flash doesn't have**: a new `needs_info` outcome. Flash fills what the kit and the website say, never
  invents facts, and asks for a required field it can't fill truthfully in a "<directory> asks for …" task (one
  question at a time). Answers are saved in the kit (`materials.answers`, shown in Backlinks → Settings & kit with
  Forget) and used on every later directory; the directory is submitted again once nothing is missing.
- **Logins**: the submission uses the full browser (`fullBrowser`) when Chrome is connected. Flash may use "Continue with
  Google" with the submission email's Google account and read sign-in codes in Gmail; it never types a password. A wall
  it can't pass becomes "Sign in to <directory> for Flash"; the owner's words on Retry go to the next try.
- **Paid**: with paid directories off, a paid-only directory is skipped with its price on the row (no card), and a free
  queue vs paid fast-track takes the free tier. With them on, the card / choice task as before.
- **Badges**: the draft pulls the site from GitHub first (`freshenSite` in `lib/publish.ts`), adds the badge next to
  the site's other badges, can read the directory's badge page for the real image, and must match the file exactly
  once. No fitting edit, or no site folder: a task with the snippet instead of a silent failure. A badge edit that
  can't be published (the file changed) is redrafted from the file as it is now, twice, then becomes a task (it used
  to say "Flash will redraft it" and never did). A redraft gets a new item id (a decided item can't be updated).
  Once the badge is live the next submission is told so, and doesn't stop at "badge" again.
- **Anything else**: a try that fails or gets stopped is tried again after 3 hours; after 2 tries, "Help Flash finish
  <directory>" with what went wrong, and Try again (with the owner's words), I listed it myself, or Skip. Directories
  left "submitting" by a run that died are recovered by the heartbeat. A directory is claimed before Chrome opens it,
  so two runs never submit the same one.
- **Verify**: new `backlink_find` step looks every 3 days for the listing page of submissions with no listing URL
  (most directories review first); found and linking to the site → live; still not out after 45 days → a help task.
- **Discards with words**: a discarded paid directory or batch is skipped right away (it used to stay "needs approval"
  because only discards without words reached `feedback`). A badge edit gets follow-up actions `BADGE_REDO` and
  `SKIP_DIRECTORY` (asking for edits on a badge used to do nothing); discarding one without words skips the directory.

### Was 1.5.1 on Harsh's branch (2026-12-04)

- Add a live Backlinks task on **SEO & AEO → Game plan** (`backlinks:daily`) and a daily routine in **Schedules** once Backlinks onboarding finishes.
- Start directory matching (`backlink_qualify`) immediately when Backlinks onboarding completes (instead of waiting for the next heartbeat/quiet-hours window), and automatically generate today's batch approval right after matching finishes.
- Support **Ask Flash** / edit follow-ups on `backlink_batch` items (`SWAP_BATCH` in `seoFollowUp`) so swapping, removing, or adding custom directories updates the batch and restores it to **Ready for you**.

### Was 1.5.0 on Harsh's branch (2026-12-04)

The owner's rule for a new site: research first, every step of it, none skipped; then the first report; only that
report makes the Game plan. Every business from before (Pillar) keeps the old flow (`seo_sites.first_pass = 'legacy'`).

- **Every research step is required, in order** (`lib/first-pass.ts → REPORT_PASS`): site audit → Search Console
  (`gsc_read`) → seed searches and autocomplete (`research_seeds`) → Keyword Planner's related searches and monthly
  searches (`kw_planner`) → Google's results and "People also ask" (`serp_read`) → targets and buyer questions
  (`research`) → buyer questions → AI answers check, ranking watch → competitor study, Google indexing → **the first
  report**. A step that can't do its part fails with the reason (no "goes on without it"), is tried again each morning,
  becomes a Flash task after 3 failed days, and everything after it waits, for as long as it takes.
- **Flash tries first.** `gsc_read` looks for the Search Console property in Chrome when it isn't connected;
  `kw_planner` runs the Keyword Planner connection itself when it isn't connected; `serp_read` starts debug Chrome when
  no key is connected.
- **Research split into its own steps** (`lib/research.ts`): each part saves what it read on the site
  (`seo_sites.research_work`) for the next. A legacy site still does every part in one `research` run, as before.
- **Tasks are written, not worked, until the first report.** `store.addTasks()` keeps every task a step finds as
  `noted` (with `found_by`), never scheduled or worked. The owner's own follow-ups are never held.
- **The first report** (`lib/first-report.ts`, skill `first-report.md`): reads all the data and every noted task, writes
  the report (Research → "The first report"), keeps, merges or drops each noted task, adds what the data shows that
  nobody noted, and puts them on the Game plan in its order (`scheduleTasks({ byPosition })`).
- **The Game plan before the report** shows the first pass: each step, its status (done, running, trying again
  tomorrow, needs you, waiting for the step before it) and how many improvements are noted.
- **Monthly research for a new site** runs the same required steps in order (Search Console → seeds → Keyword Planner →
  Google → choosing), from the first Tuesday of the month; a failed step is tried again the next day.
- **Every target that isn't moving gets a task, always** (the owner's rule; `lib/trend.ts`, `lib/stuck.ts`). For each
  target search with a page, plain code compares the last 28 days with the 28 before (Search Console impressions and
  average place; Flash's Google ranking watch when there are under 50 impressions). Average place in the **top 5: the
  page is left as it is**, even with flat impressions (a broken page may still be fixed, a bad change undone; it's
  looked at again if it leaves the top 5 or its impressions fall 30%). **Below the top 5: climbing** (place better by
  1, or impressions up 10%) is left to climb; **neither moved: a task is required**, in every weekly review and in the
  first report. Claude decides what to change (intent, the competitor brief, our guides, links into the page,
  structure, AI answers) and names the lever; Flash writes the task itself if Claude didn't. Levers tried before, and
  their day-30 results, are passed in so the next month tries another. One change per page per month still holds.
- Top-5 pages are held like a page in its month (`holds()` in `lib/changes.ts`), so no task changes them; new tasks
  from the review and the first report lose those pages.
- The review now gets each target page's own audit findings (links into it, structure, schema, depth) and whether
  it's moving. Skill `review.md`: top 5 is left as it is; "a quiet week" no longer covers a target that isn't moving.
- Search Console's 3-month export is kept per search and page (`seo_gsc_top` kinds `query90`, `page90`, migration
  `seo_gsc_quarter`), so the first check has a month before to compare with.
- **The site's stage decides the month's mix** (the owner's rule of 2026-12-05, `lib/stage.ts`, every site). Plain
  code reads it each time research runs: **Starting** (under 15 pages, or under 1,000 Search Console impressions in 28
  days): new pages are the work, **10 a month**, specific winnable searches, core pages then depth on one topic; up to
  10 new targets a month, 40 active. **Growing** (in between): **6 new pages**, 8 new targets, 40 active.
  **Established** (50+ pages and 5,000+ impressions): **6 new pages**, 8 new targets, 50 active; improving what exists
  comes first (merging pages that compete, refreshing ones losing impressions). New targets a month are never fewer than
  new pages (each new page is for one search), and never past the active cap (retiring makes room). Research and the
  first report say the stage and why. (The note in migration `seo_new_pages_auto` gives the first numbers; these replace them.)
- **A new page only when no existing page fits.** Research sees the site's pages and names the one a search belongs to;
  otherwise the search is worked into it. Each new target says where it came from (Search Console, Keyword Planner,
  People also ask, competitors, autocomplete).
- **New pages a month: Auto** (migration `seo_new_pages_auto`: the column may be empty, empty by default). Auto uses the
  stage's number; a number the owner picks in Setup → Website wins. Existing sites keep their number (Pillar: 6).
- **What kind of page to build comes from the search results, not a rule** (the owner's call of 2026-12-05). No quota of
  landing pages, comparisons or guides: each new page is the kind Google already ranks for its search. A "Write a new
  page" task now **waits for its competitor brief** (`lib/work.ts → briefWait`): Flash queues the competitor study for
  that one search (or Ranking watch first, when Google hasn't been read for it) and looks again in a few hours. The
  wait is checked in `plan()` (`newPageWaits`), plain code, so it never uses one of the day's agent runs. After
  14 days without a brief it writes the page from research's own read of Google and its own search, and says so.
  The task shows what it's building ("Building a comparison page: the kind that wins …"); research's report shows the
  kind Google ranks for each new-page target, or that the competitor study will decide. Skills `new-pages.md`,
  `research.md`, `first-report.md` and the Starting advice no longer name page types to build first.
- **A new page is followed once it's live.** When Flash publishes it, its target search points to the page instead of
  "new" (`recordChanges`), so the stuck check, the competitor study, Ranking watch and internal links follow it.
- **Ranking watch reads at most 25 searches a week in debug Chrome** (`CHROME_READS`, `readOrder` in `lib/ranks.ts`):
  never read or unread for 2 weeks first, then new pages, targets not moving, places 4–15, then the longest unread. The
  rest are read next week. A paid source (DataForSEO, treg) still reads every target every week.
- **The competitor study does 10 searches a week** (was 5; time limit 45 minutes), targets not moving and new pages
  first, so with 40–50 targets each brief stays under about a month old.
- **Internal links are their own track** (the owner's call of 2026-12-05, `lib/links.ts`). The crawl records every link
  between our pages with its words and whether it sits in the page's own text or only the menu/footer; each audit saves
  that as the link map (`seo_links`, migration `seo_links`, rebuilt each audit). Only links in other pages' text count:
  "Pages you want to rank are well linked" now says how many are in text and how many only in the menu. Instead of
  per-page audit tasks, **one Internal links task a week** works the pages that need links most: new pages and targets
  not moving first (they want 5), then target pages under 3, then pages nothing links to; up to 6 a run. Flash adds one
  link inside the text of 2–3 related pages each, in varied words people search. Its own rules: a link added doesn't
  count as the page's change for the month and isn't blocked by the page linked to or by top-5 protection; only a draft
  already waiting holds a page; at most 3 new links a page a week; every word stays (`onlyAddsLinks`), never in a menu,
  footer or shared template. A target not moving whose lever is "links" is worked the same way, on other pages.
  Test: `test/seo-links.test.ts` (2), no database.
- **Signed out of Google: Flash says so at once.** When a Chrome step (Search Console, Keyword Planner, the indexing
  report) fails because Google wants a sign-in, a Flash task "Sign in to Google in FlashForward’s Chrome" appears right
  away with Try again (not only after 3 failed days), and closes itself once a step works again (`googleSignIn` in plan).
- **Follow-ups and the new rules.** A comment can't start a task that's still noted for a new site's first report: what
  the owner said is kept with it for later. When the owner drops or discards a stuck target's task, that target isn't
  required again for 28 days, so Flash doesn't come back with another lever every week after a no.
- **New pages get 60 days** before the stuck check judges them (`NEW_PAGE_GRACE_DAYS`, from `seo_page_changes.new_page`):
  a new page often needs 2–3 months to rank. A top-5 new page is still left as it is; an unindexed one is still fixed.
- Migration `seo_first_report` (adds columns and the `noted` status; every existing business set to `legacy`, nothing
  removed). Tests: `test/seo-first-pass.test.ts` (15), `test/seo-trend.test.ts` (11) and `test/seo-stage.test.ts` (5),
  no database.

### Was 1.4.0 on Harsh's branch (2026-12-04)

The first pass works like Harsh's chain again (research → questions → AI check, ranking watch → competitor study,
review after both), without `runs.depends_on`: the order is a list in the module, and the loop stays as it is.

- **`lib/first-pass.ts`**: the steps after the first research, each with the steps it comes after. `plan()` walks the
  list and queues a step through `firstRun()` only once all of them have finished.
- **Nothing is skipped.** The AI check no longer waits for buyer questions and a connected source before it's even
  queued, and the review no longer goes ahead without it; the ranking watch no longer waits for targets. A step that
  can't do its work fails with the reason, is tried again each morning and becomes a Flash task after 3 failed days,
  and the steps after it wait.
- **Back in the first pass:** buyer questions (`questions`, only when research wrote none) before the AI check, and
  the first indexing check (`index_watch`).
- Test: `test/seo-first-pass.test.ts` (the order, no database).

### Was 1.3.0 on Harsh's branch (2026-12-04)

The owner's order for research: Search Console first, then keyword research with real numbers, then targets and buyer
questions chosen from both.

- **Search Console first.** When Search Console is connected and its numbers are older than 7 days (or missing), it's
  read before keyword research starts (`plan()`). A read that fails that day doesn't hold research back.
- **Keyword Planner inside research.** With no DataForSEO or treg key, research reads monthly searches for up to 80
  searches in Keyword Planner in Chrome (the seeds, then the Search Console searches, then question-style and other
  autocomplete wording) before choosing targets. No more "not checked" for every target; the Keywords tab's button
  stays for reading more. The read is `readPlanner()` in `module.ts`, shared with the `planner_volumes` step.
- **Buyer questions from the data.** Research lists the real searches phrased as questions or with a buyer's comparing
  words (Search Console, autocomplete, with monthly searches and impressions), and each buyer question names the search
  it comes from. Kept in `seo_questions.source` (migration `seo_question_source`) and shown under each question on the
  Keywords tab ("From “…” · 1,300 searches a month · 40 Search Console impressions").
- **Keyword Planner's related searches.** Research also runs "Discover new keywords" in Keyword Planner from the 10
  main seeds (offer, price and comparison first): Google's own related searches, each with its monthly searches. The
  100 biggest new ones join the candidates; the volumes read then covers only what's still missing. `readPlanner()`
  has an `ideas` mode for it. Research's time limit is 50 minutes (was 40).
- **Google's "People also ask".** Reading Google's results (debug Chrome, or DataForSEO / treg) now keeps the
  "People also ask" questions (`SerpResult.paa`, `lib/engines.ts`). Research lists them next to the question-style
  searches for the buyer questions; a question built from one shows "Google's “People also ask” under “…”" with that
  search's numbers. The research report lists them per search.
- Skill `research.md`: buyer questions are built from the research data; another wording of a search (bengali /
  bangla) belongs to the page that already covers it, never to a new page.

### Was 1.2.0 on Harsh's branch (2026-12-04)

Needs app 1.2.0 (`src/browser.ts`).

- **Game plan tasks get what they need themselves first.** A task gets the full browser (`fullBrowser`: Search
  Console, Keyword Planner and whatever else the owner is logged in to in the agent's Chrome) plus web search, writes a
  plan first (what it needs, where it gets each piece, whether it can finish well itself), and asks the owner only for
  what it truly can't get. SEO adds how to use Search Console (URL Inspection, the URL list behind each indexing reason,
  Performance) and Keyword Planner. Time limit 30 minutes (was 20).
- **A question to the owner says what Flash tried** (`ask.tried`, shown on the "Flash asks you" card), and the prompt
  no longer lets Flash ask the owner for data it can read itself.
- **Search Console export may type** in Search Console's own search boxes (property picker, top search) to reach the
  property's report. Filters, date ranges and settings stay untouched.
- Keyword Planner's profile helpers moved to `lib/planner.ts` (`plannerProfile`, `rememberedPlanner`).

## 1.0.0 (2026-12-04)

The first open-source release, for FlashForward `1.0.0`.

- **Setup & Google integration:** Connect website (folder or GitHub, sitemap mapping), Google Search Console (service
  account key, FlashForward Chrome export, or ZIP upload), and Google Ads Keyword Planner (dedicated or extension Chrome
  with account verification).
- **The first pass & schedules:** First audit, keyword research, ranking watch, competitor study, AI answer check, and
  review run in sequence via `firstRun()` without waiting for weekly schedules, then transition to weekly/monthly runs.
- **SEO & AEO checks and execution:** Weekly 34-check crawl audit, target searches & buyer questions, AI answer scoring
  (Google AI Overview, AI Mode, ChatGPT), Search Console nightly sync, Google indexing watch, E-E-A-T trust review, and
  Game plan tasks with page-edit approvals, publishing (live or PR), deploy verification, and undo.
- **Backlinks (directory listings):** Directory catalog, fit qualification, keyword-optimized submission kit, daily
  approval batches, Chrome submissions, badge fixes, and live listing checks.
- **Dashboard:** Overview, Analytics, Pages, Keywords, Game plan, Backlinks, and Setup tabs with empty states before a
  site is connected.
