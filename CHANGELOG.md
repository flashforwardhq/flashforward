# FlashForward changelog

The app's own changes: the loop, approvals, connectors, the database and the dashboard shell. Each module keeps its
own changelog in its folder (`modules/<id>/CHANGELOG.md`). How versions work: [AGENTS.md → Versions](AGENTS.md#versions)
and [RELEASING.md](RELEASING.md).

## 1.19.0 (2026-12-21)

- **The online link** (`src/online.ts`, the owner's call 2026-12-21): FlashForward can talk to flashforward.site for a
  business that connected **FlashForward Creators** (connector `flashforward_site`, the creator key from joining on flashforward.site/creators).
  Only outgoing calls, every 10 s, and only for those businesses; nothing happens for anyone else (`FF_ONLINE=0` turns
  it off, `FF_SITE_URL` points it at a preview). Modules use `siteCall()`, `siteUpload()` and `onlinePoll()` (the one
  timer for everything online, since a module can't run its own). What goes online: `modules/creators/README.md`.
- **Creators** in the sidebar (module 1.0.0): sell what your own tool or workflow makes, from a link you post.

## 1.18.2 (2026-12-19)

- **Better product photo scraping (`src/media.ts`)**: `collectPhotos()` reads PNG/JPEG/WebP dimensions from headers (`imageSize`) to drop tiny thumbnails and extreme banners, deduplicates `www.`/query URL variants, falls back to readable image filenames when `alt` is empty instead of repeating the page `<title>`, and ranks product and scene images ahead of generic `og:image`.

## 1.18.1 (2026-12-19)

- **Change when a post goes up before approving it** (`frontend/screens/ready/Ready.tsx` `PostWhen`, `frontend/lib/dashboard/actions.ts` `postWhen`): a post's **When** in Ready for you is a date and a time picker until it's approved; changing them moves its day on the calendar through Social's `slot` route (the one the calendar uses), so the two always agree. Once approved, the time is locked until you take it back.

## 1.18.0 (2026-12-19)

- **Usage the FlashForward team sees** (`src/telemetry.ts`, the owner's call 2026-12-19): on by default, said on the
  first screen with "Turn off" next to it, a switch in Settings → Help improve FlashForward, `npm run ff -- telemetry
  [on|off]` and `FLASHFORWARD_TELEMETRY=0`. Off while the tests run and on CI. Plain `fetch` to PostHog, no new
  dependency; never throws or blocks. Events: started, daily active, agent chosen, Chrome set up, business added,
  profile done, work made, approved, discarded and posted, problems (place and code only). Each business's name,
  website, line, time zone, tools and counts on a PostHog group. Every field: `TELEMETRY.md`.

## 1.17.2 (2026-12-19)

- **Posting with Claude can upload the post's pictures again** (`src/brain.ts` `thinkWithClaude`): Claude in Chrome's `file_upload` only takes a file the session may read, so every Post with Claude stopped at “Image upload blocked: this session is not allowed to read slide-1….png”. A run that asks for an upload tool now gets its `chromeInteraction.uploadDirs` as `--add-dir` and the Read tool in `--tools` (not in `--allowedTools`, so Read is refused outside those folders). Fixes SEO's backlink uploads with Claude too.
- **`screenshotPage()`** (`src/media.ts`): a screenshot of a web page as a phone sees it, for modules that show the business's own site in a post (Social's Tweet with a picture). Added to the helpers modules may import.
- **Working chats on Antigravity** (`src/brain.ts`, `src/other-agents.ts`, `src/flash.ts`, `src/server.ts`, `frontend/lib/dashboard/flash.ts`, `frontend/screens/flash/Flash.tsx`): site-folder working chats now run on Antigravity in **Allow everything** mode inside `agy --sandbox` (`proceed-in-sandbox`, no network, `BypassSandbox` denied) with `--output-format stream-json` live tool rows, and unset chat modes on the client/server now fall back to `'all'` for Codex and Antigravity.
- **Slide drawing: more fonts and full paints** (`src/media.ts`): the slides Chrome draws offline now also have `Inter` italic, `Instrument Serif` italic and `JetBrains Mono` (600), and Chrome finishes every part of the page before the screenshot (`--run-all-compositor-stages-before-draw`), so slides no longer come out half drawn.

## 1.17.1 (2026-12-17)

- A website task with several pages shows every page's warning on its card in Ready for you, with the page it's about.
  Only the open page's was shown, so Approve all could send one out without a word.
- A task that only adds pages says "See the details" instead of "See exact changes".

## 1.17.0 (2026-12-16)

The first posts happen in front of the owner (the owner's ask of 2026-12-16: an aha moment right after setting up).

- **Post with Claude / Antigravity destination picker** (`frontend/screens/ready/Ready.tsx`, `frontend/lib/dashboard/actions.ts`, `src/server.ts`):
  replaces the quick Instagram/X share buttons in Ready for you with **Post with <Agent>** (`Claude`, `Antigravity`,
  or `Codex` from `/state`) so the owner chooses Instagram and/or X before approving, sees the selected sites on the
  post, and approves to schedule publishing through the browser agent at the post's time.
- **Instagram and X buttons on posts** (`frontend/screens/ready/Ready.tsx`, `frontend/lib/dashboard/actions.ts`): Ready
  for you (review bar and drawer) adds **Instagram** and **X** buttons that copy the caption (including unsaved edits
  in `#edit-text`) and open Instagram or X's post composer (`x.com/intent/post`).
- **Antigravity (`agy`) structured output fix** (`src/other-agents.ts`): when `outputSchema` is set, `agyResponseText`
  prefers `structured_output` over `response` so retried validation attempts concatenated in `response` don't break
  parsing.
- **Longer dev proxy timeout** (`frontend/next.config.ts`): raises Next.js dev rewrite `proxyTimeout` to 5 minutes
  (`300_000` ms) so long agent turns proxied to `:4390` don't hit `ECONNRESET`.

- **`POST /api/b/<id>/onboarded`** (`src/server.ts`): when the owner finishes setting up with Flash (competitors kept or
  skipped), each tool that has an `onboarded` route starts its first work and returns the runs to show (Social posts:
  the first 3 posts). A tool route, so it's added to the module contract by convention, not to `types.ts`.
- **The chat shows them being made** (`frontend/lib/dashboard/first-work.ts`, chat card `{ type: 'making', runs }`):
  one tile per post with a loader and what Flash is doing now, turning into the post when it's ready
  (`components/MakingCard.tsx`); a toast when one is ready and you're elsewhere.
- **Ready for you: To approve comes first**, above Do these with Flash, and starts with **Being made now**: the
  approvals modules are making right now, as the same tiles. Modules list them with the new optional
  `Module.making(c)` (`frontend/lib/modules/index.ts`, added to the module contract); `shell.making()` and
  `shell.follow(run)` read them.
- **Every business is added the same way:** Add a business in the switcher opens the welcome screen the first business
  used (agent check, then name, modules and how much work), with **Back to <business>** to return, instead of a small
  form inside the dropdown. Then the same onboarding chat, ending with the first posts.
- **After the profile, Find your competitors is next.** The profile's Next up card offered Connect an image maker
  instead, because the competitor search was still running, which made its task "with Flash" and left it out of the
  open tasks. `nextTask` (`frontend/lib/dashboard/tasks.ts`) now puts an open competitors task first, running search or
  not; finishing it starts the first posts, and the connect tasks come after.
- **Claude Code's effort level, medium by default** (the owner's choice, 2026-12-16): every run now passes
  `--effort` (`src/brain.ts`), so it no longer depends on the owner's own Claude Code settings or environment
  (their `effortLevel` in `~/.claude/settings.json`, or `CLAUDE_EFFORT` in the shell that started FlashForward).
  Settings → Agent and Chrome has an Effort picker under the model (Claude Code only; Codex and Antigravity don't
  take one), saved with the agent (`setAgentEffort`, `POST /api/agent` `{ action: 'effort' }`). `FF_EFFORT` changes
  the default.

## 1.16.3 (2026-12-16)

- **Sending a message in a Flash chat works again.** Since 1.16.2 the composer has a hidden file input (the clip)
  before the message box, and sending read the first `textarea` or `input` in the form, so it took the file input's
  empty value and dropped the message without a word, in every chat, the business profile interview included. It now
  reads the message box itself (`submitForm` in `frontend/lib/dashboard/actions.ts`).

## 1.16.2 (2026-12-15)

- **Flash acts through tools, then replies (the chat engine).** A chat turn used to answer once with the changes it
  wanted, and code then filtered or rewrote them without telling it, so Flash could say "I've moved it" when nothing
  moved (the profile interview forced every change into the question's own list). Now FlashForward gives the agent its
  own tools as an MCP server (`src/app-tools.ts`, `src/app-tools-mcp.ts`; Claude Code, Codex and Antigravity alike):
  today `add_fact`, `change_fact` (correct or move between sections) and `remove_fact` on Your business. Each does it or
  refuses out loud; the agent reads the outcome before it writes its reply, and the chat shows the tools' receipts
  ("Moved from Never say to Must include · …"), never the agent's own account. The profile interview and every Flash
  chat (page and dock) use them; the interview's rule questions follow what the owner means instead of caging changes,
  and both see the whole conversation (40 turns) and the profile with each fact's id.
- **The profile beside the interview is editable**: click a fact to correct it, × to remove it.
- **The chat's everyday tools, from Workbench's chat**: **Stop** (or Esc) while Flash works, keeping what it already
  saved; type while it works and your messages wait their turn (Remove takes one back); **attach files** in any chat
  (the clip, drop or paste: kept with the chat in `data/businesses/<id>/chat-files/`, Flash reads them with Read; in the
  profile interview they're read for facts as before); each reply keeps **"Ran N steps"**, which opens to what each step
  did; **copy** a reply or the whole chat; **↑ / ↓** bring back your earlier messages, and each chat keeps its own draft
  across reloads; **marks beside the scrollbar** for your messages: hover to read one, click to jump there.
- **Questions with answers to pick from**: a chat's agent can ask with the `ask_owner` tool, shown as a card with a
  button per answer and a box for your own; the profile interview's questions can carry options too, shown as buttons.
- **The business profile chat no longer dead-ends on "Your agent didn’t ask a next question".** When the agent saves an
  answer but asks nothing next, its facts are kept, it's asked once more for only the next step, and if it still gives
  none, plain code picks it: review once what the business offers and who buys are known, otherwise a plain question
  for the first empty section (`nextStep` in `src/profile.ts`). Before, Retry sent the same turn and failed the same way.
- **When the agent hits its usage limit, you're told** (Claude Code's 5-hour or weekly limit, Codex's, Antigravity's
  quota). The top bar's pill turns amber: "Usage limit · Claude Code resets at 15:30, then Flash carries on", with a
  notice once. Before, jobs just failed and the work looked stuck (`agentLimitNow` in `src/store.ts`, in `/state`).
- **Adding a business asks what Flash should work on and how much.** The form (the first start, and Add a business)
  now has each module as a ticked box (Social posts, SEO & AEO: all on, untick what you don't want) and How much work
  a day (Light, Normal, Busy or Custom with its own number), saved on the business from the start
  (`POST /api/businesses` takes `settings: { tools, level, dailyLimit }`, checked like Settings' own). Before, every
  business started with every module on Normal, and the owner found the cap only once work stopped.
- **When today's agent runs are used up, you're told, with a way to raise it.** Settings → How much work caps the
  agent runs a business does a day (Light 4, Normal 10, Busy 25, Custom); once used, background work waited for
  tomorrow without a word, so a new module's first research just sat there. Now the pill says "Daily limit used · 10 of
  10 runs · 3 jobs wait for tomorrow", a notice says so once a day, and Activity offers **Raise to 25 a day and run them
  now** and **Choose the limit** (`dailyCap` in `/state`, src/server.ts). Settings → How much work says it too.
- **Activity is a page of its own** (`#/activity`; the top bar's pill opens it): every run, newest first, 50 at a time
  with Show older; **Problems only**; each failed run's full error; the usage limit, when it resets and how many jobs it
  stopped; and the other problems you met (Chrome checks, a task's check), from the `problems` table. API:
  `GET /api/b/<id>/activity?page=1[&before=<id>][&only=problems]`. Settings → Activity links to it.
- **Flash's paperclip sits level with the Send button** in the message box.
- **When a task closes, the next one is a card in the same chat**: its title, why it matters, **Start** and **Go to
  Ready for you**. With no task left: the approvals waiting in Ready for you, or, when nothing waits, "<module> is set
  up. Flash has started the work." with a button to the module (SEO & AEO opens its Game plan). A task that unblocks other work is offered first (`nextTask`, `finishedMsgs` in
  `frontend/lib/dashboard/tasks.ts`). It replaces the line "N more to do together. Next: …", also for module tasks
  that finish while their chat is closed, and for a task closed by a proposal.
- **Flash's message box grows as you write** (up to about 8 lines, then it scrolls), in the Flash page and the dock:
  Enter sends, Shift+Enter starts a new line. Before, a long message scrolled sideways in a one-line box.
- **While Flash works on a reply, the chat shows it**, like Workbench's chat: Thinking or Working, the seconds so far,
  and each step in plain words ("Searching the web: …", "Opening example.com in the browser"), with the agent's thinking
  when its CLI sends it. In every Flash chat and, new, in the business profile interview, which showed nothing while it
  waited (`live()` in `src/flash.ts`, thinking events from `src/brain.ts`; `/profile` streams when asked with
  `Accept: application/x-ndjson`).

## 1.16.1 (2026-12-12)

**Chrome and Edge each keep their own FlashForward profiles.** FlashForward's own browser (Codex, Antigravity) and SEO's
debug browser used `data/agent-chrome` and `data/debug-chrome` whichever browser was chosen. Switching would have lost
the sign-ins there (Chrome and Edge lock them with different Keychain keys), and a profile opened by the newer one (Edge
159 here) may not open again in the older (Chrome 158). Now Chrome keeps its folders (nothing moves for existing
setups) and Edge gets `data/agent-edge` and `data/debug-edge` (`chromeProfile(...).dir()`). After a switch,
FlashForward's own window of the other browser, still on the port, is closed (only ours: our own folder for that
browser; anything else is still "a stranger") and the chosen one opens. Checked on this Mac: Chrome on the port, switch
to Edge, Edge opened on `agent-edge` and the Chrome window was gone. Test: test/browser-app.test.ts.
- **Codex and Antigravity on Edge.** Their browser tools run in a server the CLI starts with only the env FlashForward
  gives it, so it never knew the owner chose Edge: it took Chrome's folder and refused FlashForward's own Edge on the
  port as "another FlashForward Chrome" (found with `npm run browser-check -- --agent codex` on Edge). `FF_BROWSER`
  now goes along (src/other-agents.ts). After the fix Codex filled and submitted the whole test form in Edge (15 steps).

## 1.16.0 (2026-12-12)

**Chrome or Edge** (owner's call, 2026-12-12). The owner picks one browser in setup (the first screen and Settings →
Agent and Chrome) and everything runs in it: Claude in Chrome (Claude Code), FlashForward's own browser (Codex,
Antigravity), SEO's debug browser, and the hidden one that draws slides. Both are Chromium: the same debugging protocol
and the same extension, and Claude Code links to both. Checked on this Mac with Edge 159: FlashForward's own launch
code started Edge, and all 14 browser tool checks (`npm run browser-check`) passed.
- `src/browser-app.ts` (new, part of the module contract): `browserApp()` (the app, its program, profiles folder,
  process, `edge://` pages, download page), `setBrowserApp`, `forBrowser(text)` (help written for Chrome in Edge's
  words; "Claude in Chrome", "Chrome Web Store" and "Add to Chrome" keep their names). Saved in `settings.browser_app`,
  read once when the database connects. No choice yet: Chrome when it's here, else Edge, so existing setups don't move.
- Everything that said Chrome by name follows it: `chromePath`, Chrome's profiles and Claude in Chrome's link file
  (`chrome-doctor.ts`), whether it's open, the buttons that open it (`open -a`), the doctor, the Chrome tasks in Ready
  for you, slides (`noRenderMessage`), the "normal window" and "Google refused to sign in" help.
- The chain: on Edge, installing the extension starts with "Allow extensions from other stores", and its button opens
  the Chrome Web Store page itself. A new link, "Claude in Chrome is only in <browser>": switched on in the other
  browser too, Claude Code might open Flash's pages there, away from the owner's logins, so it's switched off there
  (the button opens that browser's extensions page).
  Seen on this Mac with the extension on in both: a Flash run (`claude -p --chrome`) opens nothing and says "Multiple
  Chrome browsers are connected… none has been selected". The doctor now says that in plain words (`two_browsers`), and a
  job that hits it raises "Edge/Chrome stopped working for Flash".
- Switching browser after Chrome was checked asks for the check again (another browser, another extension).
- The dashboard opens in either: the Edge gate on the first screen is gone; the browser step starts with the choice.
- Module screens and task chats are written for Chrome and say Edge on Edge (SEO's Search Console and Keyword Planner
  cards, Social's…): `<Html>` and chat bubbles pass through `inBrowser` (frontend/lib/browser.ts), the same swap the
  server uses (`src/browser-words.ts`, pure, shared); the state sends the owner's `browser`. No module needed changing.
- Tests: test/browser-app.test.ts; test/chrome-doctor.test.ts follows the new rule.

## 1.15.2 (2026-12-12)

**Claude Code's "5-hour limit" is known as a usage limit.** Claude Code now says "You've hit your 5-hour limit · resets
3:20pm"; FlashForward knew only "hit your limit" and "usage limit", so a Game plan task that ran into it (run 609)
failed with Claude Code's raw words instead of "Claude Code has reached its usage limit for now. Flash tries again after
it resets.", and Chrome's doctor didn't call it a usage limit. `agentLimit` (src/agents.ts), `agentExitMessage`
(src/startup.ts) and `explainChrome` (src/chrome-doctor.ts) now match "hit your <any> limit" (5-hour, weekly, usage);
`agentLimit` reads the reset time from "resets 3:20pm". Test: test/agent-limit-words.test.ts.

## 1.15.1 (2026-12-12)

**A task that comes back gets a new chat.** "Help Flash past a robot check on Google" was solved and closed on 11 Dec;
Google asked again the next morning, the same task opened again, and "Start with Flash" took you to the finished chat
ending "The task is closed".
- `store.setTask`: a finished task its module raises again (a new robot check, Chrome broke again, a sign-in needed
  again, "Your first plan is stuck" again) gets the next `round`, with `back_at` and `closed_at`; `putTask` keeps them.
  The dashboard starts a new chat for it, beginning "This came back today at 10:21… The last time was closed on 11 Dec
  at 17:55; that chat is still in your chats." The old chat stays as it was, its task card marked done.
- The old chat stays the chat when it should: the task is still open; you reopen it yourself (Bring back, through
  the dashboard's route, `{ again: false }`); an undo; a flow that closes and reopens it in one go (a directory
  sign-in retried); and "done, Flash confirms it later" coming back within a day, as promised in that chat.
- `store.taskChat` finds the chat of this time only, so "it works again" goes to the right chat. A dashboard already
  open takes a task's new time at once (before, a task reopened by its module stayed "done" there until a reload).

## 1.15.0 (2026-12-11)

**Merged from main (was 1.3.1 there): module names on tasks, and a module turned off hides its items.**
- Flash tasks in Ready for you show which module they belong to (`Social posts`, `SEO & AEO`, `Your business`,
  `FlashForward`), also under Later and History. `store.taskTool(t)` says it (a task without `tool` falls back from
  its `flow`), and `listTasks` adds it to every task.
- Turning a module off hides its tasks, approvals and updates from Ready for you, the counts and Flash's context,
  without deleting them; turning it back on brings them back. The switch now saves at once.
- With the redesign: a task with Flash and a task of a module that's off both stay out of "Do these with Flash";
  Flash's note on a task card and "sent back to Flash for a new version" in History stay; a follow-up on a task uses
  `taskTool` for its module.

## 1.14.0 (2026-12-11)

**The extra failure points of the onboarding rebuild**, each detected and said with what to do.
- **Claude in Chrome in another profile, or switched off.** The Chrome chain reads Chrome's own files: a profile
  where it's installed but switched off ("installed in “Shop”, but switched off"), and Chrome open in a profile
  without it ("Chrome is open in “Personal”, but Claude in Chrome is in “Work”"). **Open Chrome now opens the right
  profile** (before, Chrome's last-used one, which may not have it), or its extensions page when it's off. A failed
  Chrome run and `ff doctor` name the profile too. (`extensionOn`, `claudeExtensionOff`, `openProfiles` in
  `src/chrome-doctor.ts`; `claudeExtension` now lists only profiles where it's switched on.)
- **Chrome's "Save as" window and its own download folder.** When the owner's Chrome asks where to save each file,
  every export waited for a window nobody answered; Flash now says so before spending a run, and how to switch it
  off. When Chrome saves somewhere other than ~/Downloads, Flash reads that folder. `ff doctor` shows both
  (`downloadPrefs`, `claudeProfiles`, `saveAsMessage`).
- **Google refusing to sign in to FlashForward's Chrome** ("This browser or app may not be secure"). Recognised
  (`signInBlocked`), and `agentChrome.plainSignIn()` reopens FlashForward's Chrome as a normal window on Google's
  sign-in, so the owner signs in there; quitting it, Flash's next run reopens it as before, signed in. A start while
  that window is still open says so at once ("quit that window") instead of failing after 20 seconds.
- **A website Flash can't read** in the profile interview: why, instead of "Flash found nothing": no such address,
  down, blocked (403 from a protection like Cloudflare), not found, a broken certificate, or drawn by scripts
  (`whyUnreadable` in `src/pages.ts`). The interview still offers another address or no website.

## 1.13.0 (2026-12-11)

**Start-up problems say why and what to do** (onboarding phase 7, `src/startup.ts`, `scripts/preflight.mjs`).
- **Old Node.js or no `npm install`**: `npm start`, `npm run dev` and `npm run ff` check first, in plain JavaScript
  that runs on any Node. Before, an old Node failed with "Unknown file extension .ts". Now: "FlashForward needs
  Node.js 22.18.0 or newer, and this Mac has v20.11.1. Install the current LTS from nodejs.org…".
- **The dashboard's port taken**: FlashForward used to go on running with no dashboard (and a second heartbeat),
  because the listen error fell to the last-resort handler. Now it stops and says whether FlashForward is already
  running there ("open http://localhost:4390") or which app has the port, with a free one to put in `.env`
  (`FF_PORT=4392`). The heartbeat starts only once the dashboard listens.
- **The database didn't start**: it said nothing (embedded-postgres rejects with no reason, and Postgres's log was
  dropped). Now Postgres's last lines are kept and turned into what to do: port taken (`FF_PG_PORT`), already running,
  made by another Postgres version (nothing changed; run `npm install`), disk full, no permission, out of shared
  memory, program missing. A lock file left by a crash whose process number now belongs to another program is moved
  aside (renamed, not deleted), the one case Postgres can't clear itself. `data/postgres` is never offered for deletion.
- **"claude exited with code 1"**: Claude Code often gives its reason in its own output, not on stderr. Flash now
  reads it there and says what to do: not signed in (`/login`), no credit, usage limit (the job still waits for the
  reset), busy, no internet, too many steps; with nothing at all, what to run in Terminal to see it. Claude Code not
  found says to start FlashForward from the Terminal where `claude` works.

## 1.12.1 (2026-12-11)

- **Ask Flash about an error knows how Flash uses Chrome** (onboarding phase 5). Asked about Search Console's "can't
  access", Flash guessed about other Chrome profiles and said it didn't know which one FlashForward uses. Its prompt
  now says: on Claude Code, the owner's own Chrome, in whichever profile with Claude in Chrome is open (the checks name
  them); on Codex or Antigravity, FlashForward's own profile; and that one profile can hold several Google accounts,
  with Google opening the first unless the address names another (`src/flash.ts`).

## 1.12.0 (2026-12-11)

**Onboarding, phase 4: Chrome tasks in Ready for you** (owner's call, 2026-12-10). Chrome is one setting for the Mac,
so every business gets the same task, the way "Sign in to … again" works (`src/chrome-tasks.ts`):
- **"Connect Chrome so Flash can work in it"**: Chrome put off at the start ("Set up later"), or not checked yet for
  the agent chosen now. It shows at once (and from the plan, every 15 minutes), and closes by itself once a Chrome
  check passes, from anywhere. Discarded, it isn't raised again by itself (Settings → Agent and Chrome still checks).
- **"Chrome stopped working for Flash"**: Chrome was connected, then a job's Chrome run failed for a reason that's
  Chrome's (Claude in Chrome gone, off or signed out, Chrome closed, the link to Claude Code lost, a site permission,
  FlashForward's own Chrome not starting). It says why and what to do; a second failure brings the reason up to date;
  it closes on a check that passes, or by itself the next time a Chrome run works. Only Chrome's own state counts (the
  connection Claude Code reports, the Chrome tools' errors, what's on this Mac): a page saying "you're signed out", a
  page's error, a timeout or the agent's usage limit raise nothing (those have their own tasks and messages).
- Both chats show **the Chrome chain** as it is on this Mac now, with its buttons, and **Check Chrome**: the task's
  check, a job (`core.chrome_check`, quick lane, any hour), so it survives a reload and waits under With Flash. It runs
  the live check again even when Chrome is marked connected (`checkChromeNow(signal, again)`), and the task closes
  only if it works (strict). Checked in `test/chrome-tasks.test.ts` (no agent, no Chrome: runs' outcomes made up).

## 1.11.0 (2026-12-11)

- **Choose a folder instead of typing its path** (owner's call, 2026-12-11). `chooseFolder(prompt, start?)`
  (`src/choose-folder.ts`) opens the Mac's own "Choose a folder" window, in front of the browser (shown through System
  Events: a background program's window would stay behind), and returns the folder picked, or null on Cancel. The
  first time, macOS may ask to let Terminal control System Events; if it's refused, it says where to allow it, and
  the path can still be typed. Checked with a stand-in `osascript` (`test/choose-folder.test.ts`), and on this Mac that
  the window comes to the front.

## 1.10.0 (2026-12-10)

**Onboarding, phase 3: the Chrome chain, and Edge told at the start** (owner's calls, 2026-12-10; Mac only):
- **The Chrome chain.** What Flash needs to work in Chrome, one link at a time: Google Chrome is on this Mac; Claude
  Code can use Chrome (an old one can't: `claude update`); Claude in Chrome is installed (named by the profile names you
  gave them in Chrome, e.g. "Work"; with several, keep one open); Claude Code is linked to Chrome (`claude --chrome`);
  Chrome is open; and the live check (Flash opens a page, types and clicks). The first broken link is open with what to
  do, and a button where FlashForward can do it: **Download Chrome**, **Open Chrome**, **Open Claude in Chrome's page
  in Chrome**, or the command to copy. The links after it wait (fixing it may change them). Every link but the last is
  plain code, free and instant. On the first screen, in Settings → Agent and Chrome, and on SEO & AEO's "Get your
  computer ready". Codex and Antigravity: Chrome, then the live check (Flash uses a Chrome window of its own).
- **Edge.** Opened in Microsoft Edge, FlashForward says first that it works in Google Chrome: with no Chrome on this
  Mac, **Download Chrome** then **Check again**; with Chrome, **Open FlashForward in Chrome** (the same page, nothing
  lost). It doesn't go further in Edge.
- The buttons only ever open fixed pages (Chrome, claude.com/chrome, FlashForward's own address), never an address
  the page sends (`chromeAction` in `src/agent-setup.ts`; `chromeChain`, `chainState` in `src/chrome-doctor.ts`).
- **Only FlashForward's own Chrome.** FlashForward took any Chrome answering on its port (9333 for debug Chrome, 9334
  for its Chrome window) as its own. A hidden Chrome a script left running there ("headless", no window) got every
  page FlashForward opened, so "Open Google so I can solve it" showed nothing, and Google took it for a robot. Now a
  Chrome on the port is used only if it's FlashForward's (not headless, started with this copy's profile folder); a
  stranger is never used, and it says plainly what it is and how to free the port (`kill <pid>` for a leftover;
  `FF_DEBUG_CHROME_PORT` / `FF_AGENT_CHROME_PORT` in `.env` when another FlashForward copy holds it). `ff doctor` and
  Settings → Help check both ports (`strangerChrome` in `src/chrome.ts`).
- **In front, even minimised.** A page FlashForward opens for you to act on ("Open the window" for a robot check, a
  Google sign-in) now comes to the front even when that Chrome's window was minimised: it's restored first. Checked on
  this Mac from the dashboard in Chrome: debug Chrome starting, running behind, and minimised all came to the front.
- **Never in front by itself.** FlashForward's Chromes start with no window (`--no-startup-window`): started with one,
  Chrome jumped in front of what the owner was doing (even with `open -g`), once each time it started. Jobs open their
  own window behind; only a page the owner must act on comes forward. Checked: starting debug Chrome and a job reading a
  page left the app in front where it was.
- Checked: the chain's every broken link, Edge detection, the fixed pages, and a stranger Chrome on the port (`test/chrome-doctor.test.ts`).

## 1.9.0 (2026-12-10)

**Onboarding, phase 2: the safety net.** When an error nobody recognises reaches you, you're never stuck (owner's call,
2026-12-10):
- **Ask Flash about this**, under errors in setup (Agent and Chrome, SEO & AEO's setup steps) and under a failed job's
  card in a chat. Flash gets the error and a fresh look at this Mac (every check below, and what failed lately), says
  what most likely went wrong and how to fix it, and says so honestly when it can't tell. It never claims to have fixed
  anything. If the agent itself is what's broken and can't answer, the checks answer instead.
- **Check this Mac** where there's no Flash to ask yet (the first screen): the checks, right under the error.
- **Settings → Help**: **Check everything** (Node, the database, your agent CLI, Google Chrome, Claude in Chrome and
  its link to Claude Code, the Chrome check, the Downloads folder macOS may block, and the jobs that failed lately),
  each with what to do; and **Copy a report for support**: versions, the checks, recent failures and errors, and the
  server's last warnings, with keys, tokens, passwords, emails and your home folder's path removed. Nothing is sent by
  itself: you choose whether to share it. In Terminal: `npm run ff -- doctor` (`--report` for the report).
- **Errors are kept for the next release** (the new `problems` table, on this computer only): failed Chrome checks with
  what FlashForward made of them, and every error you asked Flash about. The report includes them, so an error nobody
  recognised can get its own plain message next time.
- For modules: `h.problem(message, place)` puts the same help under an error on a module's page (`src/doctor.ts`,
  `noteProblem`, `chromeFailed` for the core side).
- Checked: `test/doctor.test.ts` (nothing secret survives the report, errors kept once, every check, Flash's chat about
  an error and its answer without an agent).

## 1.8.0 (2026-12-10)

**Onboarding, phase 1: every Chrome error says why and what to do, and "Set up later" is never a trap** (owner's call,
2026-12-10, after a customer got stuck). They opened FlashForward in Edge on a Mac without Chrome, installed Chrome,
then Claude in Chrome, then signed in to it, and at every step got an error with no reason. After pressing Set up later
they stayed stuck even once everything worked.
- **Why the errors were empty.** Claude Code finishes a run "successfully" even when Claude in Chrome isn't there, so
  the check only saw "no code came back" and said "Check the Chrome setup steps". The reason was there and thrown away:
  the Chrome tool's own error ("Browser extension is not connected…") and Claude Code's report of the Claude in Chrome
  connection when it starts. `brain.ts` now keeps both (`ThinkResult.chrome`, additive).
- **Plain words, with what to do** (`src/chrome-doctor.ts`): Chrome isn't on this Mac (FlashForward works in Chrome,
  not Edge or Safari); Claude in Chrome isn't installed; Claude Code isn't linked to Chrome (`claude --chrome`); Claude
  Code couldn't reach Claude in Chrome; Claude in Chrome isn't signed in; it asked for a site permission; Claude Code
  reached its usage limit or isn't signed in. Something it doesn't recognise still shows the words that came back, and
  a check that times out says so. An error is never empty.
- **"Set up later" is only "not yet".** Every Chrome job was refused while Chrome was skipped, SEO's own Check Chrome
  too, so fixing Chrome didn't help: only Settings → Agent and Chrome → Check Chrome cleared it, and nothing said so.
  Now every Check Chrome (Settings, SEO's "Get your computer ready", the Keyword Planner check) runs the one check
  (`checkChromeNow` in `src/agent-setup.ts`), and when it passes Chrome is connected for every job.
- Chrome installed in your own Applications folder (`~/Applications`) is found too.
- Checked: `test/chrome-doctor.test.ts` (a fake `claude` that breaks like a missing extension, then works; never the
  real Claude Code or your Chrome).

## 1.7.0 (2026-12-10)

**Every Ready for you task works the same way now.** The last task chats that acted on a word you typed move to the
method of 1.4–1.6 (Flash says what it'll do, you say yes; "it's done" is checked), and Flash does only what you said yes
to (owner's calls, 2026-12-10):
- **Flash asks before doing anything extra.** After you say yes to "look into it" or "change it", a new draft is made
  at once (it comes back for your OK anyway). Anything else Flash would do (skip a day's post, drop an idea or a Game
  plan task, save a fact or a rule) used to happen at once with an Undo; now it's offered: "I'd also like to: … OK?",
  in the chat it came from and on the update in Updates from Flash, and runs only on yes;
- **Find your competitors:** a website typed in its chat used to be added at once, and a message starting with "done"
  or "skip" acted. Now Flash proposes (add the ones you name, keep the list, skip it). The buttons still work in one tap;
- **Connect …:** "it's done" now checks whether it's really connected (free, at once) and closes the task if it is.
  Before, it only said "it isn't connected yet";
- **the proposal card says what a save does** for that task ("Add to your competitors: acme.example", "Your choice:
  free"), not "Save as your answer" everywhere;
- **one method for every module:** a short guide in [AGENTS.md → How Ready for you works](AGENTS.md#how-ready-for-you-works),
  and a test that fails if a module's task chat acts on typed words (`test/ready-phase4.test.ts`).

How: the ready hooks (`src/ready-hooks.ts`) gain `discard` (the module's part of a discard), `hint` (what save and check
mean for a task, for Flash), `check(bid, task, note)` (try again with what the owner said), `strict` per task, a `save`
that keeps the task open, and `FollowUpDrafts`, the follow-up actions that make a new draft (`FOLLOWUP_DRAFTS` in
`src/tools/index.ts`). `src/followup.ts` keeps the rest as an offer (`applyOffer`, `declineOffer`), and the route
`POST /api/b/<id>/followups/<id>/offer`. The core has hooks for `competitors` and `connect`. Additive to the module
contract. Checked by `test/ready-phase4.test.ts` (8 tests).

Also fixed: a fact Flash meant to save from a follow-up ("we don't ship abroad") was dropped silently, since 1.0
(`relay()` hands FACT lines on as their own event, and the follow-up only read lines). Rules were saved; facts weren't.

## 1.6.0 (2026-12-10)

**Tasks you do check themselves.** Saying "it's done" (or pressing the task's own button) runs the task's check, and
the task closes only if it passes (owner's call, 2026-12-10):
- **with a button** (setup, sign-ins, Try again): typing "done" runs the same check as the button. These tasks are
  needed, so they're `strict`: no "close it anyway". If the check fails, Flash says why and they stay open (or move to
  another day);
- **without a button** (your Game plan tasks): Flash checks the proof where it can; if it can't confirm it, you can
  still say "close it anyway". A task with nothing to check closes when you say it's done, as before;
- **"<step> keeps failing" and the sign-in tasks:** Try again now closes the task only once the step works. Before, it
  closed as soon as the step started;
- **"Sign in to <agent> again"** is checked by itself about every 15 minutes while it's open, with the one-line test
  the daily check uses (not counted in the daily limit). It closes soon after you sign in, and says so in its chat;
- **a check that is a job** waits under **With Flash** (with Stop), and its result is written on the task ("Flash
  checked: it works / not yet") and in its chat, even with no dashboard open.

How: a step `check` in `frontend/lib/ready-kinds.ts`. The ready hooks (`src/ready-hooks.ts`) gain `check`, `settle`
and `strict`, and the core has its own for `retry_step`. `src/ready.ts` has `checkTask` and `settleChecks` (run on
every state load and from the core's plan, each check settled once). Also new: the route
`POST /api/b/<id>/tasks/<task>/check` (a task's own button) and the dashboard helper `h.check(task)`. Additive to the
module contract. Checked by `test/ready-checks.test.ts` (10 tests) and six new cases in `npm run eval:ready` (6 of 6
on Claude Code).

Also fixed, from 1.5.0: with the chat open when Flash finished looking into something, its report appeared twice (the
tab wrote one and the server wrote one). The tab now shows the server's. And a task you pushed back stayed in
Ready for you, and what Flash found didn't show on it, until the page was reloaded: the dashboard's task merge
(`mergeTasks`) dropped `with_flash` and `flash_note`. It keeps them now, and `checking` too.

## 1.5.0 (2026-12-09)

**Ready for you → With Flash: push back, leave, and the answer comes back to Ready for you.** When you push back from a
chat (look into this first, I don't like it, make it shorter), the task or approval leaves Ready for you while Flash
works, and waits in a new **With Flash** section (what Flash is doing, Open chat, Stop). When Flash is done it comes back
by itself:
- **an approval** comes back as one to decide on, with what Flash found written on it, first in the list: a new version,
  or (new: `KEEP`) the version you saw, put back with Flash's reasons why it still recommends it. The approval is the
  report, so there's no separate update in Updates from Flash (owner's call, 2026-12-09). In History, an approval sent
  back for changes says "sent back to Flash for a new version", not "discarded";
- **a task** comes back to answer, with "Flash looked into it" on its card, and Flash's report in Updates from Flash;
- in both cases the report is also written into the chat it started from, even if the tab was closed (the server writes
  it; a tab saving the chat can't drop it), and reading it in the chat marks it read in Updates from Flash too;
- if Flash comes back with a question, you answer in the chat and, once you say yes, it goes back to Flash in the same
  thread;
- Stop brings it back as it was; a job that fails still says so in the chat and on the task;
- you asked Flash only to look into an approval and it made a new version anyway: the old one is retired the way
  "change it" retires one, so you never get both (this could already happen in 1.4.0);
- Flash's report counts as read in Updates from Flash only once its chat is on screen, never because the dashboard opened
  that chat in the background when it loaded;
- an approval Flash keeps is brought back the same way as Bring back, so its module hears it.
How: follow-ups started from a chat remember the chat and what they're about (`context.via`); the task or approvals keep
`with_flash` (the follow-up) and `flash_note` (what it found) in their payload, so no migration. `state()` adds
`withFlashItems` and `busy`. Checked by `test/ready-withflash.test.ts` (10 tests, the follow-up run with a stand-in for the
agent) and two new cases in `npm run eval:ready` (answering Flash's question, answering the task after its findings).
Core only; no module changes.

## 1.4.0 (2026-12-09)

**Ready for you, for every module: you type, Flash proposes, you say yes.** Fixes the owner's report of 9 Dec: answering
a question task ("Who should be credited on Pillar's guides and comparisons?") and pressing **Save this answer** started
a "changes" job instead, so the answer was never saved, the task stayed open and the Save / Change it chips vanished. The
cause: the bar above the message box (Later · Ask for changes · Research · Discard, app 1.2.0) showed on every chat
from Ready for you, and its "Ask for changes" / "Research" set one global armed mode (`S.fl.arm`) that switching chats
didn't clear and that `say()` checked before the task's own flow, so any chip, Save included, went to a follow-up that
can't close a task. Flash's chat instructions also offered `DO: CHANGE` on question tasks, a second way to the same end.

- **No bar and no armed mode.** In a chat opened from Ready for you you just type. Flash reads it and, when it calls for
  doing something, proposes it inside its message: **Here's what I'll do: … OK?**, with **Yes, do it** / **No**, or a
  typed yes / no (owner's call, 2026-12-09: Flash always confirms first, whatever it is). Conversation needs no
  confirm. A plain "yes" answers the open proposal at once; "yes, but…" goes to Flash, which proposes again.
- **What Flash can propose depends on the item** (`frontend/lib/ready-kinds.ts`, from the task's `kind`):
  a question for you (*Tell me*): save your answer and close it; a task you do (*Do with me*): mark it done; an
  approval (*Your OK*): approve, or make a new version with your changes. On everything: look into something first
  (a follow-up that reports back in the chat), move it to another day, discard it with your reason. Essentials (the
  business profile, a connector a tool can't run without, a task raised with `essential: true`) can't be discarded,
  only moved later.
- **The server keeps and runs proposals** (`src/ready.ts`, table `ready_proposals`): one open proposal per chat (a newer
  one replaces it), and a yes runs it once, only if it's still the latest, the item still waits and every step is
  still allowed. Flash's reply ends with one `PROPOSE {…}` line, never shown, in place of the `ANSWER:` and `DO:` lines.
  Routes: `POST /proposals/new` (a shortcut such as "Use your suggestion"), `/proposals/<id>/confirm`, `/decline`.
- **Module contract (additive):** ready hooks by task flow, `save(bid, task, answer)` and `done(bid, task)`
  (`ReadyHookMap` in `src/ready-hooks.ts`; a module exports its map and `src/tools/index.ts` lists it in `READY`, so the
  frozen `src/tools/types.ts` is unchanged), and the dashboard helper `h.propose(task, steps, say)`. `Flow.heard` is
  deprecated and no longer called: a module's question task uses its `save` hook instead.
- **Safety checks on the server:** a "change" follow-up on a question task is refused (400) with a plain message, and
  discarding an essential task is refused (409). An answer an older version noted but never saved (`t.pending`) comes
  back as a proposal when its chat opens.
- No general page suggestions in a task's chat or a chat about an approval.
- Tests: `test/ready-kinds.test.ts` (each kind's steps, reading PROPOSE, yes / no), `test/ready-proposals.test.ts` (the
  9 Dec case end to end, proposals per chat, refusals, later, discard, done, approve, research).
- **`npm run eval:ready`**: does Flash understand what you type? 39 real kinds of message (an answer, a question back,
  Hinglish, "next Monday", "skip it, we're moving hosts", "ship it", "yes" to Flash's own suggestion…) go to your own
  agent with the app's instructions, and its proposal is checked (`test/ready-eval/cases.ts`, `scripts/eval-ready.ts`).
  One call per case on your subscription, so it isn't part of `npm test`. On Claude Code, 2026-12-09: 38 of 39 on the full run; the miss was the check's own wording ("competing sites" for "competitors"), fixed, and that case passed on its own.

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
