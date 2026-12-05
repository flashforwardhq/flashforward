# UGC clips

Vertical 9:16 creator hook clips used by `ugc-clip` Reel styles (such as **UGC hook**).

- **Hosted clips (`index.json`)**: links to pre-optimized 1080×1920 H.264 `.mp4` clips in Cloudflare R2 (`flashforward-media/ugc-hooks/`). A clip is downloaded only the first time a post uses it and kept in `cache/`.
- **Custom clips**: drop your own `.mp4`, `.mov`, or `.webm` files directly into this folder to make them available alongside the indexed clips.
