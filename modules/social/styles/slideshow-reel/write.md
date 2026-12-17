# Slideshow (a Reel)

A Reel of screens with a slow zoom and a fade between them, 12 to 25 seconds in all: a first screen, then beats.

- `hook`: the first screen, shown about 2.5 seconds, under 60 characters.
- `beats`: 3 to 6 screens, under 90 characters each, each shown 2 to 4 seconds.
- `picture` (on the hook and on any beat): one of the owner's photos or an AI picture (no text in it). It fills the
  tall screen, so it's cropped to 9:16. Screens without one use the brand colours. Use a photo once per Reel.
- Instagram's buttons cover the bottom of a Reel; the layout keeps the words in the middle.

Content:
```json
{ "hook": "<first screen>", "picture": "<optional, for the hook>", "beats": [{ "text": "<beat 1>", "picture": "<optional>" }, { "text": "<beat 2>" }, { "text": "<beat 3>" }], "ending": { "line": "<the ending's line>", "cta": "<2–5 words>" } }
```
Leave out `ending` when the post has none.

Examples (made-up businesses; they show the shape, not words to reuse):
- A furniture restorer: `{ "hook": "This chair was going to the dump", "picture": "photo-1.jpg", "beats": [{ "text": "40 years of paint, 6 layers deep", "picture": "photo-2.jpg" }, { "text": "Stripped by hand over 3 days" }, { "text": "Teak underneath the whole time", "picture": "photo-4.jpg" }] }`
- A home cook's meal kits: `{ "hook": "Dinner in 15 minutes, no chopping", "beats": [{ "text": "Open the box: everything's measured" }, { "text": "One pan, three steps" }, { "text": "Plated before the rice cooker beeps" }] }`
