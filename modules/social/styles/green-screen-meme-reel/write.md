# Meme reaction (a Reel)

The classic meme Reel: a caption at the top, and a reaction clip under it that lands the joke (a cat screaming, a
dog shivering, someone falling to their knees). The clip is a reaction GIF or a green screen (its green removed). It works when the caption is a moment the buyer knows ("Me when…",
"POV: …", "Nobody: … Me: …") and the clip is the exact feeling. People send it to a friend: "this is so us".

- `top`: the caption, under 90 characters. About the buyer's moment, not the product. Plain words, no hashtags.
- `clip`: the file name of one meme clip from the list below, exactly as written (with its folder). The folder is the
  clip's mood (shock, excited happy, dont understand…); pick the mood the caption needs, then the name that fits
  best. The clip must be the punchline of the caption, not a random reaction. Don't use a clip a recent post used.
  Skip any clip whose name suggests a real politician, something crude or anything you wouldn't show a customer.
- `picture` (optional): a product photo or AI picture behind the clip (around a green-screen clip's subject, or
  around a GIF). Usually leave it out: the brand colours keep the joke clean.
- The business comes in only through the ending (if the post has one) and the caption under the Reel.
- The clip is a reaction, never a customer and never someone endorsing the product.

Content:
```json
{ "top": "<the caption>", "clip": "<file name from the list>", "picture": "<optional>", "ending": { "line": "<the ending's line>", "cta": "<2–5 words>" } }
```
Leave out `ending` when the post has none.
