# Tweet reaction (a Reel)

A post on X from the business's account at the top, and a reaction clip under it. FlashForward picks the clip and shows
you frames from it: the tweet is what that reaction is a reaction to.

- `tweet`: under 160 characters. Line breaks (`\n`) are fine. No hashtags or links.
- Don't write `clip`: FlashForward adds it.

Content:
```json
{ "tweet": "<the tweet>", "ending": { "line": "<the ending's line>", "cta": "<2–5 words>" } }
```
Leave out `ending` when the post has none.

Examples (made-up businesses; they show the shape, not words to reuse):
- A gym, with a clip of someone collapsing dramatically: `{ "tweet": "Me after one (1) leg day after a 3 week break" }`
- An accounting firm, with a clip of someone staring in disbelief: `{ "tweet": "When the client says the receipts are 'somewhere in the car'" }`
