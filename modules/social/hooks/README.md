# Hook clips

Short attention clips (2 to 8 s) for the **Hook + product** Reel style (`styles/hook-reel`): a moment that makes you
wait (a stunt, a near miss, something odd or satisfying), trimmed to end just before or at the payoff. The Reel plays
the hook, cuts hard to the business's own pictures, then the ending.

- `index.json` lists each clip: `file` (inside this folder, by mood), `mood`, `seconds`, `caption` (words already
  burned into the clip, so Flash doesn't write over them) and `desc`.
- **Descriptions are for picking.** Flash chooses hooks for its idea from `mood` and `desc`, as text, before it sees
  any: say what happens, the tension, and what it fits, not what people wear.
- The clips themselves are not in the repo: they stay on the computer that made them. Add a hook: put the MP4
  (1080×1920, ending at the cut) in a mood folder and add its line to `index.json`.
- **Hosted, so every install has them:** `node scripts/media-links.ts` uploads this folder to R2 (Cloudflare API with `CF_API_TOKEN` and `CF_ACCOUNT_ID`, else rclone) and writes each
  file's `url` into `index.json`; an install without the file downloads it the first time a post uses it (into `cache/`).
