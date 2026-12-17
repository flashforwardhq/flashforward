# Page post

A post from the business's own Facebook Page as it looks in the feed: a few lines of text, then an ad picture under
them that an image model makes (its words included).

- `text`: 2 to 4 short sentences, under 280 characters. Don't repeat the picture's headline.
- `picture`: the ad. `headline` under 60 characters, `subline` (optional) under 80, `scene` what the picture shows,
  `ref` one of the owner's photos to build it around (or empty). See "The picture" below.
- No AI pictures in `pictures` for this style: the ad is the only picture.

Content:
```json
{ "text": "<the post's lines>", "picture": { "headline": "<the ad's headline>", "subline": "<optional>", "scene": "<what's in the picture>", "ref": "<a photo file name, or empty>" }, "ending": { "line": "<the ending's line>", "cta": "<2–5 words>" } }
```
Leave out `ending` when the post has none.

Examples (made-up businesses; they show the shape, not words to reuse):
- A bakery: `{ "text": "Someone asked if we use a machine for the croissants. We laughed, then showed them Ravi's forearms.", "picture": { "headline": "Folded by hand. 27 layers.", "scene": "a croissant torn open on a marble counter, morning light", "ref": "" } }`
- A pet groomer: `{ "text": "Bruno came in looking like a mop. He left looking like a lion. He knows it.", "picture": { "headline": "Before 10 am, after 11", "subline": "Walk-ins on weekdays", "scene": "a fluffy dog mid-shake, then sitting proud", "ref": "photo-2.jpg" } }`
