# Slideshow (a Reel)

A short Reel made of screens: a hook, then one beat per screen, each over a photo or the brand colours, with a
slow zoom and a fade between them. 12 to 25 seconds in all. It works when the first screen stops the scroll and
every next screen pays off a little more, so people watch to the end (and watch again).

- `hook`: the first screen, shown for about 2.5 seconds, so it has to land at a glance. A promise, a question or a
  surprising claim, under 60 characters. Never the business's name first.
- `beats`: 3 to 6 screens, in order, each one thought, under 90 characters, readable in 2 to 4 seconds. Each builds
  on the last: steps, reasons, a before → after, a countdown. The strongest one goes last, before the ending.
- `picture` (on the hook and on beats): a product photo or an AI picture that fits that screen (no text in it). It
  fills the whole tall screen, so pick ones that still work cropped to a tall shape. Screens without one use the
  brand colours, and a Reel of only plain screens looks flat: when there are product photos, put one on the hook and
  on at least every other beat (Read each before you pick it). Use a photo once per Reel.
- No hashtags or emoji on the screens: they go in the caption.
- Instagram's buttons cover the bottom of a Reel, so the layout keeps the words in the middle. Don't put a call to
  action in a beat: that's what `ending` is for.
- The caption carries the rest: the first line repeats the hook in other words, then a line or two more.

Content:
```json
{ "hook": "<first screen>", "picture": "<optional, for the hook>", "beats": [{ "text": "<beat 1>", "picture": "<optional>" }, { "text": "<beat 2>" }, { "text": "<beat 3>" }], "ending": { "line": "<the ending's line>", "cta": "<2–5 words>" } }
```
Leave out `ending` when the post has none.
