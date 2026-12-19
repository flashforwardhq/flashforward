# List over photos

A carousel: a cover, then one point per slide, each over a photo or the brand colours.

- `hook`: the cover, under 70 characters.
- `points`: 3 to 6, under 120 characters each, one per slide.
- `pictures` (optional): one per slide, cover first: the owner's photos by file name, or AI pictures you ask for
  (`ai-1.png`…, no text in them). Slides without one use the brand colours.

Content:
```json
{ "hook": "<cover>", "points": ["<point 1>", "<point 2>", "<point 3>"], "pictures": ["<cover picture>", "<point 1 picture>"], "ending": { "line": "<the ending's line>", "cta": "<2–5 words>" } }
```
Leave out `ending` when the post has none.

Examples (made-up businesses; they show the shape, not words to reuse):
- A bike repair shop: `{ "hook": "4 sounds your bike makes before something breaks", "points": ["Clicking on every pedal stroke: the bottom bracket is loose.", "A squeal when you brake: pads worn to the metal.", "Grinding in one gear: the chain is stretched.", "A thud over bumps: check the headset."] }`
- A yoga studio: `{ "hook": "Stiff from sitting all day? Try these at your desk", "points": ["Roll your shoulders back 10 times.", "Cross one ankle over the knee and lean forward.", "Interlace your hands and stretch up for 5 breaths."] }`
