# POV meme

Big white meme text over a picture of a moment the buyer knows. It works because people send it to a friend: "this is so me".

- `top` is the meme line: "POV: …", "Me when …", "Nobody: … Me: …". Under 70 characters. It's about the buyer's moment, not the product.
- `bottom` (optional) is one quieter line that lands the joke or the feeling. Under 90 characters.
- 1 slide is a single post; up to 4 slides make a carousel that escalates the same joke.
- Each slide needs a picture of the moment: an AI picture you ask for (a scene, no text in it) or a product photo that fits.
  Name it in `picture`. Never show a real, recognisable person.

Content:
```json
{ "slides": [{ "top": "<meme line>", "bottom": "<optional>", "picture": "<file name, e.g. ai-1.png or photo-3.jpg>" }], "ending": { "line": "<the ending's line>", "cta": "<2–5 words>" } }
```
Leave out `ending` when the post has none.
