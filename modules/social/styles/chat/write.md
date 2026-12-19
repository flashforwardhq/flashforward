# Chat thread

A text conversation on a phone screen. The slide always says "Example chat".

- `top` (optional): one line above the phone, under 70 characters.
- `contact`: the name at the top of the chat, under 40 characters. For an app or service it can be the product itself.
- `messages`: 3 to 12, each `from` "them" (left) or "me" (right), under 200 characters. `time` is optional, on the
  first message only.
- Never a real person's name, and never presented as a real customer's chat or review.

Content:
```json
{ "top": "<optional line>", "contact": "<name>", "messages": [{ "from": "them", "text": "<message>", "time": "9:41 pm" }, { "from": "me", "text": "<message>" }], "ending": { "line": "<the ending's line>", "cta": "<2–5 words>" } }
```
Leave out `ending` when the post has none.

Examples (made-up businesses; they show the shape, not words to reuse):
- A plant shop: `{ "contact": "Mum", "messages": [{ "from": "them", "text": "did you water the fern", "time": "8:02 pm" }, { "from": "me", "text": "which one is the fern" }, { "from": "them", "text": "the one that's dying" }] }`
- A language-learning app, the app as the contact: `{ "top": "Day 3 of Spanish", "contact": "Lingo", "messages": [{ "from": "them", "text": "¿Qué comiste hoy?" }, { "from": "me", "text": "pizza" }, { "from": "them", "text": "Full sentence 🙂" }, { "from": "me", "text": "Comí pizza. Otra vez." }] }`
