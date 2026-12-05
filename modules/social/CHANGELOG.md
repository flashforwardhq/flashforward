# Social posts changelog

This module's own versions (`version` in [module.ts](module.ts)). The major always matches FlashForward's; bump the
patch for fixes and tuning (a better skill, a UI fix), the minor for something new (a style, a step, a screen).
How versions work: [AGENTS.md → Versions](../../AGENTS.md#versions) and [RELEASING.md](../../RELEASING.md).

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
