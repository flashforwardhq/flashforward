# UGC hook (a Reel)

A full-screen clip of a person (a creator, filmed on a phone) with plain white text over it in the safe zone, and an
optional ending card after it. FlashForward picks the clip and shows you frames from it (start, middle, end): the
person doesn't speak your words, so the text is what makes sense of what they're doing.

- `hook`: the text on screen from the start, under 90 characters.
- `payoff` (optional): a second line, under 95 characters, that replaces the hook about 3.5 seconds in.
- `sub` (optional): a small line under the hook, under 75 characters. Not together with `payoff`.
- Don't write `clip`: FlashForward adds it.
- The person in the clip is not a customer and doesn't endorse anything.

Content:
```json
{ "hook": "<the text on screen>", "payoff": "<optional second line>", "sub": "<optional small line>", "ending": { "line": "<the ending's line>", "cta": "<2–5 words>" } }
```
Leave out `payoff`, `sub` or `ending` when the post doesn't need them.

Examples (made-up businesses; they show the shape, not words to reuse):
- A meal-prep service, with a clip of someone staring wide-eyed at the camera: `{ "hook": "Me checking how much I spent on takeaway this month", "payoff": "for food I didn't even like" }`
- A driving school, with a clip of someone nodding slowly: `{ "hook": "When the instructor says 'good, now do it in reverse'" }`
