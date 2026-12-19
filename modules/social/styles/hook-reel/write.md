# Hook + product (a Reel)

The Reel creators use to sell: a few seconds of a hook clip that makes you wait (a stunt, a near miss, something odd
or satisfying), cut just before its payoff, then a hard cut to the business: its pictures in quick cuts with a word
or two, then the logo. The hook has nothing to do with the business; it only holds attention. The curiosity carries
over the cut, so the business arrives like the payoff: the cut should feel like a reveal or a wink, never a random
jump. FlashForward picks the hook with you and shows you frames from it.

- `hook` (optional): words over the hook, near the top, under 60 characters, the way a creator would type them
  ("wait for it", "you think he makes it?", "what is bro doing 💀"). Leave it out when the hook already has words on
  it (its description says so) or when it speaks for itself.
- `shots`: 3 to 6 screens after the cut, in order, each one quick (about a second). Each is
  `{ "picture": "<a picture file from your folder>", "words": "<0 to 4 words>" }`. The first shot is the reveal:
  the product, the place or the person, the best picture you have. Words are short and punchy, one idea each
  ("CRISPY", "NEW LAMPS", "she remembers you", "₹550 a piece"); not every shot needs them. A shot may be words
  alone (no picture) when you need a line and have no picture for it, but most shots should be pictures.
  The same picture can't show twice in a row.
- `ending`: the last screen, with the logo: a short line and a call to action. Always write it.
- Don't write `clip`: FlashForward adds it.

Content:
```json
{ "hook": "<optional words over the hook>", "shots": [{ "picture": "<file>", "words": "<optional>" }], "ending": { "line": "<the ending's line>", "cta": "<2–5 words>" } }
```

Examples (made-up businesses; they show the shape, not words to reuse):
- A hot chicken shop, with a hook of thick smoke billowing up until the screen goes white: `{ "shots": [{ "picture": "photo-2.jpg", "words": "CRISPY" }, { "picture": "photo-4.jpg", "words": "SAUCY" }, { "picture": "photo-1.jpg" }, { "picture": "photo-3.jpg", "words": "open till 2am" }], "ending": { "line": "Hot chicken, done right.", "cta": "Order now" } }`
- A lamp shop, with a hook of a ball rolling toward the edge of a counter: `{ "hook": "wait for it", "shots": [{ "picture": "photo-1.jpg", "words": "go" }, { "picture": "photo-3.jpg", "words": "check" }, { "picture": "photo-2.jpg", "words": "new" }, { "picture": "photo-5.jpg", "words": "lamps" }], "ending": { "line": "New lamps are in.", "cta": "Visit the store" } }`
