# Decisions

Every decision the owner made, newest first: what was decided, and why. One short entry each. When a decision
changes, add the new one on top and strike the old one (~~like this~~) with a pointer to the new date; never delete.
Older decisions (before 2026-12-09) are in `GAMEPLAN.md`, `PLAN.md` and `modules/seo/PLAN.md` → Decided.

How to add one: date, the decision in plain words, **Why**, and where it's built (version) if it is.

## 2026-12-11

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
- **Chrome only, no Edge.** Edge is detected on the first screen, with "Open FlashForward in Chrome" if Chrome is
  installed. Edge support only if customers ask. **Why:** a customer on Edge without Chrome got empty errors at every
  step. *Built: app 1.10.0.*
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
