# Meme reaction (a Reel)

The classic meme Reel: a caption box at the top, and a reaction clip under it. FlashForward picks the clip and shows
you frames from it: the caption is what that reaction is a reaction to.

- `top`: the caption, under 90 characters. No hashtags.
- `picture` (optional): one of the owner's photos or an AI picture behind the clip. Usually left out.
- Don't write `clip`: FlashForward adds it.

Content:
```json
{ "top": "<the caption>", "picture": "<optional>", "ending": { "line": "<the ending's line>", "cta": "<2–5 words>" } }
```
Leave out `ending` when the post has none.

Examples (made-up businesses; they show the shape, not words to reuse):
- A pizza place, with a clip of a cat screaming: `{ "top": "When they say the pineapple pizza is 'actually good'" }`
- A plumber, with a clip of a dog shivering: `{ "top": "Me in the shower when someone runs the kitchen tap" }`
