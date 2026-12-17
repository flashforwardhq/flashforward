# Playful apology

One slide on the brand's accent colour: big "We're sorry." then a line apologising for a "side effect" of the
product working too well, and a small line under it.

- `line`: the apology, under 110 characters.
- `small`: a short line under it, under 60 characters.

Content:
```json
{ "line": "<the apology>", "small": "<small line>", "ending": { "line": "<the ending's line>", "cta": "<2–5 words>" } }
```
Leave out `ending` when the post has none.

Examples (made-up businesses; they show the shape, not words to reuse):
- A bakery: `{ "line": "for the neighbours who now wake up at 6 because the street smells of cardamom buns", "small": "Fresh out of the oven at 6:30 every day" }`
- A bike repair shop: `{ "line": "to everyone whose commute got 10 minutes shorter and now has to wait outside the office", "small": "Same-day tune-ups" }`
