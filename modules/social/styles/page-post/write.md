# Page post

A post from the business's own Facebook Page, as it looks in the feed: a few chatty lines, then an ad picture
under them. It works because it feels like a real post from a real business, not a slide.

- `text`: 2 to 4 short sentences, under 280 characters, in the business's voice. A small, true, relatable moment
  from the buyer's life or the business's day. No hashtags, no emoji walls (one emoji at most).
- `picture`: the ad under the text. The image model makes it, headline included: see "the picture" below for
  what to write.
- Don't ask for AI pictures in `pictures` for this style: the ad picture is the only picture.

Content:
```json
{ "text": "<the post's lines>", "picture": { "headline": "<the ad's headline>", "subline": "<optional small line>", "scene": "<what's in the picture>", "ref": "<a photo name, or empty>" }, "ending": { "line": "<the ending's line>", "cta": "<2–5 words>" } }
```
Leave out `ending` when the post has none.
