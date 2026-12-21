# Creators

A creator built a tool or a workflow (a generator, a set of AI video steps, a script) and posts what it makes. With
Creators, anyone who sees the post can get one made for them, without the creator sharing the code: the creator's
own agent makes it with the creator's own tool, on the creator's computer.

**FlashForward helps creators reach buyers and does the busywork. The creator makes the asset, accepts every order and
approves every result.** Nothing is made before they accept, and nothing reaches the buyer before they approve.

## The flow

1. **A style.** In Creators → Sell, add one from an agent session (Flash reads it and writes the recipe) or from a
   ready recipe. The recipe (`SKILL.md`) stays on this computer.
2. **Online.** Connect **FlashForward Creators** (Connectors, with the creator key you get by joining on flashforward.site/creators), then **Put it online**
   on the style: its link name, your post on X, how people get it (quote, reply, post the link, repost or follow; any
   one or all), a reply word, and the free orders a day. You get `flashforward.site/c/<you>/<style>`; post it.
3. **An order.** A buyer opens the link, fills in what the style needs (and up to 3 files), shares as asked and pastes
   their post's link. The site checks it with X's public oEmbed (no key): the post exists, isn't yours, and quotes or
   replies to your post, links to the page, or mentions you. Repost and follow are on trust. The buyer gets a private
   order page.
4. **Here.** Within ~10 s the order shows in Sell → Requests and in Ready for you. **Accept** or **Decline**.
5. **The job.** Accept downloads the buyer's files into the job's `inbox/` and starts your agent in the style's
   workspace with the recipe. It asks you when it needs you, and ends with a file. **Send to the buyer** uploads it;
   their order page shows it to download, and their files are deleted from this computer.

## What goes online

Only for a business that connected FlashForward Creators (src/online.ts). This computer only calls out.

| When | What is sent to flashforward.site |
|---|---|
| Connecting | The creator token, to check it (`me`) |
| Every 10 s | A request for new orders (`inbox`), then each order's id with `seen` |
| Put it online | The style's link name, name, one line, kind (video, picture…), what buyers fill in (names, why, required), the sample file and a still of it, and the options (ways, any or all, your post's link, reply word, free a day) |
| Accept / Decline | The order's id, the new state and your note |
| Send to the buyer | The finished file and your note |

Never sent: the recipe, prompts, the agent's chat, tools, keys, your files or anything about your business.

On the site (`../flashforward/api/creators.js`): creators (handle, name, X handle, a hash of the token), styles (the
listing above), orders (what the buyer filled in, their files, their shares and X handle, the state, the result).
