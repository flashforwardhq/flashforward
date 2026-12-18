# UGC hook (a Reel)

A full-screen clip of a person (a creator, filmed on a phone) with their own on-screen text near the top, and an
optional ending card after it. FlashForward picks the clip and shows you frames from it (start, middle, end): the
person doesn't speak your words, so the text is what makes sense of what they're doing.

It should look and sound like a person's post, not an ad: one person telling you their moment, in their words. The
hooks that work are a confession that turns into a win, storytime drama you have to stay for, a discovery ("wait,
this exists???"), a POV about a feeling, or a question that makes you wait for the answer. The product is the thing
that happened to them, rarely named in the hook. The face and the words must agree: a gasp for a discovery, a smile
for the win.

- `hook`: the text on screen from the start, under 90 characters. Write it the way they'd type it (lowercase,
  ??? and all capitals are fine when a person would use them).
- `payoff` (optional): a second line, under 70 characters, that shows up lower about 3.5 seconds in while the hook
  stays: the turn, the answer or the punchline.
- `sub` (optional): a small line under the hook, under 75 characters.
- Don't write `clip`: FlashForward adds it.
- The person in the clip is not a customer and doesn't endorse anything.

Content:
```json
{ "hook": "<the text on screen>", "payoff": "<optional second line>", "sub": "<optional small line>", "ending": { "line": "<the ending's line>", "cta": "<2–5 words>" } }
```
Leave out `payoff`, `sub` or `ending` when the post doesn't need them.

Examples (made-up businesses; they show the shape, not words to reuse):
- A meal-prep service, with a clip of someone staring wide-eyed at the camera: `{ "hook": "me checking how much I spent on takeaway this month", "payoff": "for food I didn't even like" }`
- A budgeting app, with a clip of someone smiling, a little embarrassed: `{ "hook": "I was so stressed about rent this month but then I found where 6k a month was going", "payoff": "now I'm better" }`
- A plant shop, with a clip of someone gasping at the camera: `{ "hook": "wait, there's a plant that tells you when it's thirsty???" }`
