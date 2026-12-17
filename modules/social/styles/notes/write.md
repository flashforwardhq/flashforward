# Notes-app note

Looks like a note typed in the phone's Notes app: a title and lines of text.

- `title`: the note's title, under 60 characters.
- `pages`: 1 page is a single post; 2 to 4 make a carousel. Each page under 320 characters, lines separated by `\n`.
- The pages show no brand name: any brand comes in the `ending` and the caption.

Content:
```json
{ "title": "<the note's title>", "pages": ["<page 1, lines separated by \n>", "<page 2>"], "ending": { "line": "<the ending's line>", "cta": "<2–5 words>" } }
```
Leave out `ending` when the post has none.

Examples (made-up businesses; they show the shape, not words to reuse):
- A running club: `{ "title": "reasons i almost skipped today", "pages": ["- cold\n- dark\n- tired\n- the couch looked nice", "went anyway.\n5 km.\nfelt amazing.\nannoying."] }`
- A cafe: `{ "title": "things i order when i can't decide", "pages": ["1. a flat white\n2. the almond croissant\n3. a second flat white"] }`
