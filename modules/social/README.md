# How Social posts thinks

**Every post has a purpose, an idea serves it, and a style carries it.**

- **Purpose**: what the post is for. One of six: Entertain, Connect, Show, Prove, Teach, Sell ([skills/purposes.md](skills/purposes.md)).
  A post may also have an **ending**: a second, small purpose (Sell, Connect or Show) as a call to action on the last
  slide and in the caption's last line.
- **Idea**: what this one post says, for its purpose: the hook, the point, the product. It cites what it's built on:
  research findings, Your business, lessons.
- **Style**: how it looks: a tweet card, a notes-app page, a chat, a list over photos… ([styles/](styles/README.md)).
  Each style fits some purposes. Flash picks one, writes the content it asks for, FlashForward draws it.

## The loop

| Stage | Who | When | What it makes |
|---|---|---|---|
| Plan | plain code | every heartbeat | Days on the calendar, 4 weeks ahead, each with a purpose and an ending, from the Plan (a goal's mix, or your own counts), spread over the days you post on |
| Research | Claude, `skills/research.md` | weekly, from Thursday | Findings: moments coming up, what buyers say, trends, competitors (`social_notes`) |
| Ideas | Claude, `skills/ideas.md` | when days in the next 9 have none | One idea per day, citing findings |
| Make | Claude (with the website and the web) + Chrome (+ ffmpeg for a Reel), `lib/compose.ts`, the style's `write.md`, `skills/check.md` | the day before | One style picked first; Flash thinks of 3 or 4 ideas and makes the best (a clip style plans the idea and 3 clips for it first, then sees only those); the post written for it, drawn, looked over and fixed; a Reel style's screens become the video → Ready for you |
| You | you | | Approve, edit the words, try another style or ending, or discard with a reason |
| Post | Instagram API | at the day's time | The post, with its link (pictures through ImgBB; a Reel uploaded to Instagram directly) |
| Measure | plain code | 48 hours and 7 days after | Reach, likes, saves, shares, comments (`social_metrics`) |
| Learn | Claude, `skills/learn.md` | weekly, Sunday | Lessons (in `social/lessons.md`) and nudges to the mix of purposes |

What you approve, edit, restyle or discard (and why) goes into `social/lessons.md` too, and every step reads it.

## What's in this folder

| Path | What it is |
|---|---|
| `module.ts` | The tool: its steps (research, ideas, write_post, publish, measure, learn…), `plan()`, the dashboard's state, routes |
| `lib/` | `plan.ts` (purposes and the week pattern, plain code), `data.ts` (its tables), `styles.ts` (loading and drawing styles), `reel.ts` (a timeline → an MP4 with ffmpeg) |
| `skills/` | What each step puts in front of Claude |
| `styles/` | One folder per style, plus `kit.ts` (shared layout pieces) and `coming.json` (styles not built yet) |
| `page.ts` | The Social posts pages in the dashboard |
