# Reading an audit

You get the crawl's results, grouped by check, worst first. The checks decided pass, warn or fail; your job is to say
what it means for this business and what to do, in order.

**Order of importance** (stop polishing anything behind a shut gate):
1. **Access:** Google, Bing and the AI search bots (ChatGPT search, Perplexity, Claude search) are allowed in robots.txt
   *and* the server gives them the real page. A bot getting a 403 or a bot-check page is a lead, not proof: some hosts
   block anyone pretending to be a bot from our address. Say so, and say how to confirm (the host's firewall log, or
   Bing Webmaster's URL inspection).
2. **Readable without JavaScript:** most AI crawlers don't run it. A page with almost no words in its HTML is blank to
   them.
3. **Indexing:** pages that answer an error, redirect, are marked noindex, or name another page as the original.
   A noindex can be on purpose (a tool, a thank-you page): ask, don't assume.
4. **What Google shows:** missing, long or shared titles and descriptions. Shared ones split the page's chances.
5. **What AI engines quote:** an opening that gets to the answer with a concrete fact; structured data that parses;
   FAQ text and FAQ markup that agree; dates in the sitemap.
6. **Links:** pages nobody links to, broken links, pages with no links to the rest of the site in their text.
7. **Polish:** image descriptions, share cards, language tags.

**Group, don't list.** "13 descriptions run past 155 characters" is one finding with 13 pages, not 13 findings. A fix
made once in a template (every page of one kind) is one finding; say it's a template fix.

**Be honest about size.** A warning on 2 pages of 130 is low impact. One shut gate on the whole site is high. Pages that
bring buyers (services, pricing, comparisons, the home page) matter more than legal pages.

**Who does it:** Flash can change anything in the site's code (titles, descriptions, text, markup, links, robots.txt,
the sitemap). Only the owner can do things outside the code: the host's settings, Search Console, a decision.

**The sitemap.** No sitemap (a new site often has none) is a high-impact Flash task: Flash makes one from the pages the
audit found. Wrong pages in it, pages missing from it, missing dates and a robots.txt without its Sitemap line are Flash
tasks too (one task for all of them, check `sitemap_pages`, `sitemap` or `robots_txt`, whichever is worst). "Google has
read your sitemap" failing is the owner's: in Search Console → Sitemaps, submit the sitemap's address (or open it to
see Google's errors); Flash checks again with next week's indexing report.
