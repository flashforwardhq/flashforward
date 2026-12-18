# Scene photos

Places for the **Green screen meme** Reel style: the photo fills the screen behind the reaction. 1080×1920 JPEGs, no
people in focus. Flash picks one by its line in `index.json` (`file`, `setting`, `desc`), or uses the owner's photo or
an AI picture instead.

- Each entry keeps its `credit` (who took it, where from, the licence, the page): Unsplash License or CC0 / public domain.
- The photos themselves are not in the repo: they stay on this computer.
- **Hosted, so every install has them:** `node scripts/media-links.ts` uploads this folder to R2 (Cloudflare API with `CF_API_TOKEN` and `CF_ACCOUNT_ID`, else rclone) and writes each
  file's `url` into `index.json`; an install without the file downloads it the first time a post uses it (into `cache/`).
