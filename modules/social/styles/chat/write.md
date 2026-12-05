# Chat thread

A text conversation on a phone screen that tells a small story with a turn at the end. It works because people
read chats to the last message.

- `top` (optional): one line above the phone that frames it, under 70 characters.
- `contact`: the name at the top of the chat. For an app or a service, this can be the product itself showing what
  it does (the product's own reply is a demo, not a review).
- `messages`: 3 to 12, `from` "them" (left) or "me" (right). Short, the way people really text, in the buyer's
  language. The turn or the punchline is the last message or two.
- The slide always says "Example chat". Never write it as a real customer's chat, never use a real person's
  name, and never invent a review or a recommendation from someone.

Content:
```json
{ "top": "<optional line>", "contact": "<name>", "messages": [{ "from": "them", "text": "<message>", "time": "9:41 pm" }, { "from": "me", "text": "<message>" }], "ending": { "line": "<the ending's line>", "cta": "<2–5 words>" } }
```
Leave out `ending` when the post has none. `time` is optional, on the first message only.
