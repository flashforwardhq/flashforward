# Tweet with a picture

A post on X from the business's own account, as a screenshot: its name and logo, a few lines of text, and one
picture under them. The words set it up; the picture lands it (shows the thing, repeats the offer, or is the joke).

- `text`: what the post says, under 280 characters. Line breaks and short numbered lists are fine (`\n`). Plain
  words, the way a person posts on X; no hashtags on the slide (the caption can have them).
- `more`: `true` to cut the text with "Show more", like a long post on X: end `text` on the line that makes people
  want the rest, and put the whole thing in the caption. Leave it out otherwise.
- `mode`: `"dark"` or `"light"`, how X looks. Pick what suits the picture.
- `picture`: one of these:
  - a photo from your folder, as it is: `{ "photo": "<file name>" }`. One of the owner's photos (inspect `photos.png` first to see every option labeled), or `site.png` (a screenshot of the business's website). Look at `photos.png` and `site.png` with the Read tool before choosing.
  - a picture the image model makes: `{ "scene": "<what it shows>", "headline": "<words on it, optional>", "subline": "<optional>", "ref": "<a photo to build it around, or empty>" }`.
    With a headline it's a designed ad (an offer, a launch, a price); without one it's a picture with no words (a
    scene, a mood, the joke). Only when an image model is connected (it says so below).

Which picture, as a rule of thumb (break it when the idea needs something else):
1. a real photo from `photos.png` whose subject clearly fits the post (skip banners, logos, or unrelated images): real pictures build trust;
2. `site.png` only when the post is specifically showing the website or app interface itself;
3. a designed ad around a real photo (`headline` + `ref`) when the post sells: an offer, a price, a launch;
4. a picture made from scratch only when nothing real fits (a joke, a scene).

Content:
```json
{ "text": "<the post>", "mode": "dark", "picture": { "photo": "<file name>" }, "ending": { "line": "<the ending's line>", "cta": "<2–5 words>" } }
```
Leave out `ending` when the post has none, and `more` when the text isn't cut.
FlashForward draws the reply, repost, like and view counts itself: they aren't part of the content, and they aren't
something to check.

Examples (made-up businesses; they show the shape, not words to reuse):
- A protein brand, selling: `{ "text": "Less than 100 left.\n\nThe chocolate one, the one you keep asking for.\n\n27 g protein a scoop\nLab tested\n₹1,999 with code LASTCALL", "mode": "light", "picture": { "headline": "Less than 100 left.", "subline": "Chocolate, 27 g protein", "scene": "the tub in a wire shopping basket, a receipt beside it", "ref": "photo-1.jpg" } }`
- A language app, joking about the news: `{ "text": "they made a phone that folds in half. we've been doing that to your streak for years", "mode": "light", "picture": { "scene": "a cartoon owl mascot folded over the hinge of a foldable phone, looking smug", "ref": "photo-2.jpg" } }`
- A podcast studio, showing what's inside: `{ "text": "can a 4-person team out-ship a 40-person one?\n\ntoday's episode:\n1. the one meeting they kept\n2. what they stopped building\n3. the tool they'd pay double for", "mode": "dark", "picture": { "photo": "photo-3.jpg" } }`
