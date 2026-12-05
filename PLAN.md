# FlashForward platform: what's done, what's next, who builds what

Updated 2026-11-30. Two people build at the same time: **Swayam** (Social posts) and **Harsh** (SEO & AEO).
Each workstream has its own files, its own database tables and its own local database, so neither waits for the other.
How a module is built is in [AGENTS.md → Building a module](AGENTS.md#building-a-module).

## Done

| Part | State |
|---|---|
| One process: dashboard, API, heartbeat (`npm start`) | Works |
| Versions (1.0.0, 2026-12-01): one app version plus a version per module, same major; a module that doesn't fit is skipped, not loaded; runs and approvals record the versions; `npm run versions`; changelogs ([AGENTS.md → Versions](AGENTS.md#versions)) | Works |
| Postgres (embedded, or `DATABASE_URL`), SQL migrations under a lock | Works |
| Heartbeat loop: `plan()` per tool → queue in `runs` → claim (SKIP LOCKED) → run → log; lease + recovery after a crash, one retry, Stop. Since 2026-12-02: one loop for every business with quick and long lanes (1 + 1), one job per business per lane, turns by business; per-business quiet hours, time zone and daily limit (incl. Custom); Settings → The loop now / Engine, `ff loop`. Rules frozen in [AGENTS.md → The loop](AGENTS.md#the-loop), checked by `npm test` | Works: 46 checks; real-account run pending |
| Brain: `claude -p` in safe mode, empty temp folder, only the tools a step names; Claude in Chrome read-only | Works (Chrome: read tested) |
| Several businesses, switcher, onboarding (website read → questions), competitors search | Works |
| Connectors: a tool lists its `needs`; each missing one becomes a Flash task with steps and a key box; keys are checked and kept server-side; `ff connect <id>` with hidden input | Works (key check tested offline) |
| Business folders `data/businesses/<id>/` + `documents` index; Research tab | Works |
| Module hooks: `Tool.state`, `Tool.routes`, `manual` steps (server); `frontend/lib/modules/` (dashboard) | Built, type-checked |
| Social posts → ideas (Claude, with evidence) | Works: tested on a real business |
| Social posts → product photos, write a post (caption + slides drawn by Chrome) | Works: the loop wrote Pillar's first post on its own (2026-11-26) |
| Social posts → posting on Instagram (approve → scheduled → `social.publish` → posted, with the link; Try again; weekly token refresh) | Works on Pillar's real account (first posts 26 and 27 Nov); also tested against a fake Instagram (carousel, single picture, lost reply, taken back) |
| Social posts → AI pictures (Gemini / OpenRouter), connect Instagram in Chrome, weekly competitor study, lessons | Built, not yet run with real keys |
| Social posts → the Plan: purposes, endings, a calendar 4 weeks ahead (`social_slots`), Plan / Calendar / Ideas / Styles / Results tabs | Works: tested on a copy of Pillar (2026-11-28) |
| Social posts → weekly research (`social.research`, findings in `social_notes`), ideas per day citing findings | Works: 13 findings in 43 s; ideas for every open day |
| Social posts → styles (`modules/social/styles/`, 8 page styles + designed), make = style + content + draw + Flash's check | Works: made, checked, restyled, words edited and redrawn, discarded with a reason, undone |
| Social posts → approve schedules for the day's time; results at 48 h and 7 days (`social.measure`); weekly `social.learn` (lessons + nudges) | Scheduling tested with fake keys; measure tested against a mock Instagram (with and without the insights permission); learn tested with Claude on fake results. **Not yet on a real account** |
| Social posts → Reels, V1: the `reel-slides` maker (screens drawn at 9:16 → ffmpeg → MP4) and the Slideshow style; Reels posted with Instagram's resumable upload (no image host) | Works: Flash made a 20 s Slideshow Reel for a copy of Pillar in 74 s; posting tested against a fake Instagram (failed upload → Try again → posted once). **Not yet posted on a real account** |

## Workstream A: Social posts (Swayam)

Prove the pipeline one stage at a time, starting at the end: posting.

1. **A1. A generic post, end to end.** Done 2026-11-26: the loop collected 24 product photos and wrote a 4-slide carousel.
2. **A2. Post it on Instagram through the loop.** Done: posting on Pillar's account since 26 Nov. Approve → `scheduled` → the heartbeat runs `social.publish` → `posted`
   with the post's link. Uses the official Instagram API, with images given a short-lived public URL.
   New connectors: `instagram_api` (access token) and `imgbb` (image host key). Detail in "A2 in detail" below.
3. **A3. Keep the token alive.** Built: a weekly `social.refresh_token` step (Instagram tokens last 60 days).
4. **A4. Purposes, styles and the calendar.** Done 2026-11-28 (branch `social/plan-styles`). Every post has a purpose
   (Entertain, Connect, Show, Prove, Teach, Sell), an idea that serves it, and a style that carries it; a post may end
   with a second purpose as a call to action. The model and the loop: [modules/social/README.md](modules/social/README.md).
5. **A5. Reels, as cheaply as possible.** Most Reels cost no more than a post (Claude writing the words); only AI
   video costs money per Reel. Every video maker writes a **timeline** (scenes, fades, sound) and one ffmpeg renderer
   (`modules/social/lib/reel.ts`) turns it into the MP4. Words are drawn by our layouts, never by a video model.
   - **V1. Slideshow Reel through the loop.** Done 2026-11-30 (branch `social/reels`). Detail in "Reels V1" below.
     Left: post the first one on Pillar's real account (the resumable upload is only tested against a fake).
   - **Meme reaction Reels (testing, 2026-11-30).** The `clip` maker and the Meme reaction style: a caption card on
     top, a reaction clip under it (GIFs played as they are, green screens keyed), the clip's sound or music. Clips
     come from `modules/social/memes/`: files, or a local `index.json` of links built by `scripts/meme-index.ts`
     (fetched when a post uses one, kept in `memes/cache/`). Clips and index are git-ignored: never in the repo.
     For testing the index links 634 reaction GIFs from our fork `swayam1998/animated-gifs-1` (of `snipe/animated-gifs`;
     16 brand-safe mood folders; the repo has no licence, so these are for testing, decided by the team). Flash's check sees a still of the clip it
     picked and swaps it when it isn't safe for a brand (it swapped a GIF of a recognisable actor in the first test).
     Made 2 for a copy of Pillar, 32–37 s each. Second clip style: Tweet reaction (the business's tweet card on top,
     the GIF under it).
   - **V2. Animated screens**: Chat (messages arrive), Notes (typing), List (points one by one), recorded from the
     layouts in Chrome frame by frame. Free.
   - **V3. Clip library**: Pexels (and Pixabay) clips fetched when a post needs one and kept in `data/library/`; a
     shared index of clip ids + Claude's tags in the repo (never the files: their licences forbid redistributing).
     Proved with the Wall-of-text Reel. Needs a free Pexels key (a connector).
   - **V4. The owner's own clips** (phone clips, screen recordings, memes they have the rights to, each with an
     "I have the rights" tick) → Hook-and-demo Reel.
   - **V5. AI video** for a few styles (talking objects, clay): local open models first, a keyframe check before
     paying to animate, every paid clip kept in the library for reuse.
   - Not as sources: Pinterest and Vlipsy (their clips aren't licensed for a business's posts); fine for research.
6. **Next, besides Reels:** run A4 on Pillar for a week and tune the skills and styles from what you approve and
   discard; read real results once posting is connected; then the `ai-scene` maker (Gemini draws the scene).

Owns: `modules/social/` (everything: module.ts, lib/, skills/, styles/, page.ts), `src/media.ts`, migrations named `*_social_*`
(`social_slots`, `social_notes`, `social_metrics`).

Core-file changes in A4 (heads-up to Harsh):
- `src/store.ts`: ideas carry `purpose`, `ending` and `notes` (the research findings they cite).
- `src/server.ts`: `/social/<what>` also starts `research`, `learn` and `previews`; "Post on Instagram" on an approved
  post posts it now.
- `web/src/main.ts` + `web/src/modules/index.ts`: modules can now handle forms (`forms`), inputs (`data-input`,
  `data-change`), add to an approval in Ready for you (`review`, with its own Save while editing), and get more helpers
  (`act`, `conn`, `md`, `doc`). Useful for SEO's fixes too.
- `web/src/data.ts`: a tool's `steps` can be any length.

**Ad-picture styles (2026-11-28): Page post.** A style with a `picture.md` gets one picture from the image model with
its words in it (Gemini 3 Pro spells well), briefed from the style's prompt template, not free-form. Flash's check reads
the words; wrong → made again once → still wrong → the layout draws the ad itself. `src/media.ts`: `makeImage` takes a
shape (`aspect`). First real one: Pillar, “Ek coin, ek message”, about $0.22 (Claude $0.08 + picture $0.134). Next: the
other AI-scene styles (held sign, billboard, flyer…) are mostly a `picture.md` each.

**Reels V1 (2026-11-30): the `reel-slides` maker and the Slideshow style.**
- A style with `"kind": "reel"` draws its screens at 1080×1920 (`slide(k, css, body, REEL_H)` in `kit.ts`); its
  `render.ts` may export `seconds(content)` (how long each screen shows). After Flash's check, `drawReel()` makes the
  MP4 (`lib/reel.ts`: each screen with a slow zoom, cross-fades, H.264 + AAC 48 kHz, `+faststart`, 3–90 s). The item
  is `format: 'reel'`, `files: [reel.mp4]`, `images` = the screens (thumbnails), `video` = the MP4's URL. Editing the
  words redraws the screens and makes the video again (seconds, no Claude).
- Posting: `media_type=REELS&upload_type=resumable` → the MP4 sent to the `uri` Instagram returns (`Authorization:
  OAuth`, `offset: 0`, `file_size`) → wait for `FINISHED` (up to 9 min) → `media_publish`. No ImgBB for Reels. Tested
  with the Unified-login token shape; Meta documents resumable upload for Facebook Login apps only, so an
  Instagram-login token (`IGAA…`) may not post Reels.
- ffmpeg is a system tool, like Chrome, not an npm dependency: found at the usual paths or `FF_FFMPEG`. Without it the
  Reel styles show "Needs ffmpeg on this computer" and Flash never picks them.
- Music: royalty-free tracks you may use go in `data/music/` (not in the repo); a Reel picks one, else a silent track.
  Posting through the API can't use Instagram's music library.
- Core-file changes (heads-up to Harsh): `src/server.ts` serves `.mp4` from `/media/` with byte ranges (players seek;
  Safari needs it); `web/src/main.ts` plays a Reel in Ready for you, offers its download, and `postOn(r)` no longer
  asks for ImgBB for a Reel; `web/src/app.css` a 9:16 player; `src/media.ts` `renderSlides` takes a size.

**Usage page (2026-11-28), shared by every module.** Core-file changes (heads-up to Harsh):
- New `usage` table (migration `*_usage.sql`) and `src/usage.ts`. Every Claude call is recorded in `src/brain.ts` with
  the tokens and cost Claude Code reports; `src/heartbeat.ts` labels each run so calls inside it (even direct `think()`
  calls) are attributed to its business, module and step; `src/server.ts` labels chat and file reading and serves
  `GET /api/usage`. `src/media.ts` records pictures (Gemini priced from a list, OpenRouter as reported) and ImgBB.
- `src/tools/types.ts`: optional `expect(b)` on a tool, for the forecast. SEO can add one for its weekly steps.
- `web/src/main.ts`: a Usage link in the sidebar (and in Settings on phones) and the `#/usage` route; the page is
  `web/src/usage.ts`.

### A2 in detail

- Instagram side, done once by the owner: a public **professional** (Business or Creator) Instagram account; a Meta app
  owned by a business portfolio. **New apps only get "API setup with Unified login"** (Meta: "API setup with Instagram
  login is not available for newer apps"): create a configuration with the Instagram account, add the account as an
  Instagram Tester and accept, then "Generate token". That's a system-user token (`EAA…`) on graph.facebook.com that
  doesn't expire; FlashForward finds the account with `/me/assigned_instagram_accounts`. Tokens from older apps
  (Instagram login, `IGAA…`, graph.instagram.com, 60 days) work too and are refreshed weekly.
- Images: Instagram fetches each image from a public URL. FlashForward runs locally, so `social.publish` uploads each
  slide to the image host with a 1-hour expiry, then hands Instagram those URLs.
- Publishing: one container per slide (`is_carousel_item`), one `CAROUSEL` container with the caption (and
  `is_ai_generated` when the pictures are AI-made), wait until it's `FINISHED`, then `media_publish`. A single slide is one
  `IMAGE` container. Every id is saved on the item as it's made, so a retry never posts twice.
- Limits: 50 published posts per account per 24 hours (`content_publishing_limit` reports it); Instagram allows 20 items
  in a carousel, FlashForward sends at most 10. Pictures must be JPEG (slides are converted), 4:5 to 1.91:1, up to 8 MB.
- Tests can point both services at a fake: `FF_IG_API` and `FF_IMGBB_API`.

## Workstream B: SEO & AEO (Harsh)

Harsh's agent designs the pipeline; this is a starting point that needs no account approvals:

1. **B1.** `seo.ask` (weekly): Claude with WebSearch answers the 10–20 questions buyers ask (from Your business and
   Competitors) and records who gets named, in `seo_*` tables, with a report in `data/businesses/<id>/seo/`.
2. **B2.** `seo.health` (weekly, plain code): fetch the site's pages, check what stops search engines and AI from
   reading them (robots, titles, schema, speed basics).
3. **B3.** `seo.fix` : Claude drafts page fixes → approvals of kind `fix` (Ready for you already shows
   `{ page, summary, changes: [{ field, before, after }] }`).
4. Later: Google Search Console (needs an OAuth connector, see below), DataForSEO (a key connector).

Owns: `modules/seo/` (everything: module.ts, lib/, skills/, page*.ts, page.css, README.md, PLAN.md), `src/pages.ts`,
migrations named `*_seo_*` creating `seo_*` tables.

## Shared files: small, append-only edits

These are the only files both workstreams touch. Add your lines; don't change others' lines.

| File | What you add |
|---|---|
| `src/tools/index.ts` | your tool in `TOOLS` |
| `src/connectors.ts` | entries in `CONNECTORS` (key or chrome kind) |
| `frontend/lib/data.ts` | your tool's entry (`built: true`), its `TABS`, its `CONNECTIONS` rows, `SUGGEST` lines |
| `frontend/lib/modules/all.ts` | one `import '../../../modules/<id>/page.ts'` |
| `AGENTS.md` / `README.md` | your tool's lines in the tables |

**Core files** need a heads-up to the other person before changing them (a message, or a small PR of its own):
`src/heartbeat.ts`, `src/brain.ts`, `src/store.ts`, `src/server.ts`, `src/files.ts`, `src/tools/types.ts`, the shell
of the dashboard (`frontend/app/`, `frontend/lib/dashboard/`, `frontend/components/`, the core screens in
`frontend/screens/`, `frontend/styles/app.css`), `frontend/lib/api.ts`, `migrations/` that already exist.
Your module's pages and styles stay in `modules/<id>/` (`page.ts`, `page.css`, `ui/`): they're yours.

**Core changes from SEO & AEO, 2026-12-04 (heads-up for Swayam), app 1.2.0:**
- New `src/browser.ts`: `fullBrowser(bid, more)`, the full browser for a thinking step (Claude in Chrome, or
  FlashForward's Chrome profile for Codex / Antigravity) with what the owner is logged in to and `BROWSER_RULES`.
  The owner's rule: every module's steps try to get the job done themselves first (web, Search Console, Keyword
  Planner, social accounts, Gmail for sign-in codes) and ask the owner only when they can't. Social posts can adopt it
  when you're ready; nothing in `modules/social/` changed.
- `src/chrome-session.ts`: `ChromeInteraction.full` (any site, typing, rows and cells clickable, `click_text`,
  `read_text`). Existing modes are unchanged; password fields are never typed into.
- `src/brain.ts` unchanged.

**Core changes from SEO & AEO, 2026-11-28 / 29 (heads-up for Swayam):**
- `src/heartbeat.ts` + new `src/wake.ts`: sleep-aware runs for every tool. Nothing starts until the laptop has been
  awake 2 minutes after sleeping, a run's time limit counts only awake time, and a run interrupted by sleep is queued
  again instead of failing. The 30 s tick is unchanged.
- `src/tools/types.ts`: an optional `approved?(bid, item)` tool hook; `src/server.ts` calls it after Approve and on
  Try again for tools other than Social posts (whose own `afterApprove` / `retryPost` are unchanged).
- `src/flash.ts`: `WORD {json}` lines may contain an underscore (`PAGE_DONE`).
Why each was decided: `modules/seo/PLAN.md` → Decided (2026-11-28 / 29).

**Follow-ups: a comment becomes a task, and Flash reports back (decided and built 2026-11-30; core + SEO & AEO + Social
posts, heads-up for Swayam).** The owner found that a discard comment ("not sure, research why it's hidden") was only
passed to the next draft a week later. Now any comment with words (discard or Ask for edits, a reply to an update, an
answer to Flash's question; not the pages left out by "Approve 4 pages") starts `core.follow_up` at once (owner-asked,
past the budget). Claude gets the comment with the work as the owner saw it plus its module's context, decides what it
really asks for, looks into it as far as needed (web search; SEO & AEO: the site's code), then acts and writes
`UPDATE {asked, checked, did}`.
- Core (`src/followup.ts`, table `followups`, `core.follow_up` in `src/tools/core.ts`, routes `/followups/<id>/reply|
  answer|undo|seen`, the feedback route in `src/server.ts`): actions `FACT`, `RULE` (a fact in "never", which every module
  reads), `ASK` (one question with the recommendation and choices, shown on the update). A tool adds its own through
  `Tool.followUp` (`context`, `dirs`, `actions`, `act`, `undo`; `src/tools/types.ts`). Undo puts back everything Flash
  did by itself (facts, rules, task and calendar changes); a new draft is discarded in Ready for you like any other.
- Dashboard (`web/src/main.ts`): updates sit in **To approve** (owner's call, 2026-11-30: no separate section), first in
  the list (`#/ready/fu-<id>`): the panel shows what Flash did in one line, your words, why, and its question with choices;
  Got it / Reply / Undo work like Approve / Ask for edits / Discard; See details opens the right drawer with the full
  report. They count in To approve. No new UI for work in progress (owner's call): while Flash works on a comment it is a
  task on the module's Game plan (SEO & AEO: `check_id = 'followup:<id>'`, In progress → Done with what Flash did; the
  Game plan's own runner skips these), in Activity, and in the status pill ("Flash is looking into what you said").
  A task's pages send one comment (`also`).
- SEO & AEO (`modules/seo/lib/followup.ts`): `REDO`, `LATER`, `DROP`, `UNDO_LIVE`, with the Game plan task, its question
  and earlier comments, and the competitor briefs as context. An answer to a Game plan question that is a question back
  ("what do you think?") isn't saved: it starts a follow-up (task 15's wrong saved answer was cleared).
- Social posts (`modules/social/module.ts`, Swayam's, at the owner's request): `REMAKE` (write_post with the owner's
  `direction`), `SKIP_DAY`, `DROP_IDEA`.
- From a chat about an approval (Ask Flash on it), "Ask Flash to make these changes" above the message box sends the
  conversation as Ask for edits (up to 4,000 characters), which starts a follow-up. The chat remembers its approval in its
  first message (`item`, `items`); Flash's chat prompt points the owner to that button.
- When Flash's answer is a new draft (`REDO` / `REMAKE`), the draft is the report: no update in To approve (the follow-up
  is stored as read); what Flash found goes on the new draft through "Tell the owner: …" in its instructions, shown as
  Check first. A redraft starts at once unless a draft is being written that minute (a queued run doesn't block it).
- Nothing a follow-up does publishes: a site or post change is always a new draft for approval.

**Ready for you: simpler approvals (decided and built 2026-11-30; touches core and Social posts, heads-up for Swayam).**
Pillar had 27 approvals waiting, 24 of them page fixes from only 8 SEO tasks. Prototype:
`mockups/approvals-simple.html` (served at http://127.0.0.1:4471/approvals-simple.html), built on Pillar's real approvals.
- Keep today's layout: the list on the left, the chosen approval on the right.
- **One approval per task**, not per page: the pages of one task share a group, and the list shows the group once. Publishing
  stays one change per page (its own commit, its own 30-day check, its own undo).
- **The right panel says only:** a short heading (what gets better, not the page path), **What changes** in 1–2 plain
  points, **Why** in a sentence or two, and **Check first** only when the owner must confirm something. Buttons: Approve
  (all N pages) / Ask for edits / Discard, and **See exact changes →**.
- **A right drawer holds the detail:** for a website fix, each page with a tick box to leave it out, and each change as it
  reads (only the changed words marked; code behind "Show the code"). For a post, every slide, the caption, and how Flash
  made it.
- **Posts in the panel:** the heading, **When:** date and time, **Where:** platform and format, **Why this post**, Check
  first if any, and the first slide as a small thumbnail that opens the drawer. No "what the post is about" text.
- **Every post has a planned day and time, set by Flash** (Social posts). A post made outside the plan takes the next plan
  day with its purpose; an idea already waiting on that day moves to the next day with the same purpose (e.g. the
  checklist carousel takes Wed 2 Dec, the plan's next "Teach" day, and that day's idea moves to Tue 8 Dec).
- The heading, What changes / Why (fixes) and Why this post (posts) are written by Claude with each draft, as new fields
  on the approval.

What was built (the owner asked for it on 2026-11-30, including the Social posts part):
- `web/src/main.ts` (core shell): `group` on an approval (`gkey`, `groupOf`, `groupHeads`; counts and j/k go by group),
  the short panel for kinds `fix` and `post` (`sumOf` reads the item's `sum: {headline, what[], why, check}`, else falls
  back to its title and first reason), `readyDrawer()`, `approveGroup()` (a page left out is discarded with "Left out
  when approving the rest", next = skip), and Ask for edits / Discard sending the same words for every page of the task.
  A module can give the drawer its own per-page view with `previews.<kind>Page` (SEO & AEO: `fixPage`). Other kinds
  (questions, plans, emails) show as before. Styles in `web/src/app.css` (`.r-*`, `.rd*`, `.fx-*`).
- `modules/seo/lib/work.ts`: each page fix gets `group: seo-task-<id>`; Claude ends a draft with
  `SUMMARY {headline, what, why, check}`, saved as `sum` on that run's pages. `modules/seo/page.ts`: `fixPage` shows each
  change as it reads (only changed words marked, the code behind "Show the code").
- `modules/social/module.ts` (Swayam's module, changed at the owner's request): the make prompt asks for `headline`,
  `why_post` and `check`, saved as `sum`. Every post gets a day: `findPlace` / `moveIdea` in `resolveMake` (a post with no
  day takes the next free day with its purpose; the idea waiting there moves to the next such day, or back to Ideas), and
  `placeWaiting()` in `plan()` gives a day to any waiting post that has none.
- Approvals that were already waiting: their page fixes were grouped by task once (data only); their panels use the
  fallback words until Flash drafts them again.

**The one known overlap:** Search Console needs an OAuth connector kind, which doesn't exist yet. Whoever needs it
first builds it in `src/connectors.ts` (a new `kind: 'oauth'`) in its own PR. Social posts doesn't need it: the Instagram
token is pasted like a key.

## Approvals from Claude Code in Flash's chat (2026-12-01, Harsh: heads-up Swayam, core files)
- A Flash task can have a *working chat* (`Tool.workChats[flow]`): Claude Code works in a folder with the owner. Looking is
  allowed up front; anything else stops at Claude Code's own permission prompt, which `--permission-prompt-tool
  mcp__flash__approve` sends to our MCP helper (`src/permit-mcp.ts`, official SDK) → `POST /api/permit` (local, per-process
  token) → `src/permits.ts` → an Allow / Deny card in the chat (the reply streams live). "yes" / "no" typed in the chat
  answers the waiting card. No answer in 10 minutes, or the chat closed, = Deny. Stored in `permits` (brain-neutral: Codex
  joins through its app-server approvals when the Codex adapter exists).
- How much Claude Code may do without asking is the owner's pick per chat, next to the message box (stored on the chat's
  first message, `mode`): **Ask me first** (`--permission-mode manual`: every change is a card), **Auto** (default;
  Claude Code's own `auto` mode: safe steps run, risky ones come as a card), **Allow everything** (`bypassPermissions`:
  nothing asks; the prompt tells Flash it is the safeguard). Flash's prompt says which mode it's in.
- First user: **Publishing is blocked** (SEO & AEO). Any stop before or during publishing (uncommitted files Flash must edit,
  a pull or push that fails) is one "Do with Flash" task in Ready for you (`t-seo-pubblock-<id>`, flow `seo_unblock`),
  not one task per page; the Game plan shows "Blocked: needs you". In its chat Flash reads the repo, suggests a fix,
  asks before every change, and writes `TRY_PUBLISH` when it's ready. Closes by itself once a publish goes through.
- Checked on a scratch folder: a denied command didn't run, an allowed one did, and Claude was told the reason.
- The chat knows FlashForward's own publishing status (latest publish / live-check runs, each recent change: live and
  checked, pending, not published and why), so "did it work?" is answered there. A run Flash starts from the chat
  (`TRY_PUBLISH`) is watched by the dashboard and Flash posts the result in the same chat when it ends. The chat keeps
  working after the task closes, so the owner can ask how it went.

## Did the host deploy it? (2026-12-01, Harsh)
- `modules/seo/lib/deploy.ts`: after a push, the live check first reads the host's verdict for the pushed commit on GitHub
  (`gh api …/commits/<sha>/status` and check runs; Vercel, Netlify, Cloudflare Pages, Render, GitHub Pages report there;
  with several projects on one host, the one named like the site). Read-only.
- Known reasons → plain explanation + fixes, Flash's recommendation first: author not allowed (Vercel "Deployment was
  blocked": deploy hook / add member / redeploy), skipped on purpose (Ignored Build Step), build failed (Flash reproduces
  the build in the chat and drafts the fix for approval), missing environment variable, account limits or billing.
  Anything else: the host's own words and "Flash looks into it with you", never a guessed fix.
- Blocked or failed → one "Do with Flash" task at once, not after 45 minutes (`t-seo-deploy-<id>`, flow `seo_deploy`,
  a working chat with CHECK_AGAIN); the Game plan shows "Not live: deploy blocked". Rechecked every 30 minutes; a page
  that already shows its new words wins over a stale verdict (someone redeployed by hand). Closes by itself once live.
- Connectors → **Deploy hook** (Vercel / Netlify / Cloudflare): when the reason is one a hook fixes, Flash starts the
  deploy itself, once per pushed commit. The test only checks the link's shape; it never starts a deploy.
- No verdict on GitHub (host doesn't report, or `gh` missing): the live-page words decide as before; after 45 minutes,
  the same task saying Flash can't see why and what to look at on the host. Still building: no try is used up.
- Pillar today: every commit with Harsh's identity is blocked by Vercel (Swayam's account); only Swayam's own commits
  deploy. Recommendation: Swayam creates a Deploy Hook once.

## Working rules

- A branch per workstream (`social/…`, `seo/…`), rebased on `main` often; small PRs.
- Each person runs their own local database (`data/` is never committed), so test runs never collide.
- Migrations: a new file each time, never edit one that has run; only your own tables.
- No new dependency without asking (see AGENTS.md).
- `npm run check` passes before every commit.
