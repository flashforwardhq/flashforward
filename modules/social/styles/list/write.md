# List over photos

A carousel: the cover makes a promise ("5 fixes", "3 mistakes"), then one point per slide. It works because it's
useful, so people save it.

- `hook` is the cover: the promise, with the number. Under 70 characters.
- `points`: 3 to 6, each one complete on its own, under 120 characters. Specific beats generic: an example, a
  phrase to say, a number.
- The points must be good advice on their own, even for someone who never buys. The ending is where the
  business comes in.
- `pictures` (optional): one per slide, cover first: product photos that fit, or AI pictures you ask for (moody,
  no text in them). Without pictures the slides use the brand colours.

Content:
```json
{ "hook": "<cover>", "points": ["<point 1>", "<point 2>", "<point 3>"], "pictures": ["<cover picture>", "<point 1 picture>"], "ending": { "line": "<the ending's line>", "cta": "<2–5 words>" } }
```
Leave out `ending` when the post has none.
