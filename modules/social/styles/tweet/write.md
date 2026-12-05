# Tweet card

Looks like a post on X from the business's own account. It works because it reads like an opinion, not an ad.

- One thought per card, said the way a person would type it. Under 200 characters; 60–140 is best.
- The first card is the hook: a take people want to agree or argue with, a surprising number, a confession.
- 1 card is a single post. 2–4 cards make a thread: each card adds one beat (the reason, the example, the twist).
- No hashtags or emojis on the cards (the caption can have them). No "🧵".
- Only claims that Your business supports.

Content:
```json
{ "tweets": ["<card 1, the hook>", "<card 2>"], "ending": { "line": "<the ending's line>", "cta": "<2–5 words, e.g. Link in bio>" } }
```
Leave out `ending` when the post has none.
