# Skills

Plain markdown that a tool's step puts in front of the agent CLI before it works: how to write a post, which hooks
work, what to check. Edit a file and the next run behaves differently, with no restart and no code change.

Each step of Social posts names the skills it reads:

| File | Read by | What it says |
|---|---|---|
| `purposes.md` | every Social posts step that thinks | The six purposes a post can have, what each earns, and endings (a call to action at the end) |
| `research.md` | `social.research` | What to look for each week: moments coming up, what buyers say, trends, competitors |
| `ideas.md` | `social.ideas` | One idea per day on the calendar, built on findings, for that day's purpose |
| `hooks.md` | `social.ideas`, `social.write_post` | One hook lever per post, true for the business |
| `write-post.md` | `social.write_post` | Picking a style, filling its content, caption rules, pictures from real product photos |
| `check.md` | `social.write_post` | Flash looking over the drawn slides before you see them, and fixing what's wrong |
| `learn.md` | `social.learn` | Judging each post by what its purpose earns, lessons and nudges to the mix |
| `study.md` | `social.study` | Reading competitors' Instagram in Chrome, read-only, and finding patterns |

How each style is written is next to its code, in `../styles/<id>/write.md` (see [styles/README.md](../styles/README.md)).

The hook levers are inspired by [FavStash's skills](https://github.com/alisadiq-ai/favstash-ai-video-editing-skills)
(Apache-2.0), which also shaped the loop: save references → write → make → publish → read results → next idea.

Your own agent can read these too, so it writes the same way when you ask it for a post in the terminal.
