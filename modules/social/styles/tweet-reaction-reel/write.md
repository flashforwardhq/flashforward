# Tweet reaction (a Reel)

A post on X from the business's account, screenshotted at the top, and a reaction GIF under it that is the
punchline. The tweet says the moment; the GIF is the face everyone makes at it. It works when the tweet is something
the buyer has thought or said themselves ("Me: … / Also me: …", "Nobody: … / Me: …", a small confession, a hot
take), so they send it to a friend.

- `tweet`: the tweet, under 160 characters. Written like a person on X, not like an ad: no hashtags, no links, no
  "check out", no product pitch. Line breaks (`\n`) are fine for "Me: … / Also me: …". It can name the product only if
  that is the joke.
- `clip`: the file name of one meme clip from the list below, exactly as written (with its folder). The folder is the
  clip's mood (shock, excited happy, dont understand…); pick the mood the tweet needs, then the name that fits best.
  The clip must be the reaction to the tweet, not a random GIF. Don't use a clip a recent post used. Skip any clip
  whose name suggests a real politician, something crude or anything you wouldn't show a customer.
- The business comes in through the account name on the tweet, the ending (if the post has one) and the caption.
- The clip is a reaction, never a customer and never someone endorsing the product.

Content:
```json
{ "tweet": "<the tweet>", "clip": "<file name from the list>", "ending": { "line": "<the ending's line>", "cta": "<2–5 words>" } }
```
Leave out `ending` when the post has none.
