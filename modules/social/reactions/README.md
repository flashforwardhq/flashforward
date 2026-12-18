# Reaction clips

Famous reactions on a green screen, with their own sound, for the **Green screen meme** Reel style
(`styles/green-screen-scene-reel`): the green is keyed out and the person stands over a scene photo, under the caption.

- `index.json` lists each clip: `file`, `mood`, `seconds`, `desc` (what happens and what's said, so Flash can write a
  caption the line lands on) and `caption` (words already on the clip).
- Each clip is trimmed to its moment (8 s at most), its loudness levelled, and cropped to the person.
- The clips themselves are not in the repo: they stay on the computer that made them. Add one: a green-screen MP4 with
  sound, and its line in `index.json`.
- **Hosted, so every install has them:** `node scripts/media-links.ts` uploads this folder to R2 (Cloudflare API with `CF_API_TOKEN` and `CF_ACCOUNT_ID`, else rclone) and writes each
  file's `url` into `index.json`; an install without the file downloads it the first time a post uses it (into `cache/`).
