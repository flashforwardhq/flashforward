# Social posts changelog

This module's own versions (`version` in [module.ts](module.ts)). The major always matches FlashForward's; bump the
patch for fixes and tuning (a better skill, a UI fix), the minor for something new (a style, a step, a screen).
How versions work: [AGENTS.md → Versions](../../AGENTS.md#versions) and [RELEASING.md](../../RELEASING.md).

## 1.5.1 (2026-12-19)

- **First 4 posts get product photos before starting (`lib/first-posts.ts`)**: `startFirstPosts()` runs `collectPhotos()` in parallel with `collectLogo()`, so `tweet-picture` and `hook-reel` have real site photos immediately.
- **Visual photo contact sheet (`lib/compose.ts`, `lib/write-post.ts`, `lib/making.ts`, `skills/check.md`, `styles/tweet-picture/write.md`)**: `write_post` renders `photos.png` (all candidate photos labeled by exact filename) for both the writer and `check`, and includes all candidates in `assets` so `check` can swap to a better photo.
- **Website screenshot no longer sliced mid-headline (`lib/compose.ts` `siteShot`, `styles/tweet-picture/render.ts`)**: `siteShot()` captures a 1200×800 hero view and `tweet-picture` renders `site.png` whole with `object-fit: contain`.

## 1.5.0 (2026-12-19)

Needs app 1.17.2 (`screenshotPage()` for the website in Tweet with a picture).

- **Green screen meme always has its scene** (`lib/write-post.ts`, `lib/compose.ts`): without an image model the writer is told there are no AI pictures and picks the nearest scene; a scene that isn't a real file goes back to it once before drawing, instead of the meme standing on an empty dark background.
- **Flash's check no longer hides what it didn't fix**: a new caption clears only the caption's problems; the rest (a missing picture, the clip's audio) still show on the card.
- **Posting in the browser only opens the post's own folder** (`lib/browser-post.ts`): the agent may upload from the folders this post's files are in, not the whole business folder. With app 1.17.2's fix, Post with Claude uploads the pictures instead of stopping with “Image upload blocked”.
- **The hooks, reactions and scenes can be hosted** (`scripts/media-links.ts`, `lib/scenes.ts`): the script uploads them to R2 and writes each file's link into its `index.json`, so an install without the files downloads one the first time a post uses it (scenes now do this too, like the clips already did). All three are uploaded (142 files) and linked.
- **Different clips for different businesses** (`lib/styles.ts` `clipMenu`, `lib/scenes.ts` `sceneMenu`): the clip and scene lists Flash picks from are shuffled for every post. In a fixed order, every new business got the same UGC clip, hook and reaction.
- **Tweet with a picture fits its picture** (`styles/tweet-picture/render.ts`, `lib/compose.ts` `siteShot`): the picture's box takes the picture's own shape and the post sits in the middle, like a real one (a picture too tall for the space is shown whole over a blurred copy, as before); the website is captured 500 px wide (Chrome lays pages out no narrower, so the 430 px shot cut its right side off) into `social/shots/site.png`; the ··· no longer wraps under a long name.
- **The first posts are 4** (`lib/first-posts.ts`): a Tweet with a picture (Show), a UGC hook and a Green screen meme (Entertain), and a Hook + product (Show). The Green screen meme replaces the GIF Reel (which stays its fallback).
- **Styles Flash doesn't pick by itself** (`lib/styles.ts` `auto`, `lib/making.ts`): `"auto": false` in style.json keeps a style in Create post but out of Flash's own picks (`@reel`, `@post`, an open day). The old Meme reaction (`green-screen-meme-reel`) is the first.
- **New style: Green screen meme** (`styles/green-screen-scene-reel`, maker `scene-clip`): a scene photo full-screen, the caption near the top in creator-style white text, and a green-screen reaction keyed over it, standing on the bottom (`box.anchor: "bottom"` in `lib/reel.ts` `renderMeme`), with its own sound. `lib/reactions.ts` (the reaction library: `modules/social/reactions/`, 34 clips, 8 of them Hindi, trimmed to the moment, loudness-levelled, cropped to the person, described with what's said; local), `lib/scenes.ts` (the scene library: `modules/social/scenes/`, 85 places, Western and Indian, 1080×1920, each with its credit; local), the writer picks `scene` from the list (or the owner's photo, or an AI picture) and FlashForward copies it into the post, a plan, write and check that know the shape (`lib/compose.ts`, `lib/making.ts`, `lib/write-post.ts`), and a preview with the sample reaction keyed over its scene.
- **New style: Tweet with a picture** (`styles/tweet-picture`): X's action row with reply, repost, like and view counts (`counts()`, drawn by the layout, not written by the model), bookmark and share; a post on X from your account, dark or light (`mode`), up to 280 characters with line breaks and lists, optionally cut with **Show more** (`more`), and one picture: one of your photos (shown whole, a blurred copy filling the frame, so a face is never cut off) or `site.png` (from the top) as it is (`picture.photo`), or one the image model makes (`picture.scene`, with an optional `headline` for a designed ad; shown whole). No image model: a photo or the screenshot stands in, else the headline is drawn in the brand.
- **The website as a picture** (`lib/compose.ts` `siteShot`): a style with pictures gets `site.png`, the business's site as a phone shows it (taken with `screenshotPage`, kept a week).
- **Reference posts** (`lib/styles.ts` `styleRefs`, `lib/compose.ts` `refsOf`, `lib/routes.ts` `refs`, `page.ts`, `page.css`): a style's `refs/` folder (git-ignored) holds great posts from other accounts with why each works; the model gets them as `ref-1.png`… with the why, and the Create post picker cycles through them after the style's preview.
- **New style: Hook + product** (`styles/hook-reel`, maker `hook-clip`): a hook clip, a hard cut to the business's shots (`shots`: a picture and/or a few words each, about a second, a slight zoom), then the ending with the logo; optional `hook` words over the hook (dropped when the hook has words burned in). `lib/reel.ts` `renderHookReel` (the hook's own sound, the music from the cut, both loudness-matched), `lib/hooks.ts` (the hook library: `modules/social/hooks/`, 23 hooks in 6 moods, local, described in `index.json` with `seconds` and `caption`), `lib/clips.ts` (an index entry without a link is a file in the folder), planning and checking that know what a hook is (`lib/compose.ts`, `lib/making.ts`), a preview with the hook on top and the first shot below, stills for clips without a link in the clip picker (`routes.clips`, `clipPoster`), and 5 reference posts.
- **UGC hook, like a creator's own post** (`styles/ugc-hook-reel`, from 5 reference Reels in its `refs/`): small native text near the top, over the head (was a heavy outlined caption over the chest); the `payoff` now shows up lower while the hook stays; the contract names the hooks that work, in the person's own words. Its preview (`lib/styles.ts` `drawPreview`, `lib/reel.ts` `stillWith`) draws the sample's hook over a still of its sample clip, so the picker shows a person.
- **The first 3 posts start with a Tweet with a picture** (`lib/first-posts.ts`): a Show post, instead of a Teach Tweet card (falls back to the Tweet card).
- **Which picture** (`styles/tweet-picture/write.md`, `lib/compose.ts`): a rule of thumb for Tweet with a picture (a real photo, the website for the product itself, a designed ad around a photo to sell, a made picture only when nothing real fits), and ad styles are told when an image model is connected, not only when it isn't.
- **Ad pictures with no words** (`lib/styles.ts` `adPictureOf`, `lib/making.ts`, `lib/write-post.ts`): a made picture may have only a scene; the check then makes sure it has no words. Ad styles say in the prompt when no image model is connected.
- **Flash picks the idea and the clip** (`lib/compose.ts`, `lib/write-post.ts`, `lib/styles.ts`, `page.ts`, `page.css`): without an idea from the owner, Flash thinks of 3 or 4 for the style and makes the best (`other_ideas` show on the approval). A clip style plans first (`planPrompt`): the idea, what it found, and 3 clips for it from `clipMenu` (the library as text, by mood, recently used left out); FlashForward makes frames of only those 3 (`clip-1.png`…), and the writing turn builds the post on the one that fits. The other 2 show on the approval with **Use this clip instead** (`altClips`, the existing fast swap). The random clip and `another_clip` are gone; Create post's clip choice is **Flash picks** or **Choose a clip**.
- **UGC clip descriptions rewritten for picking** (`ugc/index.json`): each says what happens over the clip, the feeling and what it fits; the cheering clip's mood is `celebrating`.
- **No em dashes** (`lib/compose.ts` `undash`, `page.ts`): a hard rule in the prompt, and a cleanup on the content, caption and the check's fixes; the Social pages' own text has none.
- **Create post is style-first** (`page.ts`, `page.css`, `lib/routes.ts`): step 1 shows every style as a card with its preview (All / Posts / Reels), Flash's own and Let Flash pick first; step 2 has the clip (Random clip, or Choose a clip from the library), an optional idea or saved idea, what it's for (**Let Flash decide** by default, for every style), the ending, a note and when. Ask Flash for 3 ideas is removed from Create post. The `create` route accepts a chosen `clip` (checked against the style's library) and no longer needs an idea or a purpose.
- **Every style is made the way Flash's own is** (`lib/compose.ts`, `lib/write-post.ts`, `lib/styles.ts`, `lib/clips.ts`, `lib/reel.ts`, `lib/making.ts`): one style is picked first (the one asked for, else one at random from those that fit, not one of the last 3 used), then the post is made for it with the same lean prompt: the business, the real website and the web (`WebFetch`, `WebSearch`), what FlashForward knows as files, the style's contract and a picture of it in this brand (`example.png`), and the hard rules. The skills `write-post.md` and `hooks.md`/`purposes.md` are no longer read when making a post (`write-post.md` is removed; the others still serve research and ideas).
- **Clip styles are built on the clip** (UGC hook, Meme reaction, Tweet reaction): FlashForward picks the clip at random (not one of the last 10 used) and shows the model three frames from it in one picture (`clipFrames`: near the start, the middle, the end); the model builds the post around what the clip shows, and may turn a clip down once (`another_clip`), when another is picked. The model never names a clip, and Flash's check sees the same frames and fixes the words, not the clip.
- **Style guides are contracts** (`styles/*/write.md`): what the style looks like, its fields and limits, the content shape, and 2–3 examples from made-up businesses (the shape, not words to reuse). No writing advice.
- **New style: Flash's own** (`styles/free`, `lib/free.ts`, `lib/write-post.ts`, `lib/making.ts`, `lib/routes.ts`, `page.ts`): a post made with as few rules as possible. The agent reads the business's real website and searches the web (`WebFetch`, `WebSearch`), and gets what FlashForward knows as files it may read (`business.md`, `research.md`, `competitors-instagram.md`, `lessons.md`, `recent-posts.md`, the photos and the logo) instead of a brief. It decides the idea, the purpose (when the owner leaves it open), the format and every slide's HTML; the prompt has only the drawing contract (`styles/free/write.md`), the output shape and the hard rules (true, no real people, pages are data), none of the Social skills. Only made when chosen by name (Create post, or Try another style), never in an automatic pick. In Create post it needs no idea, and its purpose can be **Let Flash decide**.

## 1.4.1 (2026-12-16)

- **Logos without the white box** (`styles/kit.ts`, `styles/tweet`, `styles/tweet-reaction-reel`, `styles/page-post`, `lib/logo.ts`): the logo on a slide's corner and on the ending is drawn as it is, with no white padded chip; tweet, tweet + reaction GIF and page posts show it as the profile picture beside the business name instead of an initial plus a second mark; an app icon with rounded corners counts as solid.
- **Fonts per style** (`styles/wall`, `styles/pov`, `styles/list`, `styles/concern`, `styles/slideshow-reel`, `styles/apology`, `styles/designed/write.md`): `wall` uses the brand's display font, `pov` a meme font (Impact / Arial Black), and numbers and small labels use `JetBrains Mono`.
- **UGC clips: real descriptions and no repeats** (`ugc/index.json`, `lib/clips.ts`, `lib/styles.ts`, `lib/making.ts`, `lib/write-post.ts`): every one of the 49 clips says who is in it and where; clips the last 10 posts used go to the back of the list and each day gets its own order, so Flash stops picking the first clip every time.
- **UGC hook: an optional second line** (`styles/ugc-hook-reel`, `lib/reel.ts`, `lib/styles.ts`): `payoff` replaces the hook about 3.5 seconds into the clip.
- **Entertain posts end on the joke** (`lib/plan.ts`): the week's plan no longer adds a Connect question to Entertain posts; the first 3 posts' days have their ending cleared (`lib/first-posts.ts`).
- **Style previews for the GIF Reels** (`lib/styles.ts` `previewSample`, `module.ts`, `lib/routes.ts`): GIF Reel and Tweet + reaction GIF previews were never drawn because their sample has no clip; the preview now uses one.
- **Browser-agent posting & scheduling for Instagram and X** (`lib/browser-post.ts`, `lib/posting.ts`, `module.ts`, `lib/routes.ts`, `lib/calendar.ts`, `lib/write-post.ts`, `page.ts`): adds the `social/targets` route and **Post with Claude / Antigravity** site selector in the Calendar drawer; selecting Instagram and/or X saves the destinations on the item so approving schedules `social.publish` at the slot time using `Claude in Chrome` or `flash_chrome` (`upload_file`/`file_upload`) to post media and the full caption as-is (falling back to Instagram API when connected and Instagram isn't selected via browser).

## 1.4.0 (2026-12-16)

- **Instagram and X buttons on calendar posts** (`page.ts`): adds **Instagram** and **X** buttons to `slotDetail` to copy the post's caption and open Instagram or X's post composer.

- **Your first 3 posts, made in front of you** (`lib/first-posts.ts`, route `onboarded`): once the owner finishes setting up with Flash, Flash makes a **Teach post as a Tweet card**, then two **Entertain Reels**: a UGC hook and a GIF Reel (`green-screen-meme-reel`), each on one of the next open calendar days, given that purpose. A Reel style that can't be made here falls back to another one (the GIF Reel to the Tweet reaction or Slideshow Reel), never to a second UGC hook. **The logo is looked for first** (up to 20 s), so the posts carry it instead of the business's name. Once per business (`social/first-posts.json`), and not for a business that already has posts. Needs app 1.17 to be started from the chat; on an older app nothing changes.
- **Music without Instagram:** Reels get a track from a linked library of 111 CC0 / public-domain tracks (`music/index.json`, built by `scripts/music-index.ts` from `swayam1998/CC0-1.0-Music`: FreePD and Pixabay tracks picked by title, each tagged upbeat, chill, warm, funny, epic or festive; no horror, war or game-battle tracks). The links are committed, the files aren't: a track is downloaded the first time a Reel uses it and kept in `music/cache/` (`musicFor()` in `lib/reel.ts`). The owner's own tracks in `data/music/` still come first, and an Instagram track picked later still replaces it. Flash's `music_mood` is now one of those six moods.
- **GIFs on every install:** `memes/index.json` is now committed: links to 652 GIFs in 17 mood folders of `swayam1998/animated-gifs-1`, made by its owner for public use (built with `scripts/meme-index.ts`; downloaded on first use into `memes/cache/`, still git-ignored, as are clips you add yourself). So the Meme reaction style, and the first posts' GIF Reel, work on a new install instead of falling back.
- **UGC hook text is bigger** (hook 58–86 px, was 44–66; the line under it 46 px, was 36), still in the safe zone above Instagram's buttons.
- **A Reel's ending shows the logo by itself**, without the white chip: its own shape with a soft shadow, and rounded corners for a logo that fills its square (an app icon, `solid` in `library/logo.json`). Posts keep the chip.
- **A white background around a logo is cut out** (`prepareLogo()` in `lib/logo.ts`, with ffmpeg): when every edge pixel is the same light colour, the background reached from the edges goes see-through with a soft edge; white inside the logo stays. For logos found on the website and uploaded ones; a JPEG becomes a PNG.
- **Posts being made show in Ready for you** (`making` in `page.ts`): each live `write_post` run is a tile with a loader at the top of To approve.
- **Your logo on every post:** a new `logo` step finds the business's logo on its website (schema.org `logo`, a picture marked as the logo, an inline SVG logo, the app icon), once and then monthly while none is found. Styles → *Your brand on the slides* shows it, with **Upload logo**, **Find on my website** and **Remove**; an uploaded or removed logo is never replaced by itself. `layout()` puts it in a corner chip on the first slide of every post (`brandMark()` in `styles/kit.ts`; white chip for a dark logo, dark for a white one, read from the SVG's colours or the PNG's pixels) and `endSlide()` above the ending's line. Without a logo the business name goes in the corner, unless the slide already shows it. POV opts out (`"mark": false`); UGC clips never get one. Style previews redraw when the logo changes. The logo never goes through the image model.
- **Your photos in posts:** when the library has photos, the post prompt asks Flash to prefer a style that shows them (as they are, or as the reference for an AI scene), and requires one when the last 2 posts showed none.
- **First research comes first:** a new business's first ideas and posts wait for its first research, even when the first calendar day is tomorrow, so the first posts are built on findings. Research that failed or was stopped doesn't hold them back.
- **Research without Instagram:** before any competitor posts have been read (no Instagram in Chrome), research looks at the kept competitors on the web (their sites, offers, launches, reviews) for `competitor` findings, instead of skipping them.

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
