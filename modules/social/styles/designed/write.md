# Designed by Flash

No fixed layout: you design every slide as HTML. Use it when the idea needs the product itself on screen (a
product photo with a headline, a before/after, a price card) and no other style fits.

Each slide is the inside of a 1080×1350 page that Chrome draws offline:
- Set the size on your outer element: `<div style="position:relative;width:1080px;height:1350px;overflow:hidden;box-sizing:border-box;padding:84px;…">`.
- Fonts: `Inter` (sans, weights 100–900, normal & italic), `'Instrument Serif'` (serif, 400 normal & italic), and `'JetBrains Mono'` (monospace, 600). Nothing loads from the web: no links,
  scripts or web fonts.
- Pictures: product photos by their file name (`<img src="photo-3.jpg">`), and AI pictures you ask for by
  "<id>.png" (`<img src="ai-1.png">`).
- Big, readable type: headlines 80–140px, body 40px or more, line-height 1.1–1.4. Keep at least 72px from all edges, use `overflow-wrap:anywhere`, and keep under ~25 words a slide so nothing clips.
- Use the brand colours given in the brief consistently across every slide (background, text, accent, and a warm paper surface `#FAF5ED` / `#18181B` when alternating light/dark slides). Never hardcode random neon colours.
- 1 slide for a single post, 3–6 for a carousel. When the post has an ending, its last slide is the ending (same brand colours, one headline, CTA pill, and handle only if confirmed in the brief).

Content:
```json
{ "slides": ["<HTML for slide 1>", "<HTML for slide 2>"] }
```
