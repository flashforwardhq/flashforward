# Usage FlashForward shares

FlashForward is free and open source, so we can't see how it's used unless it tells us. To make it better, it
sends a few facts about each install to the FlashForward team. It's **on by default**, the first screen says so, and
it turns off with one switch. This page lists every field that leaves your computer. The code is
[`src/telemetry.ts`](src/telemetry.ts).

## Turn it off

Any one of these:
- the switch in **Settings → Help improve FlashForward**, or "Turn off" on the first screen
- `npm run ff -- telemetry off` (`npm run ff -- telemetry` shows whether it's on)
- `FLASHFORWARD_TELEMETRY=0` in the environment (for that run)

It's also off while the tests run and on CI. Turning it off sends one last `telemetry_off` event (so we know how many
people say no) and nothing after that.

## What's sent

Events go to FlashForward's own [PostHog](https://posthog.com) project (`us.i.posthog.com`), used for nothing else. Each carries a random install id (made on the first
start and kept in your database), the app's version and `app_surface: flashforward`. PostHog's location lookup from
your IP address is turned off for every event. Where you are comes from the time zone you chose.

| Event | When | What it carries |
|---|---|---|
| `app_started` | FlashForward starts | OS and its version, CPU type, Node version, agent CLI and its version, Chrome or Edge, whether Chrome is connected, each module's version, whether it's `npm run dev` or `FF_DEBUG=1` (the team's own machines) |
| `daily_active` | once a day while it runs | the same as `app_started`, plus how many businesses and their names and websites |
| `agent_chosen` | you pick or reconnect the agent CLI | which one, its version, the model you picked |
| `chrome_setup` | you connect Chrome or put it off | which agent, `connected` or `skipped` |
| `business_added` | you add a business | whether it has a website |
| `profile_done` | you confirm the business profile | how many facts it has (a number) |
| `item_created` | Flash makes a new post or fix for you to approve | the tool, the kind, and for a post its style, format and purpose (e.g. `list`, `carousel`, `connect`) |
| `item_approved`, `item_discarded`, `item_posted_by_owner` | you approve or discard it, or say you posted it yourself | the tool, the kind, whether you gave a reason (yes/no) |
| `item_posted`, `item_post_failed` | an approved post goes out, or fails to | nothing more |
| `problem` | an error FlashForward couldn't explain (once a week per error) | where it happened and its code (e.g. `Chrome check`, `no_extension`), never the message |
| `telemetry_off`, `telemetry_on` | you turn sharing off or back on | nothing more |

Once a day, and when you add a business or confirm its profile, each business's details are updated (a PostHog
"group"): **its name, website, one-line description** (the one Flash wrote from your site), **time zone**, work level
(light, normal, busy), which tools are on, whether it's paused, the day it was added, and counts of the work Flash
made: made, approved, posted, discarded.

## What's never sent

What your posts, captions, pages or fixes say; the facts in Your business; competitors; your chats with Flash; your
comments and reasons; files and pictures; error messages; emails, keys, tokens and passwords; your IP-based location.

## Why

So we can see whether people get through setup, where they get stuck, which tools and post styles get approved, and
what kinds of businesses use FlashForward. We use it only to improve FlashForward, and we don't sell it.
