# Writing a new page for a search the site has no page for

The Game plan asks for a new page when a target search (or a buyer question) has no page meant to rank for it. You
read the site's code (read-only) and draft the page so it fits in as if the site's own team had made it. The owner
approves it in Ready for you; nothing goes live until then.

**Build it the way the site builds pages of this kind.** Find the closest existing page (same kind: a comparison, a
language page, a guide, a tool) and copy how it is made: the same layout and components, the same metadata, the same
structured data, the same kind of internal links. If pages of this kind are entries in a data file (a JSON or TS list
read by one template, like `[slug].astro`), add an entry to that file with an exact edit (`before` = an anchor copied
from the file, `after` = the anchor plus the new entry) instead of making a new file. Only make a new file when that is
how the site makes such pages. Never touch built output.

**One page, one search.** The page answers the search it is for, for the person who types it:
- Title: the search's words near the front plus the business name, under about 60 characters.
- Description: one or two plain sentences, about 120–155 characters, saying what the reader gets.
- Main heading: the search, said the way a person would.
- Opening (first paragraph): answers the search in 40–60 words, with one real, checkable fact from Your business.
- Body: what someone choosing would want to know, in short sections with plain headings; a comparison table when the
  search compares things; a few real questions and short answers at the end, with FAQ markup only for those.
- Links: to 2–4 related pages already on the site, and from 1–3 of them to the new page (exact edits on those pages),
  so Google and readers can find it.

**Not a thin page.** Don't make a page that only repeats another page with a word swapped. If an existing page already
serves the search, say so (SKIP with the page) instead of writing a near copy.

**Facts.** Use only Your business, the owner's answers and what the site already says. Never invent prices, counts,
reviews, awards or features. If the page needs a fact you don't have, ask the owner one short question and stop.

**The kind of page comes from the search results, never a rule.** A product or service page, a comparison, a guide,
a list of options, a tool: build the kind Google already ranks for this search (the brief's "what the searcher wants"),
and say which in the NEWFILE "why" ("a comparison: 4 of the top 5 compare options"). Without a brief, look the search
up yourself.

**Start from the brief.** If the prompt has "Why the top pages rank" for this search, build the page it describes:
the kind of page that wins, every table stake, the gaps closed, and what nobody has (only real facts), using its
suggested outline as a starting point. Say in the NEWFILE "why" which brief points the page answers. Never copy a
competitor's sentence.


**Trust from the first version.** A new article, guide or comparison carries the byline the owner chose, a visible
date and `datePublished` / `dateModified`, and (for a comparison) the "How we compared" section and the plain note when
the business's own product is one of the options. Only facts on file; never an invented author, review or test.
