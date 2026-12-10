# FlashForward changelog

The app's own changes: the loop, approvals, connectors, the database and the dashboard shell. Each module keeps its
own changelog in its folder (`modules/<id>/CHANGELOG.md`). How versions work: [AGENTS.md → Versions](AGENTS.md#versions)
and [RELEASING.md](RELEASING.md).

## 1.3.1 (2026-12-10)

- **Ready for you module labels and off-module hiding**: Flash tasks in Ready for you now show which module they belong
  to (`Social posts`, `SEO & AEO`, `Your business`, `FlashForward`), and turning a module off hides its pending tasks,
  approvals and updates from Ready for you (and Connectors / counts) without deleting them, restoring them as soon as
  the module is turned back on.

## 1.3.0 (2026-12-06)

- **`agentLimit(error)`** (`src/agents.ts`, added to the module contract): tells an agent running out of its plan's
  usage (Codex "You've hit your usage limit… try again at 10:08 PM", Claude Code "resets 10pm", Antigravity "quota
  exceeded") from a real failure, and when it resets (an hour when the message gives no time). SEO's directory
  submissions use it to wait instead of counting failed tries.
- **Stop asks first, on every job.** Every Stop button on a run card (Activity, the tools' pages, Flash chats) opens a
  small menu: **Just stop**, or stop and run it again **in an hour**, **tonight at 20:00**, **tomorrow at 09:00**, or
  at a time you pick (`frontend/components/StopMenu.tsx`, actions `stopRun` / `stopNow` / `stopAt`). Running it again
  is the loop's existing "Stop and run again at…" (`POST /runs/<id>/stop` with `runAt`), as on Settings → The loop:
  the same step with the same input, run then like work you started. The chats you're in while they run (reading your
  website in the profile interview, finding competitors, reading a file) keep a plain Stop.
- An update from Flash that's a note (a module telling you something, `followups.source = 'note'`) doesn't show an
  empty "You said" line.
- **Background jobs don't pull you into Chrome.** Debug Chrome and FlashForward's own Chrome open a job's tab in a
  window of its own, behind whatever you're using (`src/chrome.ts` `openTab`: `Target.createTarget` with `newWindow`
  and `background`), and on macOS start with `open -g`, so the window you're working in stays in front. A shown window,
  not a hidden tab, because a hidden tab doesn't take clicks (Chrome delivers them with a drawn frame). They start with
  timer throttling and renderer backgrounding off, so a covered window runs at full speed. Nothing a job does changes
  your screen (the owner's rule of 2026-12-07): when it needs you, it makes a task. Chrome comes forward only for a
  button you press that moment: Search Console sign-in, Settings → Agent and Chrome → Open, Setup's Show.
  `test/chrome-stays-behind.test.ts` fails if anything else tries. Pop-ups and tabs a job's page opens (a "Sign in with
  Google" window, a link opening a new tab) stay behind too, and close with the job's tab (`closeOpenedBy`) instead of
  piling up in the window.

## 1.2.0 (2026-12-05)

- **Ready for you, from any chat:** a chat opened from a task or an approval has **Later**, **Ask for changes**,
  **Research** and **Discard** above the message box (`frontend/screens/flash/Flash.tsx` `ReadyBar`,
  `lib/dashboard/ready-chat.ts`). The same in your own words ("push this a month", "drop it", "find out if…"): Flash
  ends its reply with one `DO:` line (`src/flash.ts` `readyLines`, also in working chats) and a card asks you to
  confirm it before anything happens.
  - **Later** takes a task or an approval out of Ready for you until a day (tomorrow, a week, a month, or a day you
    pick) and it comes back by itself; Ready for you lists them under **Later** with **Bring back now**. A Social post
    moves to the new day on the calendar instead; a directory batch comes back as that day's batch.
  - **Discard** on a task keeps it in History → Discarded with **Bring back** (a Game plan task behind it is dropped);
    on an approval it works as before.
  - **Ask for changes** on an approval makes a new version as before; on a task, and **Research** on either, Flash
    works it as a follow-up (`src/followup.ts`, new sources `change` and `research`) and writes back in the same chat.
- Migration `ready_later`: `later` on tasks and items, `discarded_at` on tasks (columns, so a module re-saving a task
  can't wipe them). New routes: `tasks|items/<id>/later`, `tasks/<id>/discard`, `followups/new`. Tests:
  `test/ready-later.test.ts`.

## 1.1.0 (2026-12-05)

Harsh's branch merged onto the 1.0.0 baseline: its 1.2.0–1.2.2 are kept below as they were written.

### Was 1.2.2 on Harsh's branch (2026-12-05)

- Scoped Chrome tasks can read long tables and use exact-text clicks while keeping their click allowlist. Tasks can also restrict typing and Enter to a named search field.
- **Embedded pages work on Codex and Antigravity** (`src/chrome-session.ts`). A snapshot read only the page itself, so
  a Jotform / Tally / Typeform form or an upload widget in an iframe showed no fields (ToolPilot's submit page: "complete
  the form below", and nothing). In a full task the snapshot now also lists the controls of embedded pages (up to 8,
  with their `frame`), including pages from another site that Chrome runs as their own target, and click, type,
  select and upload work in them (a click is placed by the frame's position on the page). The snapshot says not to
  leave a page for an embedded one after typing, which would lose what was typed.
- **Rich-text editors can be typed into** (`src/chrome-session.ts`): a contenteditable editor (TipTap, ProseMirror,
  Quill) is "generic" in Chrome's accessibility tree, so it wasn't listed and TinyLaunch's required Description couldn't
  be filled; its focusable root is now listed as a textbox ("Rich text editor"). A checkbox or radio hidden under its
  own label (Jotform's) is clicked through the label instead of failing as "covered".
- **Uploads without the computer's file picker**: a snapshot lists every file field as role `file` with the words near
  it, hidden ones too (TinyLaunch's "Add logo" hides its own), and `upload_file` takes the upload button a widget shows
  ("Select Image") as well. A click that opens the file picker anyway is caught (`Page.setInterceptFileChooserDialog`):
  nothing opens on the owner's screen, and the next snapshot names the field to upload to.
- **Sight for Codex and Antigravity** (`src/chrome-session.ts`, `src/chrome-mcp.ts`): `screenshot` returns a picture of the
  screen (checked: Codex reads it) with where it is on the page ("showing 900–1800 of 5200 px, more below"; `scroll_to`
  top / bottom / a y first); `click_at` clicks a point of it (scrolling back to where it was taken if the page moved);
  `type_here` types into what has the focus, never a password field; `scroll` takes a point to scroll a box of its
  own. Anything a person sees can now be worked, also when the snapshot doesn't list it.
- **Errors that say what to do next**: covered by what ("covered by <div> \"We use cookies. Accept all\""), hidden, an
  old element ID, a toolbar button instead of a field (with the page's text fields listed); the same failure twice adds
  "don't repeat it: take a screenshot, try another way".
- **Clicks land where the element is**: a click is measured after the page has painted its scroll (two animation
  frames); sent sooner it could land where the element used to be (a flaky "nothing happened").
- **`npm run browser-check`** (`scripts/browser-check.ts`): a local form with the hard parts of real directory forms
  (cookie banner, form embedded from another site, rich-text editor, hidden logo field and its file picker, checkbox
  under its label, styled dropdown, a Submit that waits for a choice), run against FlashForward's Chrome: 14 checks of
  the tools, or `-- --agent codex` for the agent to fill it by itself (Codex: 15 steps, 43 s).
- **The full browser's prompt names each agent's own tools** (`src/browser.ts`): Codex and Antigravity were told to open
  tabs with Claude in Chrome's `tabs_create_mcp`, which they don't have; they now get flash_chrome's tools.
- **Codex runs show their browser steps** (`src/other-agents.ts`): MCP tool calls become the same tool events Claude Code
  gives. `FF_AGENT_LOG=<folder>` (team only) keeps every event the CLI printed, one file per call, to see where a run stopped.

### Was 1.2.1 on Harsh's branch (2026-12-05)

- **The agent CLI's login is checked, not only that it's installed** (`src/tools/core.ts`). The daily check sends the
  agent a tiny prompt it must answer exactly. If it can't (an expired login, a CLI that's gone), every business gets a
  Flash task "Sign in to Claude Code / Codex / Antigravity again" with Try again, at once; it closes itself on the next
  check that works. When a step fails with an error that looks like a lost login, the check runs again within the hour
  instead of waiting for tomorrow. The check can be started from the task (`manual`).
- **Working chats on Codex** (`src/brain.ts`, `src/other-agents.ts`, `src/flash.ts`, the Flash chat). Allow / Deny cards
  need Claude Code, so on Codex "Ask me first" and "Auto" are greyed out and a working chat runs in "Allow everything"
  (the default there), inside Codex's own sandbox: it may write only in the chat's folders, with no network, so nothing
  is pushed or published. Before, every working chat failed on Codex. Antigravity still can't work in a folder.

### Was 1.2.0 on Harsh's branch (2026-12-04)

- **The full browser for a thinking step** (`src/browser.ts`, new): `fullBrowser(bid, more)` gives a step the Chrome
  Flash itself uses (Claude in Chrome for Claude Code; FlashForward's own Chrome profile for Codex and Antigravity),
  lists what the owner is logged in to there (connectors read in Chrome, plus the module's own lines), and puts
  `BROWSER_RULES` in the prompt: read, click, type, open Gmail and read sign-in codes, submit free sign-up forms on its
  own; never publish, post, send email, pay, change Ads or Search Console, delete, or type a password. The owner's rule
  (2026-12-04): every step tries to get the job done itself and asks the owner only when it can't.
- **Chrome `full` mode** for Codex and Antigravity (`ChromeInteraction.full`, `src/chrome-session.ts`): any site, typing,
  table rows and cells in the snapshot, `click_text` (click visible text that has no element ID, like Search Console's
  report rows) and `read_text` (long pages in 20,000-character parts). Password fields are still never typed into.
- **Fix: "Couldn't save: The server answered 404" in a Flash task's chat.** The dashboard's 15-second refresh added
  new tasks but never dropped ones the server no longer had, so a tab left open across a database change kept old
  tasks, and saving an answer to one failed. `mergeTasks()` now drops them.
- **Fix: the Chrome check for Codex and Antigravity failed** ("Flash couldn't type and click on the Chrome test page"):
  with `clickLabels`, the page snapshot hid every other element, text fields included, so a task allowed to type had
  nothing to type into. Text fields stay listed when the task may type; clicks are still limited to `clickLabels`.
- **Fix: Search Console's download check could fail** ("couldn't read the test download") after another DevTools
  client connected to FlashForward's Chrome and closed: Chrome then restores its default downloads for everyone.
  `src/chrome.ts` now sets FlashForward's download folder again on every launch, not only when it reconnects.
- Tests: `test/helpers.ts` refuses to start or reset unless connected to a throwaway test database (a test file that
  imported app code before `startDb()` ran on the real `data/postgres` and emptied it).

## 1.0.1 (2026-12-05)

- **Transparent slide screenshots (`src/media.ts`):** `renderSlides()` accepts an optional `transparent` flag so overlay Reel styles can composite alpha-channel text cards cleanly over full-screen video clips.

## 1.0.0 (2026-12-04)

The first open-source release. From here, every `1.x` keeps the module contract: it only adds to it.

- **One shared loop for every business, in two lanes (frozen):** quick jobs (posting, reading results) never wait
  behind long ones (agent runs, research, Reels). Configurable concurrency (`Settings → Engine`), at most one job per
  business per lane, fair turns by business, booked jobs prioritized cleanly without failed retries jumping ahead.
  Rules: [AGENTS.md → The loop](AGENTS.md#the-loop), guarded by `npm run guard` and `npm test`.
- **Loop reliability & lifecycle:** awake lease renewal every 5 minutes (so long steps up to 75 min aren't swept by
  crash recovery), active-run protection in `recover()`, sleep/dark-wake detection (`src/wake.ts`), `stopRun()` and
  "Stop and run again at…", accurate `skipped` status when stopped steps save partial work, drained progress flushes,
  non-dropped `nudge()` wakeups, `SIGKILL` escalation on aborted agent subprocesses, DST-exact `startOfDay()`, and
  `firstRun()` (`src/first-run.ts`) morning retries + Flash tasks.
- **Per-business loop settings:** quiet hours (on/off, from, to) on the business's own time zone, daily agent-run
  levels (Light, Normal, Busy, Custom), and pause (`Settings → The loop now`, `npm run ff -- loop`).
- **Choose the agent CLI & dedicated Chrome:** Claude Code (`--safe-mode`), Codex, or Antigravity (`src/agents.ts`,
  `src/other-agents.ts`), plus FlashForward's own Chrome profile (`src/chrome.ts`) on first start (`#/agent`) and in
  Settings → Agent and Chrome. Usage tracks every agent and service.
- **The business profile interview:** website read + structured one-question-at-a-time interview + review, with the
  **Must include** and **Never say** sections (`src/profile.ts`).
- **No module special-cased in core (`src/approvals.ts`):** `approved` (with `{ now, retry }`), `decided`, `feedback`,
  `followUp`, `workChats`, `expect`, and `store.deliver()` (`approved` ↔ `scheduled` → `posted` / `failed`).
- **Next.js React dashboard (`frontend/`):** built statically into `frontend/out` and served by the Node server on
  :4390 (`npm run dev` adds Next live reload on :4391). Modules can provide React pages (`register(id, { ui })`) or HTML
  views.
- **Versioning, migrations, and diagnostics:** `app_version` and `module_version` recorded on runs and approvals;
  `npm run versions` checks versions and changelogs; incompatible modules are skipped instead of crashing; migrations
  apply under a lock (`checkOrder: false`); `FF_DEBUG=1` keeps team-only debug previews off in open-source builds;
  `GET /api/b/<id>/runs/<run>` reports `wait` reasons.
