# UGC hook Reel

A 9:16 Reel: a real creator's reaction clip, full-screen, with the buyer's hook in bold white text over it, then a
3-second ending card in the buyer's brand colour with a call to action. The same look as the "UGC hook" style in
FlashForward's Social posts. Almost free: the clips are pre-made and hosted, and ffmpeg does the rest. No AI video.

## Inputs
- **What to say** (required): the product or offer and who it's for, from the brief.
- **Brand name** (required) and **brand colour** (optional, a hex like `#ff5a1f`; dark grey if none).
- **Call to action** (optional): 2–5 words for the ending, e.g. "Try it free".
- **How many** (optional): one video unless the brief asks for more (each extra one uses a different clip).

## Tools
- `node modules/creators/recipes/ugc-hook/make.mjs` (in this workspace, the FlashForward repo): downloads the clip on
  first use, draws the text, adds the ending, writes an MP4. `--list` shows every clip by mood.
- ffmpeg / ffprobe (already installed).
- The clip library: `modules/social/ugc/index.json` (49 silent 9:16 clips: eating, gym, normal, pointing, surprised,
  walking).

## Steps
1. Read the brief. Write the hook as a buyer would think it, not as an ad:
   - `hook`: under 90 characters, direct and conversational, easy to read in 2 seconds. Calls out a habit, a mistake
     or a moment ("You're still writing every post yourself?"). No hashtags, no brand name in the hook.
   - `sub` (optional): under 75 characters, sharpens the curiosity or names the payoff. Leave it out if the hook lands.
   - Ending: a short line (under 40 characters) and a CTA of 2–5 words.
   The full rules for the words are in `modules/social/styles/ugc-hook-reel/write.md`.
2. Pick the clip whose expression fits the hook (`--list`): `surprised` for a shocking stat or mistake, `pointing`
   for calling something out, `normal` for a calm realisation, `walking` for a thought on the go, `gym` for
   discipline, `eating` for a casual everyday moment.
3. Make it:
   ```
   node modules/creators/recipes/ugc-hook/make.mjs --clip <mood/file.mp4> --hook "<hook>" --sub "<sub>" \
     --ending "<line>" --cta "<cta>" --brand "<brand name>" --color "<#hex>" --out <job folder>/out/ugc-<n>.mp4
   ```
4. Check it: extract a frame at 1.5 s and one in the last second (`ffmpeg -ss … -frames:v 1 frame.jpg`) and look at
   them. The text must be fully on screen, not cover the face, and read cleanly; the ending must be legible. If not,
   shorten the words or pick another clip, and make it again.
5. Finish with `FINAL: <absolute path>`. If the brief asked for several, finish with the first and list the others in
   your message.

## Checks
- Length 7–15 s, 1080×1920, H.264.
- Never present the person in the clip as a real customer or as endorsing the product by name: the clip illustrates
  the buyer's moment; the business speaks in the ending card.

## Ask the creator
Only if the brief doesn't say what the product is. Otherwise run on your own.
