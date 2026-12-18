# Tweet with a picture: a made picture

When the picture is made by the image model, it's the picture inside the post on X (4:3). FlashForward draws the
post around it (the name, the text above), so the picture is only the picture: never a phone feed, a post, buttons
or an app around it.

## What you write (in content.picture)
- `scene`: one or two sentences: what the picture shows. One subject, simple, striking.
- `headline`: optional, under 7 words, for a designed ad (an offer, a launch, a price). The image model sets it in
  the picture, so keep it plain and easy to spell: English, or the business's language in Latin letters. No emoji,
  hashtags or symbols other than . , ? ! ' ₹ %
- `subline`: optional, under 9 words: the product and one fact (a price only if it's true for the business).
- `ref`: a photo name from your folder to show in the picture as it is (the product, the app's screen, the
  mascot), or empty. Look at it first.

## Honest
- People in the picture are illustrative: never a "customer", never a testimonial.
- No other brand's logo, product or look. Nothing the business can't back up.

## The prompt FlashForward sends
Filled in from what you write and the brand. A line whose {value} is empty is left out.

```prompt
A striking picture for a post on X, 4:3.
{scene}
Large bold {font} headline in the picture, spelled exactly: "{headline}"
Smaller, spelled exactly: "{subline}"
Show the attached image in it exactly as it is, without changing its screen, label or face: {ref}
Brand colours where it fits: background {bg}, accent {accent}.
High quality, uncluttered, made to stop the scroll.
Only the text given above, nothing else: no other words, letters, logos, watermarks, buttons or interface.
```
