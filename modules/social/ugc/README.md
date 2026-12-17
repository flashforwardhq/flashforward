# UGC clips

Vertical 9:16 creator hook clips used by `ugc-clip` Reel styles (such as **UGC hook**).

- **Hosted clips (`index.json`)**: links to pre-optimized 1080×1920 H.264 `.mp4` clips in Cloudflare R2 (`flashforward-media/ugc-hooks/`). A clip is downloaded only the first time a post uses it and kept in `cache/`.
- **Custom clips**: drop your own `.mp4`, `.mov`, or `.webm` files directly into this folder to make them available alongside the indexed clips.
- **Descriptions are for picking.** Flash chooses clips for its idea from `mood` and `desc` in `index.json`, as text,
  before it sees any. So `desc` says what happens over the few seconds, the feeling, and the lines it fits
  ("gasps, then throws both arms up cheering. Joy, a win. Fits: great news…"), not what the person wears.
