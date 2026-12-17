# POV meme

Big white meme text over a full-slide picture.

- `slides`: 1 is a single post; 2 to 4 make a carousel. Each slide has `top` (under 70 characters), `bottom`
  (optional, under 90) and `picture`: an AI picture you ask for (`ai-1.png`…, a scene, no text in it) or one of the
  owner's photos by file name. Never a real, recognisable person.

Content:
```json
{ "slides": [{ "top": "<top line>", "bottom": "<optional>", "picture": "<file name, e.g. ai-1.png or photo-3.jpg>" }], "ending": { "line": "<the ending's line>", "cta": "<2–5 words>" } }
```
Leave out `ending` when the post has none.

Examples (made-up businesses; they show the shape, not words to reuse):
- A coffee roaster: `{ "slides": [{ "top": "POV: it's 3 pm and the meeting could've been an email", "bottom": "the second cup is self-defence", "picture": "ai-1.png" }] }`
- A tutoring centre: `{ "slides": [{ "top": "Me: I'll start revising early this year", "picture": "ai-1.png" }, { "top": "Also me, the night before:", "picture": "ai-2.png" }] }`
