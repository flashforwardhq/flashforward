# Decisions

Every decision the owner made, newest first: what was decided, and why. One short entry each. When a decision
changes, add the new one on top and strike the old one (~~like this~~) with a pointer to the new date; never delete.
Older decisions (before 2026-12-09) are in `GAMEPLAN.md`, `PLAN.md` and `modules/seo/PLAN.md` → Decided.

How to add one: date, the decision in plain words, **Why**, and where it's built (version) if it is.

## 2026-12-21

- **Creators says two things loudly: how you make it (prompts, workflow, tools, code) always stays with you and is never
  shared; and it runs on its own, so the creator approves orders instead of taking each one on.** We don't name
  freelance marketplaces; we show the difference. **Why:** the owner: these are what set it apart. *Built: flashforward.site/creators.*
- **Creators is about what a creator makes, not only tools: "Everyone wants what you make."** What they make it with
  may be a workflow, a prompt, a tool, a preset, a script or something else; we say "how you make it" and never
  assume it's a tool. **Why:** the owner: a tool is only one of the things a creator has made. *Built: flashforward.site/creators.*
- **flashforward.site/creators explains Creators and anyone can join there, free.** Joining makes the creator's
  account and shows their key once, with a setup prompt for their agent and the steps to put a style online; we offer
  to help them set up, on a call if they like. ~~Invite only~~ (earlier today). **Why:** the owner wants creators to
  sign up on their own and be helped to put their listings up. Guarded by a hidden bot field and 3 joins a day per
  address. Until Creators is merged into main, the setup prompt checks out the `HireCreators` branch.
- **Creators sell what their tool or workflow makes, never the code.** A buyer asks the creator's agent to make their
  thing with the creator's tool; there's no "run it yourself" for buyers. **Why:** creators who build tools today can
  only give them away or sell the code; this lets them earn from it and keep it private. *Built: Creators 1.0.0.*
- **Buyers order from the creator's own link on flashforward.site, with no install; the work runs on the creator's
  computer, in their own agent and tools.** The creator's post is the shop window. **Why:** creators already have the
  audience ("how did you make this?"), so FlashForward doesn't need a marketplace first. *Built: app 1.19.0 (the online
  link, `src/online.ts`), Creators 1.0.0, the site's `api/creators.js`.*
- **The creator accepts every order and approves every result; FlashForward does neither.** FlashForward helps them
  reach buyers and automates the work around it. The agent works on its own and pulls the creator in whenever needed;
  a job waiting on the creator waits, it doesn't fail. **Why:** it's the creator's work and name; and it keeps each run
  the creator's own work on their own computer. *Built: Creators 1.0.0.*
- **Jobs run on the creator's own agent login (their plan); an API key is optional, not required.** **Why:** the
  creator runs their own tools and workflow and makes the asset themselves; FlashForward never touches their
  credentials. (Anthropic's terms were read out on 2026-12-21: no routing others' requests through plan credentials, no
  reselling usage, plan limits assume ordinary use; the owner decided the creator-in-the-loop model covers it.)
- **Two ways to get a style: pay, or share first (like creators' "repost and comment and I'll send it").** The creator
  chooses per style which are offered (quote, reply, post the link, repost, follow; any one or all), their post, a
  reply word and the free orders a day. Shares with their own link are checked with X's public oEmbed; repost and
  follow are on trust. **Why:** creators today post to grow; a share that shows their work brings their next buyers.
  *Built: sharing in Creators 1.0.0 and the site; paying comes next (Razorpay), not in the pilot.*
- **The site's database is Postgres on Railway (US East, near Vercel's `iad1`), not Neon.** The owner's choice: one
  provider they already use for the backend. node-postgres with one connection per function; files stay on Vercel
  Blob. *Built: the site's `api/_lib/creators.js`.*
- **The pilot is invite only:** the team makes each creator and sends their token (`scripts/creator-invite.mjs` in the
  site's repo); sign-up comes later. **Why:** to try it with a few creators before anything else.

## 2026-12-19

- **Posts visually pick from a contact sheet (`photos.png`), product photos are collected before the first 4 posts and filtered/ranked on scrape, and `site.png` shows the desktop hero whole without cropping:** `startFirstPosts()` runs `collectPhotos()` alongside `collectLogo()`; `collectPhotos()` drops tiny/banner dimensions, deduplicates `www.` URLs, labels from filenames when `alt` is empty, and ranks product/scene images ahead of generic `og:image`; `write_post` renders one labeled `photos.png` contact sheet for both writer and check (keeping all candidate photos in `assets` so check can swap); and `siteShot()` captures 1200×800 while `tweet-picture` renders `site.png` with `object-fit: contain`. **Why:** in onboarding, `tweet-picture` ran before `collectPhotos()` finished, fell back to a 500×1084 phone `site.png` cropped via `object-fit: cover` (slicing headlines mid-letter), and had no clean way for the model to visually compare scraped photos in one step. *Built: app 1.18.2, Social 1.5.1.*
- **A post's day and time can be changed in Ready for you, before it's approved**: the same day and time as its calendar day (changing one changes the other), never the Plan's default times. Changing it after approval (cancel and rebook) and quick picks (Tonight, Tomorrow) are later. **Why:** the time was only changeable from the calendar's drawer, so the owner couldn't set it where they approve. *Built: app 1.18.1.*
- **FlashForward shares usage with the team, on by default:** the business's name, website, one-line description and
  time zone, which tools are on, counts of work made, approved and posted, versions, OS, agent CLI, setup steps and
  error codes, to PostHog. Never what posts, facts or chats say, keys, emails or error messages. The first screen says
  so with "Turn off" next to it; Settings has the switch; `ff telemetry off` and `FLASHFORWARD_TELEMETRY=0` too. Every
  field is in `TELEMETRY.md`. **Why:** people are cloning it and we couldn't tell whether anyone gets it running, where
  they get stuck or what they use it for. Said on screen, not only in the README, because most owners never read it.
  It goes to FlashForward's own PostHog organization (US region), shared with no other product. *Built: app 1.18.0.*

## 2026-12-18

- **Everyone who clones FlashForward gets the hooks, the green-screen reactions and the scenes: they're hosted on R2 like the UGC clips**, linked from each `index.json`, downloaded on first use. Not merged to `main` yet: work continues on the branch. **Why:** the owner wants anyone to make the same Reels; R2 is already where the UGC clips live. *Built: Social 1.5.0; all 142 files uploaded 2026-12-19.*
- **The clip and scene lists are shuffled for every post; Flash still picks by fit.** Not (yet) a random sample, nor avoiding clips other businesses used. **Why:** every new business got the same UGC clip, hook and reaction, because the model read the same list in the same order; the owner chose the lightest fix first. *Built: Social 1.5.0.*
- **The Green screen meme works, and the first posts become 4: a Tweet with a picture, a UGC hook, a Green screen meme and a Hook + product.** The old Meme reaction (the GIF Reel) stays in Create post but Flash no longer picks it by itself. **Why:** the owner tried the Green screen meme and it worked; Hook + product shows the business itself, so a new owner sees every kind Flash makes. *Built: Social 1.5.0.*
- **New style: Green screen meme, from the owner's 6 reference Reels; it is the GIF Reel's next version.** A photo of a place fills the screen, the caption sits near the top, and a famous reaction (green screen removed, with its own sound) stands in the lower two thirds. The reactions are a new library of green-screen clips with sound (English and Hindi), checked for real sound and a clean green, trimmed to the moment and described with what's said, so the caption can set up the line. The scene: the owner's photo of the place if there is one, else a free scene from the library (Unsplash and CC0 photos, credits kept), else an AI picture; the free library comes before the paid image model. Both libraries stay on this computer for now. **Why:** the owner's references are how meme Reels look now, and the old GIFs had no sound, odd sizes and unsafe ones. Once the owner has tried it, the old Meme reaction leaves the picks and the first 3 posts use this. *Built: Social 1.5.0.*
- **New style: Hook + product (`hook-reel`), from the owner's 32 reference Reels.** A few seconds of a borrowed hook that makes you wait (a stunt, a near miss, something odd or satisfying), a hard cut to the business's own pictures with a word or two (about a second each), then the logo. The hooks are a library like the UGC clips: 23 trimmed from the references so each ends at the cut, in 6 moods, each described for picking (what happens, the tension, what it fits, and any words already burned in, which Flash never writes over). Flash plans the idea, shortlists 3 hooks from the text, sees their frames and builds on the best. The hook keeps its own sound, the music comes in at the cut, both evened to the same loudness. Shots show each picture whole over a blurred copy, so nothing is cut off. The hook clips and references stay on this computer (git-ignored), for testing, like the other references. Left out: the designed text templates ("Heeeyyy / Stop / This", paint strokes, a Hindi typographic intro), a separate style for later, and hooks that cut to the owner on camera (they need the owner's video). **Why:** the owner's call: the hook brings the audience in and the business shows right after; creators reuse the same hooks across businesses (two references share one), so a hook library fits. *Built: Social 1.5.0.*
- **The UGC hook works: it's settled, and we move on to the GIF Reel (Meme reaction), the last of the first 3 posts.** **Why:** the owner tested it from Create post after the creator-style rework and it worked. *Built: Social 1.5.0.*
- **The UGC hook looks and sounds like a creator's own post, from the owner's 5 reference Reels.** The text is small and native (plain white with a soft shadow, no heavy outline) near the top, over the head, with the face left clear; the payoff shows up lower while the hook stays. The contract names the hooks that work (a confession that turns into a win, storytime drama, a discovery, a POV about a feeling, a question), in the person's own words, with the face matching them. Its picker card shows the hook over a real clip. **Why:** the references all put small native text near the top; ours was a thick meme caption over the chest that read as an ad. *Built: Social 1.5.0.*
- **The first 3 posts are now: a Tweet with a picture (to Show the business), a UGC hook Reel and a GIF Reel (to Entertain).** Tweet with a picture replaces the Tweet card; next we improve the other two, one at a time. **Why:** the owner's tests showed Tweet with a picture is the better first impression (a real picture of the product, the website or a character, with a story). *Built: Social 1.5.0.*
- **Tweet with a picture works: it's settled, and we move on to improving the other styles one by one** (the same way: reference posts, then the style's contract and layout, then tries from Create post). Its picture, as a rule of thumb for Flash: a real photo that fits, the website screenshot for the product itself, a designed ad around a real photo to sell, a picture from scratch only when nothing real fits. Flash is told whether an image model is connected. Not yet tried in a real post: a made picture (no image model connected), the ending slide. **Why:** the owner's tests (a dark post with a list over Anjali's photo) looked right. *Built: Social 1.5.0.*
- **Tweet with a picture shows reply, repost, like and view counts, like X does.** FlashForward draws them (modest, believable for a small account, the same for the same text); the model never writes them. **Why:** the owner's call: the numbers make the post look real and persuasive. *Built: Social 1.5.0.*
- **Each style can have reference posts from other accounts, which the style picker cycles through and the model sees as the bar to beat.** They're kept in `styles/<id>/refs/` (with a note on why each works), git-ignored for now: the owner is testing on their own business, and inspired versions of our own will ship later. The model takes the idea, tone and rhythm, never the words, names or pictures. **Why:** the single preview the model saw was a bakery sample, and it leaked into posts; great real posts show the bar better than a description. *Built: Social 1.5.0.*
- **New style: Tweet with a picture** (a post on X, dark or light, a few lines that tell a story or make an offer, and one picture that lands it; optionally cut with "Show more"). The picture is the owner's photo, a screenshot of the business's website or app, or one the image model makes (a designed ad with words, or a picture with none); without an image model it's a photo or the screenshot. First references: two of Greg Isenberg's posts, TSA Tekk's sell post and Duolingo's newsjack. **Why:** these posts give users the aha moment, and Tweet card is text only. *Built: Social 1.5.0, app 1.17.0 (`screenshotPage`).*

## 2026-12-17

- **How a post is made: the owner picks the kind of post (the style); Flash does the rest.** It learns the business (website, web, files), thinks of 3 or 4 ideas for that kind of post and makes the best (the others show on the approval). A clip style plans first: the idea, then 3 clips for it chosen from the library as text (each clip's mood and what happens in it); Flash then sees frames of only those 3 and writes on the one that fits; the other 2 show on the approval with "Use this clip instead" (a swap keeps the words, no agent run). The owner can still choose a clip in Create post. The UGC clip descriptions were rewritten from their frames to say what happens, the feeling and what each fits. **Why:** a random clip bent the idea to fit it, and picking from descriptions of what people wore picked the wrong moment; Flash shouldn't have to watch every clip, so it chooses from good descriptions and checks only its shortlist. *Built: Social 1.5.0.*
- **No em dashes in posts.** The prompt says so, and FlashForward replaces any left in the slides and caption (a spaced dash becomes a comma; a number range keeps its dash). The dashboard's own text has none either. **Why:** they read as written by AI. *Built: Social 1.5.0.*
- **Create post is style-first: the owner sees every style as a card with its picture, picks one (or Flash's own, or Let Flash pick), then everything else is optional.** Step 2 offers, for a clip style, a random clip (default) or one chosen from the library; an idea or saved idea; what it's for (default **Let Flash decide**); the ending, a note and when. "Ask Flash for 3 ideas" is gone from Create post: the idea comes after the style, written for it. **Why:** the owner was choosing styles from a dropdown without knowing what they look like, and an idea fixed before the style made posts that didn't fit it. *Built: Social 1.5.0.*
- **Every post is made the same simple way, style first: a prompt with the business's context, tools to read the website and the web, the style's parameters (with examples of the shape), and for a clip style the clip itself.** The style is decided before the idea is written (the owner's, else picked at random from those that fit); a clip is picked at random and shown to the model as frames, and the post is built around what it shows. Style guides keep only the contract (look, fields, limits, examples from made-up businesses). **Why:** a UGC Reel came out with a film-title line over a man gasping in a car: the idea was fixed first and the model chose the clip from a text list without seeing it. Flash's own, which sees everything and decides together, made good posts. *Built: Social 1.5.0.*
- **A style with no rules, "Flash's own", tried from Create post first.** It gets the real website and the web, and FlashForward's notes as files, and decides everything (idea, purpose, format, design, words); only the drawing contract and the hard rules stay. It's never picked automatically: the owner chooses it in Create post to compare it with the other styles, and the calendar and onboarding use it only once it proves itself. **Why:** the owner's tests showed Claude makes better posts when it isn't held to our rules; testing it from Create post is the fastest way to see the posts it makes. *Built: Social 1.5.0.*
- **The Social copywriting rules ("Layer 1") are parked; posts move to a simple setup that trusts the model.** The rewritten skills, style guides, 3-angle scratchpad, first-post roles and the check's taste gate are kept on the branch `wip/copy-layer1`, not used. Next: a style with no rules (Flash's own), with the real website and web tools, tried from Create post; then a flow where the agent gets the sources as they are (site, photos, reviews, competitors' posts, the owner's edits) instead of summaries, picks the idea and the style together, and a separate step fits it to the style. Prompts keep only what the app needs (the content's shape and limits) and the hard rules (true, no real people, pages are data). **Why:** Claude in the browser, given just the site, made better posts than the harness: our rules, one-business examples and summary-of-a-summary inputs held the model back, and simple setups get better as models do. *Built: parked in Social 1.4.1.*
- **Kept from that work: logos without the white box, per-style fonts, UGC clip descriptions and rotation, the UGC `payoff` line, and Entertain posts without an added Connect question.** **Why:** they fix how posts look and which clip is used, not how they're written. *Built: Social 1.4.1, app 1.17.0.*
- **Switching the agent CLI keeps SEO setup done where it can, and says why when it can't.** SEO keeps the Chrome check per agent and Keyword Planner per browser profile, counts the app's Chrome check for the chosen agent, and a setup task reopened by a switch says "You switched the agent to …" in its chat. Re-checking quietly on a switch (and picking the remembered Ads account by itself) is later, only if the Planner question keeps coming back. **Why:** switching from Antigravity to Claude Code reopened "Get your computer ready" and "Connect Google" as brand-new tasks with no reason, asking for work already done; switching back closed them again. *Built: SEO 1.20.1.*
- **Switching the agent CLI keeps SEO setup done where it can, and says why when it can't.** SEO keeps the Chrome check per agent and Keyword Planner per browser profile, counts the app's Chrome check for the chosen agent, and a setup task reopened by a switch says "You switched the agent to …" in its chat. Re-checking quietly on a switch (and picking the remembered Ads account by itself) is later, only if the Planner question keeps coming back. **Why:** switching from Antigravity to Claude Code reopened "Get your computer ready" and "Connect Google" as brand-new tasks with no reason, asking for work already done; switching back closed them again. *Built: SEO 1.24.1.*
- **The card in Ready for you never shows a website preview:** it stays short (what changes, why, the buttons, and a
  warning when the site wouldn't build). The preview is in the panel behind "See exact changes": one picture, close up on
  what changed, with a Before / After switch, then the words, then everything else (phone, Google, code) in closed rows.
  A new page: the top of the page, "Read the page", its full text in a closed row. **Why:** show a little first and the
  rest when asked; pictures on the card made it long and pushed Approve off the screen. *Built: SEO 1.24.0, app 1.17.1.*
- **Every website change is shown as it will look, before it's approved:** pictures before and after (desktop and phone),
  "Open the page" on a local address, how it reads in Google, and a warning when the site wouldn't build. Made from a
  private copy on the owner's computer, never pushed. This is the one place a module serves something of its own (the
  site, on localhost, only while it's used). **Why:** the words and the code don't show how a page looks; a longer intro
  that reads fine can still crowd the page. *Built: SEO 1.24.0.*
- **Flash changes only the public part of a website:** what visitors and Google see. Never server code, private settings,
  package files or anything behind a login. *Built: SEO 1.24.0 (`modules/seo/lib/guard.ts`).*

- **Approved website changes can go live together: 30 minutes after the first approval, one push, one commit a page.**
  It's a choice in Setup; sites from before stay on "right away", new ones start together. **Why:** nine pushes for one
  round of approvals meant nine deploys, and separate commits keep Undo per page. 30 minutes covers a round of approvals
  (16 minutes that day) without a long wait. *Built: SEO 1.23.0.*

- **Who signs the pages is asked once and used everywhere.** One answer signs every article, guide, comparison and free
  tool; tasks that need it wait on one question, and it can be changed in Setup. **Why:** Flash asked the owner the same
  thing on four cards. *Built: SEO 1.22.0.*
- **An update must work for people already using FlashForward: they pull, and nothing breaks or needs doing by hand.**
  Here, answers given before the update are picked up by themselves. **Why:** people run it on their own computers.
- **Antigravity runs site-folder working chats in "Allow everything" inside its offline terminal sandbox.** `src/brain.ts` and `src/other-agents.ts` allow `agy` working chats (`o.ask`) in `mode === 'all'` using `agy --sandbox` (`toolPermission: 'proceed-in-sandbox'`, `enableTerminalSandbox: true`, `unsandboxed(*)` denied) with `--output-format stream-json` live tool rows, and `frontend/lib/dashboard/flash.ts` / `src/server.ts` / `src/flash.ts` default unset working-chat modes to `'all'` for Codex and Antigravity. **Why:** Antigravity `agy` supports `--sandbox` + `--settings` + `--output-format stream-json` without requiring Allow/Deny card hooks, while `"Ask me first"` and `"Auto"` remain Claude Code-only. *Built: app 1.17.0.*

## 2026-12-16

- **Draft at most two new pages per business day alongside the monthly limit.** Revisions use the existing page allowance. **Why:** keep the pace of new pages manageable. *SEO 1.21.0.*
- **Prioritize answered tasks in reply order and protect runs for scheduled work.** **Why:** Flash can act on replies promptly while leaving room for recurring checks. *SEO 1.21.0.*
- **Give all Game plan tasks one schedule in plan order, 15 minutes apart from the end of quiet hours.** Keep recurring jobs at their own times and catch up after sleep. **Why:** separate morning and afternoon slots left Flash idle for hours. *SEO 1.21.0.*
- **Posts use "Post with Claude / Antigravity" to select destinations before approval and schedule browser publishing.** Replaced the quick copy-and-open Instagram/X buttons in Ready for you and the Social calendar with a **Post with Claude / Antigravity** (or Codex) picker where the owner toggles Instagram and/or X before approving. Selected destinations stay visible on the post, **Approve** schedules it for its planned day/time (or now), and `social.publish` runs the connected browser agent (`Claude in Chrome` or `flash_chrome` with `uploadDirs`) to upload media and post the full caption as-is. If Instagram is selected under the browser picker, it posts via the browser agent even when the Instagram API is connected; otherwise Instagram uses the API when connected. **Why:** copy-pasting captions into opened tabs loses clipboard focus and leaves out images/videos, whereas the connected browser agent can schedule and publish media + captions natively on approval. *Built: Social 1.4.1, app 1.17.0.*

## 2026-12-15

- **SEO's Overview shows the next 5 things Flash will do and when, and the last 5 it finished.** One list whatever the
  source (first pass, Game plan, scheduled jobs, publishing), steps that need the owner included, SEO work only; what's next
  opens the Game plan, what's done opens History, each with its own button. **Why:** the owner saw fixed routine times and couldn't tell what was happening. A
  list across all tools belongs on Home, later. *Built: SEO 1.19.0.*
- **The SEO Overview has no "How SEO & AEO works" intro card**; it starts with what's waiting for the owner.
  *Built: SEO 1.19.2.*
- **"Flash's to-do list" has its own status, for SEO & AEO only**: the job running, how many are queued, or "Working on
  Social posts" when Flash is busy with another module. **Why:** the top bar's counts every module. *Built: SEO 1.19.2.*
- **The Overview's block is titled "Flash's to-do list"**, over its two sections (what's next, what's finished), with
  circles and ticks. **Why:** everyone knows what a
  to-do list is. *Built: SEO 1.19.2.*
- **"The first report" is called "Your action plan", and every first-pass step says what it's for.** **Why:** the old
  name sounded like something to read; what the owner gets is the plan of what to fix first, and why. *Built: SEO 1.19.1.*
- **Connecting Keyword Planner is decided by plain code; the agent only reports what it sees.** The account the owner
  chose is kept until it's connected. **Why:** the agent shared the decision, lost the owner's "yes" and asked the
  same question in a loop. *Built: SEO 1.19.0.*

## 2026-12-12

- **Chrome or Edge: the owner picks one browser in setup, and everything runs in it** (Claude in Chrome, FlashForward's
  own browser, the debug browser, slides). Claude in Chrome is switched off in the other one, so Flash never works
  there. **Why:** Edge is Chromium too (same debugging, same extension, and Claude Code links to it), and owners who
  live in Edge shouldn't need Chrome. *Built: app 1.16.0.*
- **No "Sign in with Google" for Search Console for now.** Search Console stays connected by a service account key
  or read in the owner's Chrome. **Why:** one-click sign-in needs FlashForward's own Google OAuth client (a Google
  Cloud project, then Google's verification past 100 users); "make your own client" (OpenSEO's self-hosted way) is no
  easier than today's key. Later, if owners ask.
- **The sitemap is checked and fixed end to end, and a site without one gets one.** The audit finds pages by
  following links (not only the sitemap), checks the sitemap lists exactly the pages that should be found, that
  robots.txt points to it and that Google has read it (Search Console), and Flash drafts the fixes: a new sitemap made
  the site's own way, real last-changed dates from git, wrong pages out, missing ones in. Submitting it in Search
  Console stays the owner's. **Why:** new websites often have no sitemap, and the audit then read only the home page.
  *Built: SEO 1.18.0.*
- **The weekly Internal links task also fixes pages that are far from the home page and pages whose text links to
  few others.** **Why:** the audit flagged both, but nothing worked them (the free tools couldn't be reached from the
  home page and no task said so). *Built: SEO 1.17.1.*
- **Flash reads Google at most 10 pages an hour, from every step and business together.** A step that reaches the
  limit keeps what it read and carries on by itself when the next page is free; it isn't a failure. This replaces the
  30-minute gap between first-pass steps. **Why:** Google showed its robot check at the 26th page in about 40 minutes
  (Ranking watch's 10, then 16 of the AI answers check), right after the owner had solved it. *Built: SEO 1.17.0.*
- **The first checks are always finished in full, and a robot check waits for the owner for as long as it takes.**
  In the first plan every Google search and every AI question is read; nothing passes part-done. At a robot check (on
  Google, on ChatGPT, anywhere Flash reads), Flash keeps what it has, asks the owner with the robot task, reads
  nothing more from that site until it's solved, and then carries on where it stopped (only what's left). No time
  limit, no "write it anyway" after some days, no "Your first plan is stuck" for it, and ChatGPT's robot task can't be
  discarded any more. After the first plan the weekly checks carry on the same way once it's solved. **Why:** the
  owner wants the first report on complete data; on 12 Dec it ran on 1 of 10 rankings, and the AI answers check
  stopped at 8 of 15. *Built: SEO 1.17.0.*
- **The first report is written again now that Google was read in full, as a new report next to the first.** The
  first report stays in Research as it was. The Game plan keeps every task it has, in its order and times (some are
  already being worked on); the new report only adds tasks the fuller data shows that the plan doesn't have.
  **Why:** the first report ran on 1 of 10 rankings, no Google AI answers and 1 competitor brief. Writing it over
  would have lost the first one and added its tasks a second time. *Built: SEO 1.16.5 (`first_report` with
  `again`).*
- **A robot check is solved on the page Google actually refused, not on a fixed search.** **Why:** Google let "what
  is seo" through while it refused the business's own searches, so the window showed no check, "I've solved it"
  passed, and the Ranking watch was refused again three times. *Built: SEO 1.16.4.*
- **A task that comes back after it was closed starts a new chat; the old chat stays as history.** It begins with
  when it came back and when it was last closed. The old chat stays the task's chat when it's the same piece of work:
  the task never closed, you reopened it yourself (Bring back), an undo, or Flash bringing back a "done, I'll confirm
  it later" the same day. **Why:** the robot check task came back the next day and opened the finished chat that
  ended "The task is closed". *Built: app 1.15.1, SEO 1.16.3.*
- ~~**In the first plan, a step that got less than half its Google data fails instead of passing as done.** The Ranking
  watch fails when Google gave fewer than half the target searches; the AI answers check fails when Google or ChatGPT
  refused it (a robot check, a rate limit, a login wall) before half the questions. What was read is kept, and the
  step finishes the rest by itself once the cause is fixed (for a robot check, once you solve it and its task closes).
  A site that was only slow doesn't fail it. **Why:** on 11–12 Dec the Ranking watch read 1 of 10 searches and the
  AI check got no Google answers; both counted as done, so the competitor study made 1 brief and the first report
  came out on that thin data. *Built: SEO 1.16.2.*~~ Changed the same day (see above): not half, every one.
- **For a normal user, all of this works from the dashboard:** the robot check is a task in Ready for you, solved once
  in Debug Chrome, and the steps run again by themselves. Nothing needs the terminal.

## 2026-12-11

- **When Google refuses Debug Chrome ("403 Forbidden"), Flash never saves it as a result: it gives Google a 2-hour
  break and carries on by itself, without a task.** It also reuses a search it read in the last few hours instead of
  asking Google again, and ~~leaves 30 minutes between two first-pass steps that read Google~~ (2026-12-12: replaced
  by at most 10 Google pages an hour). Only if the same step is
  refused 3 times in a day does "Your first plan is stuck" ask you. **Why:** the ranking watch read 10 searches right
  after "Google results" read 10, Google refused, and Flash saved "not in the top 20" for every one. The 7 wrong rows
  were deleted with the owner's yes. *Built: SEO 1.16.1.*
- **The SEO first pass waits until everything it reads is connected.** Only the site audit starts as soon as the
  website is connected; the rest waits for Chrome, Debug Chrome, your goals, Search Console and Keyword Planner, and
  the Game plan says "Waiting for you: …". **Why:** step 2 (Search Console) ran before Search Console was connected,
  failed, and then waited until the next morning even after the owner connected it; and research ran without the
  market set. This replaces "get it done yourself first" for the first pass only. *Built: SEO 1.16.0.*
- **A failed first-pass step asks you at once, with one task: "Your first plan is stuck".** It says what failed and
  why, with Try again; Flash first tries once more by itself 5 minutes later. No second task when one already asks
  about the cause (Chrome, Google sign-in, a robot check); none when you stopped the step; it closes by itself once
  the steps work. **Why:** the first pass decides the Game plan, so waiting 3 days for a "keeps failing" task was too
  late. *Built: SEO 1.16.0.*
- **A failed step runs again as soon as its cause is fixed**, not the next morning: a check that passed or a task that
  closed after the failure starts it again; any Search Console read that worked counts for step 2. **Why:** the
  owner's Search Console read worked at 12:43 but step 2 still said "Trying again tomorrow". *Built: SEO 1.16.0.*
- **The first pass doesn't wait for the daily limit** (its runs still count) and doesn't run in quiet hours; a waiting
  step says why. **Why:** the first pass takes about 9 agent runs plus setup's, and the default limit is 10, so a new
  owner's plan would have stopped halfway with no reason given. *Built: SEO 1.16.0.*
- **No step of the first pass passes empty.** Ranking watch starts Debug Chrome itself, and it and the AI answers check
  fail with why when they read nothing. **Why:** the first report was written without competitor data when Debug
  Chrome happened to be closed. *Built: SEO 1.16.0.*
- **Search Console connects in Chrome or by key; uploading a ZIP is removed.** A Google sign-in comes later as the
  third way. **Why:** the owner doesn't allow it; the upload also couldn't give the indexing report, so the first
  report could never come. *Built: SEO 1.16.0.*
- **Flash closes every Chrome tab and window it opened when the job ends, unless a task asks you to look at that
  tab.** Done, failed or stopped by you: closed. Kept open only when Flash raises a task in Ready for you about it
  (Keyword Planner waiting for you to pick your Google Ads account, a Google sign-in, a robot check); it closes once
  that task closes. Only tabs Flash opened in that job, never yours. FlashForward's own code decides, not Claude.
  **Why:** a failed or stopped job's tab is clutter unless Flash wants you to see it, and then it says so with a task.
  *How FlashForward closes them in the owner's own Chrome: not decided yet.*
- ~~**Flash closes the Chrome tabs and windows it opened, but only when the job is finished.** A job that isn't
  finished (it stopped, failed, or left a tab for you to act in, like Keyword Planner waiting for you to pick your
  Google Ads account) leaves its tabs open; a tab waiting for you closes once that step is done. Everywhere Flash
  works in Chrome. **Why:** onboarding's Search Console check left its Claude in Chrome tab group open after it was
  done; but closing a tab while something is still unfinished would lose what the owner needs to see or do.~~
  Changed the same day: see above.
- **Several Search Console sites: Flash lists them and you pick yours; a bigger property is allowed.** When no
  property is exactly the website, Flash shows the sites your accounts have. The whole domain (acme.com for
  blog.acme.com) can be picked: Flash keeps only your site's pages and says the totals cover the whole domain.
  **Why:** before, Flash only said "can't see it" and refused a whole-domain property. *Built: SEO 1.12.0.*
- **Signed out of Google: Flash says which account to sign in with and gives a Sign in to Google button; you sign in,
  Flash never does.** Covers never signed in, signed out later, and the remembered account removed. A job that hits it
  later raises a Ready for you task that closes by itself once Google works. **Why:** the old message pointed at a
  button that didn't exist, and named the wrong Chrome for Claude Code users. *Built: SEO 1.11.0.*
- **Every decision is written here from now on**, in the same change as the work (rule in AGENTS.md → Rules).
  **Why:** decisions were split across private notes, PLAN files and chats; the team couldn't see them all.
- **Search Console: Flash tries each signed-in Google account and remembers the one that works.** Links carry the
  account (`authuser`). When none has the site, Flash names the accounts it tried. It never signs in for you.
  **Why:** the owner had two Google logins in the same Chrome profile; Google opened the first one, which had no
  access, and Flash's advice ("switch accounts", "wrong Chrome profile") was a guess. *Built: SEO 1.10.0, app 1.12.1
  (not committed yet).*
- **Pick the website folder with the Mac's own "Choose a folder" window**, not by typing a path. *Built: app 1.11.0.*
- **A Chrome problem is a task in Ready for you.** "Connect Chrome so Flash can work in it" if you put it off, "Chrome
  stopped working for Flash" if it breaks later. Both close by themselves once Chrome works. **Why:** "Set up later"
  left Chrome jobs blocked forever with no way back. *Built: app 1.12.0.*

## 2026-12-10

- **Background work stays hidden.** FlashForward's Chrome windows come to the front only when the owner must act (a
  robot check, a Google sign-in), even if minimised. **Why:** "Open the window" opened nothing visible; and Chrome
  starting by itself jumped in front of what the owner was doing. *Built: app 1.10.0.*
- **Only FlashForward's own Chrome** is used, never another copy's on the same port. *Built: app 1.10.0.*
- **Mac only** for now. No Windows work.
- ~~**Chrome only, no Edge.** Edge is detected on the first screen, with "Open FlashForward in Chrome" if Chrome is
  installed. Edge support only if customers ask. **Why:** a customer on Edge without Chrome got empty errors at every
  step. *Built: app 1.10.0.*~~ Changed 2026-12-12: Chrome or Edge, one for everything.
- **Onboarding: every way it can fail is caught, explained (why + what to do), and fixed by Flash or walked through
  with the owner.** Built in 7 phases: 1 reasons kept, 2 safety net, 3 Chrome chain + Edge, 4 Chrome tasks,
  5 Search Console, 6 Keyword Planner, 7 start-up (Node, port, database, agent CLI). **Why:** a customer got stuck at
  Chrome, then Claude in Chrome, then sign-in, with errors that never said what to do.
  *Built: phases 1–4 app 1.8–1.12, phase 5 SEO 1.10–1.13, phase 6 SEO 1.14.0, phase 7 app 1.13.0; the extra failure
  points (wrong Chrome profile or extension off, Save as, Google refusing sign-in, Planner ranges, unreadable website)
  app 1.14.0 / SEO 1.15.0. Left: the combined real check, together.*
- **An error no one recognises still has a way out:** "Ask Flash about this", a support report (keys and emails
  removed, the owner decides whether to send it) and `ff doctor`. Errors are kept for the next release.
  *Built: app 1.9.0.*
- **Search Console help covers every case:** never set up, set up but signed out, wrong Google account, several sites
  in one account (owner picks), new site with no data yet.
  *Built: wrong account SEO 1.10.0, signed out 1.11.0, several sites 1.12.0, no data yet 1.13.0.*
- **Keyword Planner: a step-by-step checklist** (and a video if the owner gives one) to make a Google Ads account.
  Google asks for a card even though nothing is charged; that step is the owner's. **Flash never types card details.**
  *Built: SEO 1.14.0 (Flash recognises no Ads account, the payment page and a suspended account; the card shows
  the checklist). No video yet: one can go on the card when the owner records it.*
- **Real end-to-end Chrome checks are done together at the end**, not after every phase.
- **Robot checks: free sources only for now; Flash asks the owner to solve it.** When Google or ChatGPT asks "are you
  a robot?", Flash opens debug Chrome in front and asks for help; a job that gets stuck later raises a task.
  Paid sources (DataForSEO, treg) as an option come later. Flash never solves CAPTCHAs itself. *Built: SEO 1.7.0.*
- **Flash does only what you said yes to.** After "look into it" or "change it", a new draft is made at once (it comes
  back for your OK anyway); anything extra (skip a day, drop an idea, save a fact) is asked first: "I'd also like to:
  … OK?". Not done with an Undo. *Built: app 1.7.0.*
- **This is THE method for every module**, written in AGENTS.md → How Ready for you works, with a test that fails if
  a module acts on typed words. *Built: app 1.7.0.*
- **Later:** one central place to give Flash any new task to go and do (not tied to an item). Not built yet.
- **"It's done" is checked.** A task with a check button is strict: typing "done" runs the same check, no "close it
  anyway". A task without one: Flash checks where it can, and the owner may close it anyway. Checks that cost an agent
  run happen only when the owner says it's done. *Built: app 1.6.0.*

## 2026-12-09

- **Pushback goes to Flash and comes back.** "Look into it", "make it shorter": the item waits under **With Flash**,
  then comes back with what Flash found. An approval comes back as the report itself (no separate update); a task comes
  back with its report in Updates from Flash and in the chat. **Why:** the owner leaves the chat and needs to see the
  answer in Ready for you. *Built: app 1.5.0.*
- **Flash always says what it will do, and nothing runs before yes.** Typing, not buttons: Flash works out what you
  meant (save an answer, research, change, ask more, mark done, reschedule, discard with the reason) and proposes it.
  Answering a question needs no yes; doing does. A chip or button on the card is the yes. Replaces an earlier "do it
  now with Undo" idea. **Why:** a "Save this answer" chip was sent into a changes job, so answers couldn't be saved.
  *Built: app 1.4.0.*
- **Ready for you is global** (every module, not just SEO), with three kinds: **Do with me** (owner acts, Flash checks
  and closes it), **Tell me** (Flash asks, owner confirms), **Your OK** (approve, or push back in words).
- **Later and Discard** on every item, except essentials (business profile, choosing the agent CLI, connectors a tool
  can't run without), which can't be discarded.
- **The global "armed" Ask-for-changes / Research mode is removed**; buttons live on each item's card.
- **This work happens in `flashforward main` only**, not the other copy in `~/Desktop/flashforward`.
