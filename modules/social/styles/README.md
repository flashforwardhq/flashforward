# Styles

How a post looks. Every post has a **purpose** (what it's for), an **idea** that serves it, and a **style** that
carries the idea. FlashForward picks the style first (the one asked for, else one at random from those that fit the
purpose and are switched on). Flash then makes the post for that style (`../lib/compose.ts`): without an idea from
the owner it thinks of 3 or 4 for this kind of post and makes the best. A clip style plans first: the idea, then 3
clips for it from the library as text (`clipMenu`: each clip's mood and what happens in it); Flash then sees frames of
only those 3 and writes on the one that fits. The other two show on the approval. FlashForward draws it.

Each style is a folder:

A style may also have `refs/`: great posts of its kind from other accounts (screenshots, and `refs.json` with
`[{ "file": "1.png", "why": "what makes it work" }]`). The model sees them as the bar to beat and Create post cycles
through them. The folder is git-ignored: references stay on the computer they were collected on.


| File | What it is |
|---|---|
| `style.json` | Name, one-line description, `maker`, which `purposes` it fits, `format` (single, carousel or either), `pictures` (none, optional, required), `status`, and a `sample` content used for its preview |
| `write.md` | The style's contract: what it looks like, its fields and their limits, the JSON content it takes, and 2–3 examples from made-up businesses (the shape, not words to reuse). No writing advice: Flash decides the post |
| `render.ts` | The layout: content + the brand kit → one HTML page per slide (1080×1350; a Reel's screens 1080×1920). Uses `kit.ts`. A Reel style may also export `seconds(content)`: how long each screen shows |
| `picture.md` | Only for **ad-picture styles** (Page post): how Flash briefs the image model, and a ```` ```prompt ```` block that FlashForward fills in (`{headline}`, `{scene}`, `{bg}`…) and sends. The image model writes the ad's words into the picture; Flash's check reads them, a wrong one is made once more, and if it's still wrong the layout draws the ad in the brand colours instead. Shape: `"ad": {"aspect": "16:9"}` in `style.json` |

**Colours and backgrounds** (`look.ts`, through `kit.ts`). From the brand's three colours, every slide gets CSS
variables: `--bg --ink --accent` (ink swapped for white or near-black if it's hard to read), `--deep` and `--lift` (the
background a step darker and lighter, same hue), `--paper` and `--paper-ink` (a light page in the brand's hue),
`--on-accent` (text on an accent fill) and `--accent-text` (the accent nudged to read as text on the background). Each
post also gets a background, picked from its content so redrawing keeps it: `mesh`, `glow`, `dots` or `grid`, each with
a little grain (`plain` and `paper` only when set as `kit.look`). `slide()` paints it; a layout doesn't need its own.
Never blend the accent into the background (navy and orange mix to brown): use `--lift`, `--deep` or the shades above.

**The brand mark** (`brandMark()` and `logoChip()` in `kit.ts`, added by `layout()`). The business's logo
(`kit.logo`, found on its website or uploaded: `lib/logo.ts`) goes in a chip in the top-right corner of the first slide,
white for a dark logo and dark for a white one (`kit.logoTone`). Without a logo, the business name goes there instead,
unless the slide already shows it. `endSlide()` puts the logo above the ending's line. A style whose first slide has
no room in that corner says `"mark": false` in `style.json` (POV); a UGC clip never gets one. Layouts don't draw the
logo themselves, and the logo never goes to the image model.

**Makers** are the shared engines that turn a style into a post. Today:

- `page`: the style's layout, drawn by headless Chrome (offline: only local fonts and the post's pictures).
- `html`: Flash designs each slide as HTML itself (`designed`).
- `reel-slides`: a Reel. The layout's screens are drawn at 9:16, Flash checks them, then ffmpeg makes the video:
  each screen with a slow zoom, cross-faded, with a track from `data/music/` (or silence). `slideshow-reel` is the
  first. Needs ffmpeg on the computer (`FF_FFMPEG` if it's somewhere unusual); without it the style waits.

- `clip`: a Reel around a meme clip. The layout draws the caption screen (and the ending), Flash's check looks at the
  screens and the same frames of the clip Flash wrote for, then ffmpeg puts the clip under the caption (removing a green screen's green,
  looping a short GIF) with the clip's sound or a track from `data/music/`. The clips come from
  `modules/social/memes/` (files, or links in a local `index.json`; see its README), never from the repo.
  `green-screen-meme-reel` ("Meme reaction": a caption card) and `tweet-reaction-reel` ("Tweet reaction": the
  business's tweet card) so far. A style says where its clip sits with `"box"` in style.json.
- `ugc-clip`: a full-bleed 9:16 creator Reel with your hook overlaid on top. The layout draws a transparent PNG overlay
  (via `overlaySlide()` in `kit.ts`), Flash's check inspects both the overlay and the frames of the clip, and ffmpeg
  composites the overlay cleanly over the clip (with a track from `data/music/` when the clip is silent) plus an
  optional ending slide. Clips come from `modules/social/ugc/` (`index.json` links hosted on R2, cached locally on first
  use, plus any custom files placed in `ugc/`). `ugc-hook-reel` ("UGC hook") is the first.
- `hook-clip`: a hook clip (a few seconds of a stunt, a near miss, something odd or satisfying, with nothing to do with
  the business), a hard cut to the business's own shots (its pictures with a word or two, about a second each, with a
  slight zoom), then the ending with the logo. Screen 1 is a see-through layer of words over the hook (empty when the
  hook already has words burned in); each shot is a screen; ffmpeg plays the hook with its own sound, cuts on the
  music, and evens the loudness out (`renderHookReel` in `lib/reel.ts`). Hooks live in `modules/social/hooks/` (on this
  computer only, described in its `index.json`). `hook-reel` ("Hook + product") is the first.
- `scene-clip`: a green-screen reaction keyed over a scene photo. Screen 1 is the scene (`scene`: a library photo from
  `modules/social/scenes/`, copied into the post, or the owner's photo or an AI picture) and the caption; ffmpeg keys the
  reaction's green out and stands it on the bottom of `"box"` (`"anchor": "bottom"`), with its own sound. Reactions live
  in `modules/social/reactions/` (on this computer only, described with what's said). `green-screen-scene-reel`
  ("Green screen meme") is the first.

Coming: `ai-scene` (an image model draws a scene with the line in it), `ai-video` (storyboard → AI clips → voice →
captions), and clip styles over stock footage (Pexels) once the clip library has it. A style whose maker isn't built yet stays out of
Flash's choices. Every video maker ends the same way: a timeline of scenes that `lib/reel.ts` renders, with the words
drawn by our layouts, never by a video model.

**Coming styles** are listed in `coming.json` (name, one line, `kind` post or reel, `group`, purposes, the maker it
waits for). They show in Social posts → Styles as Coming, so you can see the whole library, and Flash never picks
them. When one is built, it moves out of `coming.json` into its own folder. A local, git-ignored `coming-previews.json` (`{ "<id>": { "poster": "https://…", "video": "https://…" } }`) adds example previews to them, shown only with `FF_DEBUG=1` in `.env` (they are other companies' videos, so never in an open-source install); nothing in it is committed. Every style also has a `kind` and a
`group` (the sections of the Styles tab, listed in `GROUPS` in `modules/social/lib/styles.ts`).

Every slide's content is checked by its `render.ts` (a missing field fails with a plain message, and Flash fixes
it), then Flash looks at the drawn slides before they reach you.

To add a style: copy a folder, change the three files, and it shows up in Social posts → Styles on the next
reload. Write the content shape in `write.md` and check every field in `render.ts` with `need()`.

Honesty rules hold for every style: no invented reviews or customers, chats are labelled as examples, no real
person's face or name, and AI pictures are marked as AI when posted.
