# FlashForward

**Move your business years ahead with AI agents.** FlashForward runs a team of agents on your own computer: social
posts, SEO and more, every day, with the agent you already use (Claude Code, Codex, Antigravity). Free to run, open
source, and nothing goes out until you approve it.

FlashForward is free and runs on the AI subscription you already pay for.

Open source under the [AGPL-3.0](LICENSE). Contributions welcome: see [CONTRIBUTING.md](CONTRIBUTING.md).

## Start

```bash
npm install
npm start          # http://localhost:4390 (the first start creates the database, about 10 s)
```

You need Node 22.18 or newer and one agent CLI, logged in: [Claude Code](https://code.claude.com), Codex or
Antigravity. Google Chrome draws the posts and is the browser Flash works in, and
[ffmpeg](https://ffmpeg.org) makes Reels (optional: `brew install ffmpeg` on a Mac; without it Flash makes posts only).
There's nothing else to install:
FlashForward runs its own Postgres in `data/postgres`. To use your own Postgres instead, set `DATABASE_URL` in `.env`
(see `.env.example`).

Open the dashboard: it asks which agent CLI to use and checks it works, then sets up FlashForward's own Chrome (or
later). Add your business by name; Flash asks for the website, reads it with your agent, asks about what it couldn't
find, and builds Your business, then searches the web for your competitors. You can add more businesses from the switcher at the top of the
sidebar.

Or open this folder in Claude Code or Codex and say "set up FlashForward". `AGENTS.md` tells your agent how.

## How it works

One process: the dashboard, its API, and a heartbeat that runs each tool's steps when they're due. Thinking steps start
your agent CLI as a subprocess. State is kept in Postgres and what Flash writes (reports, research, post images) in
`data/businesses/<id>/`, so closing the laptop or restarting loses nothing.

```
npm run ff -- status     what's waiting, what ran
npm run ff -- help       every command
```

## Developing

```bash
npm run dev                      # the server on :4390 (restarts on change) + the dashboard on http://localhost:4391 (Next.js, live reload)
npm run build                    # build the dashboard into frontend/out (npm start does it when something changed)
npm run check                    # type-check the server and the dashboard
npm test                         # the loop's and approvals' checks, on a throwaway database
npm run eval:ready               # does Flash understand what you type in Ready for you? (uses your agent's subscription)
npm run versions                 # did each changed module (and the core) bump its version?
npm run migration -- add-thing   # new SQL migration in migrations/
```

Working on the dashboard: [AGENTS.md → Working on the dashboard](AGENTS.md#working-on-the-dashboard). Building a tool
(module): [AGENTS.md → Building a module](AGENTS.md#building-a-module). Versions, releases, migrations,
upgrading and rolling back: [RELEASING.md](RELEASING.md). What's done and who builds what
next: [PLAN.md](PLAN.md).

Credits: the post-writing skills take ideas from [FavStash's AI video editing skills](https://github.com/alisadiq-ai/favstash-ai-video-editing-skills) (Apache-2.0).

## Your responsibility

FlashForward works for you: it drives your Chrome, uses your agent CLI and posts to your accounts. Using it, you're
responsible for:

- **the platforms' rules.** Follow the terms of every site Flash posts to or works in (Instagram, LinkedIn, Google,
  directories). Automating some platforms can get an account limited or banned.
- **your agent provider's terms** (Claude Code, Codex, Antigravity) and any API costs your runs use.
- **what you approve.** Flash drafts; you decide. Check facts, claims and that you have the rights to every image,
  clip and piece of music in a post.
- **your data and your customers' data** on your machine.

Nothing is published without your approval. That rule is part of the design; please keep it in forks.

## Usage we see

To make FlashForward better, it shares a few facts with the FlashForward team: your business's name, website and time
zone, which tools are on, counts like posts made and approved, versions and setup steps. Never your posts, chats, keys
or emails. It's on by default; the first screen says so, and it turns off in Settings → Help improve FlashForward,
with `npm run ff -- telemetry off`, or with `FLASHFORWARD_TELEMETRY=0`. Every field: [TELEMETRY.md](TELEMETRY.md).
Running a fork for others? Change the key in `src/telemetry.ts` to your own, or remove it.

## License

Copyright © 2025–2026 the FlashForward maintainers.

FlashForward is free software under the [GNU Affero General Public License v3.0 only](LICENSE). If you run a modified
version as a service for others, the AGPL asks you to offer them its source. It comes **without any warranty**, to the
extent the law allows (sections 15 and 16 of the licence).

The names FlashForward and Flash, and the logos, are not covered by the licence: see [TRADEMARKS.md](TRADEMARKS.md).
Security reports: [SECURITY.md](SECURITY.md). Code of conduct: [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
