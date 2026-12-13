# Social posts changelog

This module's own versions (`version` in [module.ts](module.ts)). The major always matches FlashForward's; bump the
patch for fixes and tuning (a better skill, a UI fix), the minor for something new (a style, a step, a screen).
How versions work: [AGENTS.md → Versions](../../AGENTS.md#versions) and [RELEASING.md](../../RELEASING.md).

## 1.3.2 (2026-12-12)

Needs app 1.16.0. Slides and previews are drawn in the owner's browser, Chrome or Edge: "can't draw" says which one is
missing (`noRenderMessage` from src/media.ts) instead of always "Google Chrome".

## 1.3.1 (2026-12-11)

- **Merged from main (was 1.2.1 there):** the second music search in the **Create a post** modal works: it reads the
  live `#soc-cr-mus-q` input, searches on Enter, ignores out-of-order answers, stops stale preview audio, shows mood
  chips, and shows loading, error and no-result states.

## 1.3.0 (2026-12-10)

- **Flash asks before skipping a day or dropping an idea** (owner's call, 2026-12-10, with app 1.7.0): after you ask for
  changes, REMAKE (a new version, back for your OK) still happens at once; SKIP_DAY and DROP_IDEA are offered first
  ("I'd also like to: no post on Tuesday. OK?"), `socialDrafts`. On an older app they happen at once, as before.

## 1.2.0 (2026-12-07)

- **Instagram Audio API music for Reels:** `write_post` picks a mood-matched commercial-safe track via `/ig_audio` and mixes it straight into the MP4 with `ffmpeg` (`mixReelAudio` / `bakeReelAudio`, cached under `data/music-cache/`), **Ready for you** adds a **Change music…** picker (plus **Swap clip…** for clip Reels), and `publishReel` guarantees the track is mixed into the uploaded Reel video.
- **Style intent & Plan Reels target:** Added `style` on `social_slots` and `ideas` (`Auto`, `Any Reel`, `Any image post`, or a pinned style) and optional weekly `reelsTarget` in Plan.
- **Create post workflow & today posting:** Added a dedicated **Create post** modal (pick saved ideas, write your own, or ask Flash for 3 ideas via `suggest_ideas`; choose style and Reel music; publish today or on a custom `source = 'you'` slot independent of weekly `perWeek` caps), moved **Ask Flash now** to the top of Overview, and allowed `today` in `addSlot`.
- **Review & editing UX:** Made **Edit post** prominent in Review and `ReadyDrawer`, disabled Approve/Discard/Edit actions while editing or redrawing (`busy` lock), added a **Slide text size** (`75%`–`150%` `textScale`) control in edit mode, preserved scroll position on modal updates, and added a loading indicator on **Take back**.

## 1.1.1 (2026-12-05)

- **Calendar posts navigation:** a day with more than one post now has previous/next buttons in its month tile, and a post's drawer has previous/next buttons (with a position count) to step through that day's posts.

## 1.1.0 (2026-12-05)

- **UGC hook Reel style & R2 clip library (`ugc-clip`):** Added `ugc-hook-reel` ("UGC hook") backed by an on-demand R2-hosted UGC clip library (`modules/social/ugc/index.json` + local `cache/`), full-bleed 9:16 transparent overlay compositing in `lib/reel.ts` (`renderOverlayClip()`) with plain white outlined/shadowed hook text, and `followUp` style preservation + usable-style awareness so Flash edits keep or select `ugc-hook-reel` reliably.

## 1.0.0 (2026-12-04)

The first open-source release, for FlashForward `1.0.0`.

- **Weekly loop & Plan:** Overview with the 8-stage weekly loop (Research → Plan → Ideas → Make → You approve → Post →
  Measure → Learn), customizable weekly Plan (purposes, endings, posting days and times, up to 2 posts/day), and
  4-week calendar (`social_slots`).
- **Research, Ideas & Competitor study:** Weekly research findings (`social_notes`), daily idea generation citing
  findings, competitor Instagram post analysis in Chrome, and reusable lessons + your rules (`lessons.md`).
- **Post & Reel making:** Page, designed, and ad-picture styles in `styles/`, brand kit on Styles tab, Chrome slide
  rendering, AI images (Gemini / OpenRouter) + product photos, Slideshow Reels & meme reaction clips via `ffmpeg`, and
  Flash's visual check before Ready for you.
- **Publishing, safety & Results:** Official Instagram API publishing (carousel, single image, resumable Reels upload),
  quick-lane scheduling, 2-hour missed-post grace window & quiet-hours protection, `publishId` + `plan()` healing so
  stopped/rescheduled posts never get stuck, weekly token refresh, 48h/7d insights measurement, and weekly learning
  nudges.
- **Team-only debug previews:** Example videos for coming styles load only when `FF_DEBUG=1` is set.
