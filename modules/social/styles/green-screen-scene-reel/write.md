# Green screen meme (a Reel)

A meme Reel made like creators make them: a photo of a place fills the screen, the caption sits near the top in plain
white on-screen text, and a famous reaction (green screen keyed out, with its own sound) stands over the scene in the
lower two thirds. The caption sets up the moment; the reaction's line or face lands it. FlashForward picks the clip
and shows you frames from it.

- `top`: the caption, under 90 characters, in the voice people use for memes ("Me when…", "POV:…", "When the…").
  It must make the reaction's line or face the punchline: read what the clip says before you write.
- `scene`: the place the caption happens in, so the joke has a setting. One of the owner's photos when it shows that
  place; else a scene from the list below; else, when the answer has `pictures`, an AI picture (`ai-1.png`, ask for it
  there: a place, no people, portrait). The scene sits behind the person: a place, not a product shot.
- Don't write `clip`: FlashForward adds it.

Content:
```json
{ "top": "<the caption>", "scene": "<a scene file, a photo, or ai-1.png>", "ending": { "line": "<the ending's line>", "cta": "<2–5 words>" } }
```
Leave out `ending` when the post has none.

Examples (made-up businesses; they show the shape, not words to reuse):
- A tiffin service, with "Utha le re baba": `{ "top": "When the hostel mess serves the same aloo for the 9th day", "scene": "hostel-room-1.jpg" }`
- A gym, with "Why are you running?": `{ "top": "Me watching my diet the moment someone says 'free samosas'", "scene": "gym-4.jpg" }`
