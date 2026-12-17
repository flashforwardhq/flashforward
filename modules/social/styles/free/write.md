# Flash's own

How the post is drawn (the only rules here are what the renderer needs):
- Each slide is HTML for a 1080×1350 page that Chrome draws offline. Put your size on the outer element:
  `<div style="position:relative;width:1080px;height:1350px;overflow:hidden">…</div>`.
- 1 slide is a single post; 2 to 10 slides make a carousel.
- Fonts on this computer: `Inter` (100–900, normal and italic), `'Instrument Serif'` (400, normal and italic),
  `'JetBrains Mono'` (600). Nothing loads from the web: no links, scripts, web fonts or online images.
- Pictures: the owner's photos and the logo by their file name (`<img src="photo-3.jpg">`), and AI pictures you ask
  for as `"<id>.png"`. Any other `src` is removed.
- Instagram shows the post small on a phone: anything meant to be read must be readable there.

Content:
```json
{ "slides": ["<HTML for slide 1>", "<HTML for slide 2>"] }
```
