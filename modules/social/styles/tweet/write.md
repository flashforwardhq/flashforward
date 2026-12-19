# Tweet card

Looks like a post on X from the business's own account (its name and logo at the top).

- `tweets`: 1 card is a single post; 2 to 4 make a thread, one card per slide. Each under 200 characters.
- No hashtags, emojis or "🧵" on the cards (the caption can have them).

Content:
```json
{ "tweets": ["<card 1>", "<card 2>"], "ending": { "line": "<the ending's line>", "cta": "<2–5 words>" } }
```
Leave out `ending` when the post has none.

Examples (made-up businesses; they show the shape, not words to reuse):
- A bookshop: `{ "tweets": ["Hot take: you don't need a reading goal. You need a book you can't put down.", "We'll find you one. Tell us the last book you loved and we'll hand you the next."] }`
- A cycling coach: `{ "tweets": ["Most people don't need a lighter bike. They need to stop skipping the easy rides."] }`
