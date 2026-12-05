# Notes-app confession

Looks like a note typed in the phone's Notes app at 1 am. It works because it feels private and true.

- The title is lowercase and plain, like a person titles a note: "things i only say after midnight", "why i stopped doing x".
- Write it in first person, the way the buyer thinks it (not the way the business talks). Short lines. Lists are good.
- 1 page is a single post; up to 4 pages make a carousel. Each page under 320 characters.
- No hashtags, no brand name on the pages: the note is the buyer's voice. The ending carries the brand.
- It must be true to what buyers really feel (Who buys, Proof and stories). Don't invent a customer.

Content:
```json
{ "title": "<the note's title>", "pages": ["<page 1, lines separated by \n>", "<page 2>"], "ending": { "line": "<the ending's line>", "cta": "<2–5 words>" } }
```
Leave out `ending` when the post has none.
