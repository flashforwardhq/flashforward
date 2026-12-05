# Page post: the picture

The picture is the ad inside the Page post: a wide (16:9) designed ad, like a link ad in the Facebook feed.
FlashForward draws the Page around it (the name, the text above, Like · Comment · Share), so the picture is only
the ad: never a phone feed, a post, buttons or an app around it.

## How it works with the text above
The text tells a small moment; the headline lands it with a short turn of phrase. Never repeat the text's words.
  Text: "The multivitamin's in one cupboard, the probiotic's in the fridge…"
  Headline: "The pill bottles moved out."

## What you write (in content.picture)
- `headline`: under 7 words. The image model sets it inside the picture, so keep it plain and easy to spell:
  English, or the business's language in Latin letters. No emoji, hashtags or symbols other than . , ? ! '
- `subline`: optional, under 9 words: the product and one fact (a price only if it's in Your business).
- `scene`: one or two sentences: what's on the right side. One subject, simple: the product on its own, or a real
  setting from the buyer's life. Never text, screens with words, or other brands in it.
- `ref`: a photo name from the list to show as it is (the product, the app's screen, the mascot), or empty.
  Look at it with the Read tool first. For an app, use a real screenshot from the list rather than an invented one.

## Honest
- People in the picture are illustrative: never a "customer", never a testimonial.
- No other brand's logo, product or look. Nothing the business can't back up (numbers, awards, "best").

## The prompt FlashForward sends
Filled in from what you write and the brand. A line whose {value} is empty is left out.

```prompt
A clean, modern advertisement, wide 16:9, ready to run as a Facebook ad.
Background: {bg}, solid or with a soft gradient. Accent colour: {accent}.
Left side, large bold {font} headline in {ink}, spelled exactly: "{headline}"
Under the headline, smaller, spelled exactly: "{subline}"
Right side: {scene}
Show the attached image on the right exactly as it is, without changing its screen, label or face: {ref}
Plenty of empty space, soft studio or natural light, high-end and uncluttered.
Only the text given above, nothing else: no other words, letters, logos, watermarks, buttons or interface.
```
