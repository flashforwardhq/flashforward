# Concern and answer

One slide: a buyer's doubt in their own words, then a short, straight answer and the facts behind it.

- `worry`: the doubt, first person, under 70 characters.
- `answer`: the answer, under 50 characters.
- `facts`: one or two facts that back it, under 160 characters. Only facts from what you know about the business.

Content:
```json
{ "worry": "<the doubt>", "answer": "<the answer>", "facts": "<the facts>", "ending": { "line": "<the ending's line>", "cta": "<2–5 words>" } }
```
Leave out `ending` when the post has none.

Examples (made-up businesses; they show the shape, not words to reuse):
- A tax accountant: `{ "worry": "Won't a small business like mine be too small for you?", "answer": "Half our clients are one-person shops.", "facts": "Flat fee from the first filing. We answer email the same day." }`
- A dog groomer: `{ "worry": "My dog panics at the groomer.", "answer": "One dog in the room at a time.", "facts": "No cages, no dryers on full blast, and you can stay for the first visit." }`
