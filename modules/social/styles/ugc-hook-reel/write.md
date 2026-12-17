# UGC hook (a Reel)

A full-screen vertical creator clip with plain white hook text overlaid in the safe zone (no box behind the text), optionally a second line (`payoff`) that replaces the hook about 3.5 seconds in, and optionally a 3-second ending card. Works best for relatable observations, "stop doing this" hooks, quick proof/lessons, and attention-grabbing buyer moments.

- `hook`: the main hook line, under 90 characters. Direct, conversational, and easy to read in 2 seconds. Plain words, no hashtags.
- `sub` (optional): one short follow-up line under 75 characters that sharpens the curiosity or payoff. Leave it out if the hook lands on its own.
- `payoff` (optional): a second line under 95 characters, shown from about 3.5 seconds to the end of the clip in place of the hook. Leave out `sub` when you use it.
- `clip`: the exact file name of one UGC clip from the list below. These are pre-made silent 9:16 creator reaction/hook clips (the creator doesn't speak custom lines—your `hook` and `sub` on screen carry the message). Match the creator's expression/setting to the hook's tone (e.g. `surprised` for a shocking stat or mistake, `normal` for a calm realization or POV, `gym` for fitness/discipline, `walking` for a casual thought on the go, `pointing` for calling something out). Don't repeat a clip used in recent posts.
- Never claim the creator in the clip is a real named customer or endorsing the product by name—the clip illustrates the buyer's moment, and the business speaks through the ending card (if any) and caption.
- Output ONLY the JSON fields below (`hook`, optional `payoff`, optional `sub`, `clip`, optional `ending`). Never add a `reel` or `beats` script object.

Content:
```json
{ "hook": "<the hook line>", "payoff": "<optional second line, ~3.5s in>", "sub": "<optional short second line>", "clip": "<file name from the list>", "ending": { "line": "<the ending's line>", "cta": "<2–5 words>" } }
```
Leave out `payoff`, `sub` or `ending` when the post doesn't need them.
