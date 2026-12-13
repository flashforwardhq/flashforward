// The checks: what the crawl found → pass / warn / fail, per page and for the whole site. Plain code, so it's free to run
// every week and the same site always gets the same answer. Each check says what it looks at in words an owner gets;
// Claude explains the failures afterwards (the audit step), it doesn't decide them.
import { BOTS, siteProfiles, type PageFacts, type SiteFacts } from './crawl.ts';

export type Result = { check: string; page: string; status: 'pass' | 'warn' | 'fail'; detail: string };
type Def = { label: string; group: 'access' | 'index' | 'page' | 'content' | 'links' | 'ai' | 'trust'; about: string };

export const CHECKS: Record<string, Def> = {
  robots_txt: { group: 'access', label: 'robots.txt is there', about: 'The file that tells crawlers what they may read.' },
  search_bots: { group: 'access', label: 'Google and Bing can crawl the site', about: 'robots.txt allows Googlebot and Bingbot, and the server gives them the real page.' },
  ai_bots: { group: 'ai', label: 'AI search engines can read the site', about: 'ChatGPT search, Perplexity and Claude search are allowed in robots.txt and get the real page, not a block.' },
  ai_training: { group: 'ai', label: 'AI training crawlers', about: 'Whether GPTBot, ClaudeBot and Google-Extended may use the site to train models. A choice, not an error.' },
  llms_txt: { group: 'ai', label: 'llms.txt is there', about: 'A plain-text map of the site for AI tools at /llms.txt.' },
  sitemap: { group: 'index', label: 'The sitemap lists your pages with dates', about: 'A sitemap Google can find, with a last-changed date on each page.' },
  // 1.18.0 (owner's call 2026-12-12): the sitemap's pages are the right ones, and Google has it.
  sitemap_pages: { group: 'index', label: 'The sitemap lists the right pages', about: 'Every page that should be found is in the sitemap, and nothing in it redirects, is missing, is marked noindex or names another page as the original.' },
  sitemap_google: { group: 'index', label: 'Google has read your sitemap', about: 'The sitemap is submitted in Search Console (Sitemaps) and Google reads it without errors.' },
  status: { group: 'index', label: 'The page loads', about: 'The page answers 200, not an error or a redirect.' },
  noindex: { group: 'index', label: 'Google may index the page', about: 'No “noindex” tag or header keeping it out of Google.' },
  canonical: { group: 'index', label: 'The page names itself as the original', about: 'A canonical link that points to the page itself.' },
  title: { group: 'page', label: 'A title of the right length, its own', about: 'The blue link in Google: 15–65 characters, not shared with another page.' },
  description: { group: 'page', label: 'A description of the right length, its own', about: 'The text under the link in Google: 70–160 characters, not shared with another page.' },
  h1: { group: 'page', label: 'One main heading', about: 'Exactly one H1 saying what the page is about.' },
  lang: { group: 'page', label: 'The page says its language', about: 'A lang attribute on the page.' },
  social: { group: 'page', label: 'A preview for sharing', about: 'og:title and og:image, so links shared in chats and social posts show a card.' },
  images_alt: { group: 'page', label: 'Images are described', about: 'Every image has alt text (empty for decoration).' },
  in_html: { group: 'ai', label: 'The text is in the page, not loaded later', about: 'The words are in the HTML, so crawlers that don’t run JavaScript (most AI ones) read them.' },
  thin: { group: 'content', label: 'Enough to answer the search', about: 'At least 300 words of real content on the page.' },
  opening: { group: 'content', label: 'Opens with the answer', about: 'Under the main heading, 40–60 words that answer the page’s question straight away, with one real number (a price, a count, a time), so Google and AI engines can quote it.' },
  schema: { group: 'ai', label: 'Structured data that works', about: 'JSON-LD that parses, so Google and AI engines know what the page is.' },
  faq: { group: 'ai', label: 'FAQ text and FAQ markup agree', about: 'A page with questions and answers has FAQPage markup, and every marked-up question is on the page.' },
  text_links: { group: 'links', label: 'Linked from its own text', about: 'At least 2 links to other pages of the site inside the page’s content.' },
  orphan: { group: 'links', label: 'Other pages link to it', about: 'At least one other page of the site links here, so crawlers and readers find it.' },
  broken_links: { group: 'links', label: 'No broken links to your own pages', about: 'Every link to another page of the site works.' },
  // Site-wide links and structured data (2026-11-29): the pages that matter get links, every page is near the home
  // page, and the structured data says who the business is and where each page sits.
  target_links: { group: 'links', label: 'Pages you want to rank are well linked', about: 'The page meant to rank for each target search is linked from at least 3 other pages of the site inside their text (menu and footer links don’t count), in words people search.' },
  depth: { group: 'links', label: 'Close to the home page', about: 'Every page can be reached in 3 clicks or fewer from the home page, following the site’s own links.' },
  schema_home: { group: 'ai', label: 'The home page says who you are', about: 'Organization (or LocalBusiness) and WebSite structured data on the home page: the name, logo, links and site search engines and AI use to know the business.' },
  breadcrumbs: { group: 'ai', label: 'Pages say where they sit', about: 'BreadcrumbList structured data on inner pages, so Google shows the path (Home › Guides › …) and understands the site’s structure.' },
  // Trust (E-E-A-T, 2026-11-30): what Google's quality raters look for first: who is behind the site, who wrote each
  // page and when, how comparisons were made, and nothing on the site that's out of date or contradicts itself.
  trust_pages: { group: 'trust', label: 'Who you are and how to reach you', about: 'About, Contact, Privacy and Terms pages, linked from every page (usually the footer). Google’s raters start every review by finding who is responsible for the site.' },
  byline: { group: 'trust', label: 'Articles say who wrote them', about: 'Each article, guide or comparison names its author on the page and in its structured data, linked to a page that says who they are. Never a made-up name or photo.' },
  dates: { group: 'trust', label: 'Articles show when they were written and updated', about: 'A date the reader can see, and datePublished / dateModified in the structured data. The date moves only when the content really changes.' },
  comparison: { group: 'trust', label: 'Comparisons say how they compared', about: 'Every “best”, “vs” or “alternatives” page explains its method (criteria, sources, date) and says so when your own product is one of the options.' },
  profiles: { group: 'trust', label: 'Your profiles are linked and work', about: 'Links to your real profiles (social, app stores) on the site, the same ones in the Organization structured data (sameAs), and every one still answers.' },
  expired: { group: 'trust', label: 'Nothing on the site is out of date', about: 'No offer or deadline that has already passed (“till 14 Nov”), and a current copyright year.' },
  figures: { group: 'trust', label: 'Your numbers agree across pages', about: 'The figures the site gives about itself (users, downloads, languages, years in business) are the same on every page.' },
};

const short = (list: string[], n = 4) => list.slice(0, n).join(', ') + (list.length > n ? ` and ${list.length - n} more` : '');

/** Pages that are articles, guides or comparisons: the ones that need an author and a date. Not the home page, legal or
 *  contact pages, or tools. */
const LEGAL = /\/(privacy|terms|refund|cancellation|shipping|returns?|legal|cookies?|disclaimer|child-safety|imprint|impressum|contact|about|login|signup|account|cart|checkout)(\/|$|-)/i;
export const isComparison = (p: PageFacts) => /\b(best|top \d+|vs|versus|alternatives?|compared|comparison|reviews?)\b/i.test(`${p.path.replace(/[-/_]/g, ' ')} ${p.title} ${p.h1[0] ?? ''}`);
export const isArticle = (p: PageFacts) => {
  const path = p.path.replace(/\/$/, '') || '/';
  if (path === '/' || LEGAL.test(`${path}/`)) return false;
  return p.schema.some((s) => /^(Article|BlogPosting|NewsArticle|TechArticle|Review|HowTo)$/.test(s)) || isComparison(p)
    || /\/(blog|guides?|articles?|news|posts?|learn|resources|insights)\//i.test(`${path}/`) || (p.mainWords >= 700 && p.h2 >= 3);
};
const NEEDED: [string, RegExp][] = [['About', /^\/(about|about-us|our-story|company|team|who-we-are)\/?$/i], ['Contact', /^\/(contact|contact-us|support|help)\/?$/i], ['Privacy', /^\/(privacy|privacy-policy)\/?$/i], ['Terms', /^\/(terms|terms-of-service|terms-and-conditions|tos|conditions)\/?$/i]];

export type CheckContext = {
  targets?: { keyword: string; page: string }[];
  /** The business's names, to see when a comparison includes its own product. */
  brands?: string[];
  /** How the owner wants articles signed (their answer in Ready for you): a person, the company, or no bylines. */
  byline?: '' | 'person' | 'company' | 'none';
  /** Last audit's date and text fingerprint per page, to catch a date that moved without a real change. */
  before?: Record<string, { date?: string; hash?: string }>;
  /** What Search Console says about the site's sitemaps (1.18.0), read by the indexing check; absent when it wasn't. */
  gscSitemaps?: GscSitemaps;
};
export type GscSitemaps = { at: string; list: { path: string; lastDownloaded?: string; errors?: number; warnings?: number; pending?: boolean; status?: string }[] };
const pathKey = (p: string) => { try { p = new URL(p, 'https://x.invalid').pathname; } catch { /* a path */ } return p.replace(/\/+$/, '') || '/'; };
const sameFile = (a: string, b: string) => { try { const x = new URL(a), y = new URL(b); return x.hostname.replace(/^www\./, '') === y.hostname.replace(/^www\./, '') && x.pathname === y.pathname; } catch { return a === b; } };

export function runChecks(site: SiteFacts, pages: PageFacts[], ctx: CheckContext = {}): Result[] {
  const out: Result[] = [];
  const add = (check: string, page: string, status: Result['status'], detail: string) => out.push({ check, page, status, detail });

  // ---------- the whole site
  // robots.txt is where crawlers look for the sitemap (1.18.0: it says where it is).
  const smLine = /^\s*sitemap\s*:/im.test(site.robots);
  const smAt = site.sitemap.files[0] ?? `${site.url}/sitemap.xml`;
  add('robots_txt', '', site.robotsFound && smLine ? 'pass' : 'warn', !site.robotsFound ? 'No robots.txt. Crawlers read everything, but there’s no place to point them at the sitemap.'
    : !smLine ? `robots.txt doesn’t say where the sitemap is. Add the line “Sitemap: ${smAt}”${site.sitemap.pages ? '' : ' once there is one'}.` : 'Found, and it points to the sitemap.');
  const bot = (t: string) => site.bots[t] ?? { allowed: true };
  const blockedBy = (list: string[]) => list.filter((t) => !bot(t).allowed);
  const refusedBy = (list: string[]) => list.filter((t) => bot(t).note);
  const search = ['Googlebot', 'Bingbot'];
  const sb = blockedBy(search), sr = refusedBy(search);
  add('search_bots', '', sb.length || sr.length ? 'fail' : 'pass', sb.length || sr.length
    ? [sb.length && `robots.txt blocks ${sb.map((t) => BOTS[t].name).join(' and ')}`, sr.length && sr.map((t) => `${BOTS[t].name} ${bot(t).note}`).join('; ')].filter(Boolean).join('. ') + '.'
    : 'Both allowed, and both get the page.');
  const ai = ['OAI-SearchBot', 'ChatGPT-User', 'PerplexityBot', 'Claude-SearchBot'];
  const ab = blockedBy(ai), ar = refusedBy(ai);
  add('ai_bots', '', ab.length || ar.length ? 'fail' : 'pass', ab.length || ar.length
    ? [ab.length && `robots.txt blocks ${ab.map((t) => BOTS[t].name).join(', ')}`, ar.length && ar.map((t) => `${BOTS[t].name} ${bot(t).note}`).join('; ')].filter(Boolean).join('. ') + '.'
    : 'ChatGPT search, Perplexity and Claude search are allowed and get the page.');
  const tr = ['GPTBot', 'ClaudeBot', 'Google-Extended'], tb = blockedBy(tr);
  add('ai_training', '', 'pass', tb.length ? `You block ${tb.map((t) => BOTS[t].name).join(', ')}. That keeps your pages out of model training; it doesn’t stop AI search from citing you.` : 'Allowed. Models may learn from your pages, which can help them know your brand.');
  add('llms_txt', '', site.llms ? 'pass' : 'warn', site.llms ? 'Found.' : 'No /llms.txt. It’s cheap to add, and some AI tools read it to understand the site.');
  const sm = site.sitemap;
  add('sitemap', '', !sm.pages ? 'fail' : sm.lastmod < sm.pages * 0.5 ? 'warn' : 'pass',
    !sm.pages ? `No sitemap found (robots.txt’s Sitemap line, /sitemap.xml, /sitemap-index.xml, /sitemap_index.xml). Google and AI engines then find pages only by following links: ${pages.filter((p) => p.status === 200).length} found that way here.` : sm.lastmod < sm.pages * 0.5 ? `${sm.pages} pages, but ${sm.lastmod ? `only ${sm.lastmod} have` : 'none has'} a last-changed date. Dates tell Google and AI engines what’s fresh.` : `${sm.pages} pages, with dates.`);

  // The right pages in it (1.18.0): nothing that redirects, fails, is noindex or names another page as the original;
  // every page that loads and may be indexed.
  if (sm.pages) {
    const listed = new Set((sm.paths ?? []).map(pathKey));
    const why = (p: PageFacts) => p.status === 0 || p.status >= 400 ? `doesn’t load (${p.status || p.error || 'no answer'})`
      : p.finalUrl && pathKey(p.finalUrl) !== pathKey(p.url) ? `redirects to ${pathKey(p.finalUrl)}`
      : p.noindex ? 'is marked noindex' : p.canonical && pathKey(p.canonical) !== pathKey(p.path) ? `names ${pathKey(p.canonical)} as the original` : '';
    const bad = pages.filter((p) => listed.has(pathKey(p.path)) && why(p)).map((p) => `${pathKey(p.path)} ${why(p)}`);
    const missing = pages.filter((p) => !listed.has(pathKey(p.path)) && !why(p) && p.status === 200).map((p) => pathKey(p.path));
    add('sitemap_pages', '', bad.length ? 'fail' : missing.length ? 'warn' : 'pass', [
      bad.length && `The sitemap lists ${bad.length} page${bad.length > 1 ? 's' : ''} it shouldn’t: ${short(bad)}.`,
      missing.length && `${missing.length} page${missing.length > 1 ? 's' : ''} that load${missing.length > 1 ? '' : 's'} and may be indexed ${missing.length > 1 ? 'aren’t' : 'isn’t'} in it: ${short(missing)}.`,
    ].filter(Boolean).join(' ') || `All ${sm.pages} pages in it load and may be indexed, and every page found is in it.`);
  }
  // Google has it (1.18.0): from Search Console's Sitemaps report, when the indexing check read it.
  const g = ctx.gscSitemaps;
  if (g && sm.pages) {
    const mine = g.list.filter((x) => sm.files.some((f) => sameFile(f, x.path)) || sm.files.length === 0);
    const errs = mine.filter((x) => (x.errors ?? 0) > 0 || /error|couldn.t|could not/i.test(x.status ?? ''));
    const day = (d?: string) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '');
    add('sitemap_google', '', !mine.length ? 'warn' : errs.length ? 'warn' : 'pass',
      !mine.length ? `Search Console has no sitemap for this site${g.list.length ? ` (it has ${short(g.list.map((x) => x.path), 2)})` : ''}. In Search Console → Sitemaps, submit ${smAt}.`
        : errs.length ? `Google found problems in ${short(errs.map((x) => `${x.path}${x.errors ? ` (${x.errors} error${x.errors > 1 ? 's' : ''})` : x.status ? ` (${x.status})` : ''}`), 2)}. Open it in Search Console → Sitemaps to see them.`
          : `Google has it${mine.some((x) => x.lastDownloaded) ? `, last read ${day(mine.map((x) => x.lastDownloaded).filter(Boolean).sort().at(-1))}` : ''}${mine.some((x) => x.pending) ? ' (still waiting to be read)' : ''}.`);
  }

  // ---------- every page
  const ok = pages.filter((p) => p.status === 200 && p.finalUrl.replace(/\/$/, '') === p.url.replace(/\/$/, ''));
  const dupes = (key: (p: PageFacts) => string) => {
    const m = new Map<string, string[]>();
    for (const p of ok) { const k = key(p).trim().toLowerCase(); if (k) m.set(k, [...(m.get(k) ?? []), p.path]); }
    return m;
  };
  const titles = dupes((p) => p.title), descs = dupes((p) => p.description);
  const status = new Map(pages.map((p) => [p.path.replace(/\/$/, '') || '/', p.status]));
  const linkedFrom = new Map<string, number>();
  for (const p of ok) for (const l of new Set(p.links)) { const k = l.replace(/\/$/, '') || '/'; if (k !== (p.path.replace(/\/$/, '') || '/')) linkedFrom.set(k, (linkedFrom.get(k) ?? 0) + 1); }

  for (const p of pages) {
    const path = p.path;
    if (p.status !== 200) { add('status', path, 'fail', p.status ? `Answers ${p.status}.` : `Didn’t load (${p.error}).`); continue; }
    const moved = p.finalUrl.replace(/\/$/, '') !== p.url.replace(/\/$/, '');
    add('status', path, moved ? 'warn' : 'pass', moved ? `Redirects to ${new URL(p.finalUrl).pathname}. The sitemap should list the final address.` : 'Loads.');
    if (moved) continue;
    add('noindex', path, p.noindex ? 'fail' : 'pass', p.noindex ? 'Marked noindex, so Google leaves it out. Remove the tag if the page should be found.' : 'Indexable.');
    const canon = p.canonical ? (() => { try { return new URL(p.canonical, p.url).pathname.replace(/\/$/, ''); } catch { return '?'; } })() : '';
    add('canonical', path, !p.canonical ? 'warn' : canon !== path.replace(/\/$/, '') ? 'warn' : 'pass', !p.canonical ? 'No canonical link.' : canon !== path.replace(/\/$/, '') ? `Says the original is ${p.canonical}.` : 'Points to itself.');
    const tl = p.title.length, td = titles.get(p.title.trim().toLowerCase()) ?? [];
    add('title', path, !tl ? 'fail' : td.length > 1 ? 'fail' : tl < 15 || tl > 65 ? 'warn' : 'pass',
      !tl ? 'No title.' : td.length > 1 ? `Same title as ${short(td.filter((x) => x !== path))}.` : tl > 65 ? `${tl} characters; Google cuts it around 60.` : tl < 15 ? `${tl} characters; too short to say what the page is.` : `${tl} characters.`);
    const dl = p.description.length, dd = descs.get(p.description.trim().toLowerCase()) ?? [];
    add('description', path, !dl ? 'warn' : dd.length > 1 ? 'warn' : dl < 70 || dl > 160 ? 'warn' : 'pass',
      !dl ? 'No description; Google writes its own snippet.' : dd.length > 1 ? `Same description as ${short(dd.filter((x) => x !== path))}.` : dl > 160 ? `${dl} characters; Google cuts it around 155.` : dl < 70 ? `${dl} characters; room to say more.` : `${dl} characters.`);
    add('h1', path, p.h1.length === 1 ? 'pass' : 'warn', p.h1.length === 1 ? `“${p.h1[0].slice(0, 80)}”` : p.h1.length ? `${p.h1.length} main headings; keep one.` : 'No main heading.');
    add('lang', path, p.lang ? 'pass' : 'warn', p.lang ? p.lang : 'No lang attribute.');
    add('social', path, p.ogTitle && p.ogImage ? 'pass' : 'warn', p.ogTitle && p.ogImage ? 'Has a share card.' : `No ${[!p.ogTitle && 'og:title', !p.ogImage && 'og:image'].filter(Boolean).join(' or ')}.`);
    add('images_alt', path, p.noAlt ? 'warn' : 'pass', p.noAlt ? `${p.noAlt} of ${p.images} images have no alt text.` : p.images ? `All ${p.images} images described.` : 'No images.');
    add('in_html', path, p.words < 80 ? 'fail' : 'pass', p.words < 80 ? `Only ${p.words} words in the HTML. The page is probably drawn by JavaScript, so most AI crawlers see it nearly empty.` : `${p.words} words in the HTML.`);
    add('thin', path, p.mainWords < 300 ? 'warn' : 'pass', p.mainWords < 300 ? `${p.mainWords} words of content.` : `${p.mainWords} words of content.`);
    // Answer first: a paragraph under the main heading that says what the page answers, with a real number in it.
    const op = p.opening, ow = (op.match(/[\p{L}\p{N}]+/gu) ?? []).length;
    const head50 = op.split(/\s+/).slice(0, 50).join(' ');
    const hasNum = (head50.match(/\d[\d,.]*/g) ?? []).some((x) => !/^(19|20)\d\d$/.test(x.replace(/[,.]$/, '')));
    const filler = /^(welcome|in today'?s|are you (looking|searching)|have you ever|looking for|whether you|when it comes to)\b/i.test(op);
    const why = ow < 20 ? `No answer paragraph under the main heading (${ow} words before the first subheading; aim for 40–60).`
      : p.firstWords > 100 ? `The first paragraph is ${p.firstWords} words: a wall before the answer. Aim for 40–60.`
      : filler ? `Opens with a warm-up (“${op.split(/\s+/).slice(0, 6).join(' ')}…”) instead of the answer.`
      : !hasNum ? `No number in the opening (a price, a count, a time). One concrete figure makes it quotable: “${op.slice(0, 110)}…”` : '';
    add('opening', path, why ? 'warn' : 'pass', why || `“${op.slice(0, 120)}${op.length > 120 ? '…' : ''}”`);
    add('schema', path, p.schemaErrors ? 'fail' : p.schema.length ? 'pass' : 'warn', p.schemaErrors ? `${p.schemaErrors} block${p.schemaErrors > 1 ? 's' : ''} of structured data don’t parse, so Google ignores them.` : p.schema.length ? p.schema.join(', ') : 'No structured data.');
    if (p.faqQuestions.length || p.faqOnPage) {
      const text = p.text.toLowerCase().replace(/\s+/g, ' ');
      const missing = p.faqQuestions.filter((q) => !text.includes(q.toLowerCase().replace(/\s+/g, ' ').slice(0, 60)));
      add('faq', path, !p.faqQuestions.length ? 'warn' : missing.length ? 'warn' : 'pass',
        !p.faqQuestions.length ? 'Has questions and answers but no FAQPage markup.' : missing.length ? `${missing.length} marked-up question${missing.length > 1 ? 's aren’t' : ' isn’t'} on the page: “${missing[0].slice(0, 80)}”` : `${p.faqQuestions.length} questions, all on the page.`);
    }
    add('text_links', path, p.textLinks < 2 ? 'warn' : 'pass', p.textLinks < 2 ? `${p.textLinks} link${p.textLinks === 1 ? '' : 's'} to your other pages in the content.` : `${p.textLinks} links to your other pages.`);
    const key = path.replace(/\/$/, '') || '/';
    if (key !== '/') add('orphan', path, linkedFrom.get(key) ? 'pass' : 'warn', linkedFrom.get(key) ? `Linked from ${linkedFrom.get(key)} page${linkedFrom.get(key)! > 1 ? 's' : ''}.` : 'No other page links here.');
    const broken = [...new Set(p.links)].filter((l) => { const s = status.get(l.replace(/\/$/, '') || '/'); return s !== undefined && s >= 400; });
    add('broken_links', path, broken.length ? 'fail' : 'pass', broken.length ? `Links to ${short(broken)}, which ${broken.length > 1 ? 'don’t' : 'doesn’t'} load.` : 'All links to your pages work.');
  }

  // ---------- links and structured data across the site
  const norm = (s: string) => s.replace(/\/$/, '') || '/';
  // Clicks from the home page: breadth-first over the site's own links.
  const linksOf = new Map(ok.map((p) => [norm(p.path), [...new Set(p.links.map(norm))]]));
  const depth = new Map<string, number>([['/', 0]]);
  for (let queue = ['/']; queue.length;) {
    const next: string[] = [];
    for (const u of queue) for (const l of linksOf.get(u) ?? []) if (!depth.has(l)) { depth.set(l, depth.get(u)! + 1); next.push(l); }
    queue = next;
  }
  if (linksOf.has('/')) for (const p of ok) {
    const k = norm(p.path); if (k === '/') continue;
    const d = depth.get(k);
    add('depth', p.path, d === undefined ? 'warn' : d > 3 ? 'warn' : 'pass', d === undefined ? 'Can’t be reached from the home page by following links.' : d > 3 ? `${d} clicks from the home page; aim for 3 or fewer.` : `${d} click${d > 1 ? 's' : ''} from the home page.`);
  }
  // Which pages link to each page from their own text (not the menu or footer).
  const bodyFrom = new Map<string, Set<string>>();
  for (const p of ok) for (const a of p.anchors ?? []) if (a.body) { const to = norm(a.to), from = norm(p.path); if (to !== from) { if (!bodyFrom.has(to)) bodyFrom.set(to, new Set()); bodyFrom.get(to)!.add(from); } }
  // The pages meant to rank for the target searches.
  for (const t of ctx.targets ?? []) {
    if (!t.page || !t.page.startsWith('/')) continue;
    const k = norm(t.page);
    if (!linksOf.has(k)) continue; // not crawled (or not a page that loads)
    // Only links in other pages' own text count (2026-12-05): a menu or footer link sits on every page and tells
    // Google little about what this page is for.
    const n = bodyFrom.get(k)?.size ?? 0, menu = Math.max(0, (linkedFrom.get(k) ?? 0) - n);
    const tail = menu ? ` (${menu} more only in the menu or footer, which count for little)` : '';
    add('target_links', t.page, n < 3 ? 'warn' : 'pass', n < 3 ? `The page for “${t.keyword}” is linked from ${n} other page${n === 1 ? '' : 's'} in their text${tail}. Links from 3 or more related pages, inside their text and in words people search, tell Google it matters.` : `The page for “${t.keyword}” is linked from ${n} pages in their text${tail}.`);
  }
  // Who the business is (home page) and where each page sits (breadcrumbs).
  const home = ok.find((p) => norm(p.path) === '/');
  if (home) {
    const org = home.schema.some((s) => /^(Organization|Corporation|LocalBusiness|OnlineBusiness|OnlineStore|Store|ProfessionalService|.*Business)$/.test(s));
    const web = home.schema.includes('WebSite');
    add('schema_home', '/', org && web ? 'pass' : 'warn', org && web ? 'Organization and WebSite structured data.' : `Missing ${[!org && 'Organization (who the business is: name, logo, social links)', !web && 'WebSite (the site’s name)'].filter(Boolean).join(' and ')}.`);
  }
  for (const p of ok) {
    if (norm(p.path) === '/') continue;
    add('breadcrumbs', p.path, p.schema.includes('BreadcrumbList') ? 'pass' : 'warn', p.schema.includes('BreadcrumbList') ? 'Has breadcrumbs.' : 'No BreadcrumbList structured data.');
  }
  trustChecks(site, ok, ctx, add, linkedFrom);
  return out;
}

// ---------- trust (E-E-A-T)
function trustChecks(site: SiteFacts, ok: PageFacts[], ctx: CheckContext, add: (check: string, page: string, status: Result['status'], detail: string) => void, linkedFrom: Map<string, number>) {
  if (!ok.length) return;
  const norm = (s: string) => s.replace(/\/$/, '') || '/';
  // Who is behind the site: the pages exist and most pages link to them.
  const missing: string[] = [], thin: string[] = [];
  for (const [name, re] of NEEDED) {
    const page = ok.find((p) => re.test(norm(p.path))) ?? null;
    const linkers = ok.filter((p) => p.links.some((l) => re.test(norm(l)))).length;
    if (!page && !linkers) missing.push(name);
    else if (linkers < ok.length * 0.8) thin.push(`${name} (linked from ${linkers} of ${ok.length} pages)`);
  }
  add('trust_pages', '', missing.length ? 'fail' : thin.length ? 'warn' : 'pass', missing.length ? `No ${missing.join(', ')} page found.${thin.length ? ` Not linked from most pages: ${thin.join(', ')}.` : ''} Readers and Google look for these first.`
    : thin.length ? `Not linked from most pages: ${thin.join(', ')}. Put them in the footer.` : 'About, Contact, Privacy and Terms, linked from every page.');

  const brands = (ctx.brands ?? []).filter((b) => b.length > 2).map((b) => new RegExp(`\\b${b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i'));
  for (const p of ok.filter(isArticle)) {
    const t = p.trust;
    // Who wrote it.
    if (ctx.byline === 'none') add('byline', p.path, 'pass', 'You chose no bylines.');
    else {
      const company = ctx.byline === 'company';
      const named = !!t.byline, marked = !!t.author?.name, linked = !!t.author?.linked;
      const typeOk = !t.author || company || ctx.byline !== 'person' || /Person/i.test(t.author.type);
      const why = !named && !marked ? 'No author on the page or in its structured data.'
        : !named ? `The structured data names ${t.author!.name}, but the page doesn’t show who wrote it.`
        : !marked ? `Shows “${t.byline}”, but the structured data has no author.`
        : !linked ? `${t.author!.name} isn’t linked to a page that says who they are (author url or sameAs).`
        : !typeOk ? `The author is marked as ${t.author!.type || 'text'}, not a Person.` : '';
      add('byline', p.path, why ? 'warn' : 'pass', why || `By ${t.byline || t.author!.name}, linked.`);
    }
    // When.
    const date = t.modified || t.published || t.shown;
    const prev = ctx.before?.[p.path];
    const moved = prev?.date && date && prev.date !== date && prev.hash && prev.hash === t.hash;
    const dwhy = moved ? `The date moved from ${prev!.date} to ${date}, but the text didn’t change. Google treats a date that moves without a real update as a warning sign.`
      : !t.shown && !(t.published || t.modified) ? 'No date on the page or in its structured data.'
      : !t.shown ? 'The structured data has a date, but readers can’t see one.'
      : !(t.published || t.modified) ? `Shows “${t.shown}”, but the structured data has no datePublished / dateModified.` : '';
    add('dates', p.path, dwhy ? 'warn' : 'pass', dwhy || `Updated ${t.shown}.`);
    // How it compared, and whether it says the business is one of the options.
    if (isComparison(p)) {
      const own = brands.some((re) => re.test(p.text));
      const cwhy = [!t.method && 'no section on how the options were compared (criteria, sources, date)', own && !t.disclosure && 'your own product is in it, but the page doesn’t say it’s yours', !t.shown && 'no date the reader can see'].filter(Boolean) as string[];
      add('comparison', p.path, cwhy.length ? 'warn' : 'pass', cwhy.length ? `${cwhy.join('; ').replace(/^./, (c) => c.toUpperCase())}.` : `Explains how it compared${own ? ', says which one is yours' : ''}, dated.`);
    }
  }

  // Profiles: on the site, in the structured data, and still there.
  const prof = siteProfiles(ok);
  const gone = (site.profiles ?? []).filter((x) => x.status === 404 || x.status === 410);
  const notInData = prof.linked.filter((u) => !prof.sameAs.includes(u));
  const pwhy = !prof.all.length ? 'No links to your profiles anywhere on the site, and no sameAs in the Organization structured data. Linking your real profiles helps Google and AI engines know who the business is.'
    : gone.length ? `${gone.length} profile link${gone.length > 1 ? 's' : ''} no longer work${gone.length > 1 ? '' : 's'}: ${short(gone.map((x) => x.url))}.`
    : !prof.sameAs.length ? `The site links ${short(prof.linked)}, but the Organization structured data has no sameAs.`
    : !prof.linked.length ? `The structured data names ${short(prof.sameAs)}, but readers can’t see links to them on the site.`
    : notInData.length ? `Linked on the site but not in the structured data (sameAs): ${short(notInData)}.` : '';
  add('profiles', '', pwhy ? 'warn' : 'pass', pwhy || `${prof.all.length} profiles, linked and in the structured data.`);

  // Out of date: an ended offer (often in the layout, so on every page) and the copyright year.
  const ended = new Map<string, string[]>();
  for (const p of ok) for (const e of p.trust.expired) ended.set(e, [...(ended.get(e) ?? []), p.path]);
  const year = new Date().getFullYear();
  const oldCopy = ok.map((p) => p.trust.copyright).filter((y): y is number => !!y && y < year - (new Date().getMonth() < 1 ? 1 : 0));
  const ewhy = [
    ...[...ended].slice(0, 3).map(([e, ps]) => `“${e.slice(-90)}” has passed (on ${ps.length >= ok.length * 0.5 ? `${ps.length} pages, so probably the layout` : short(ps)})`),
    oldCopy.length && `the copyright says ${Math.max(...oldCopy)}`,
  ].filter(Boolean) as string[];
  add('expired', '', ewhy.length ? 'warn' : 'pass', ewhy.length ? `${ewhy.join('; ').replace(/^./, (c) => c.toUpperCase())}.` : 'No ended offers or old dates found.');

  // The site's own numbers, compared across pages.
  const by = new Map<string, Map<string, string[]>>();
  for (const p of ok) for (const f of p.trust.figures) {
    const m = by.get(f.what) ?? new Map<string, string[]>();
    m.set(f.n.toLowerCase(), [...(m.get(f.n.toLowerCase()) ?? []), p.path]);
    by.set(f.what, m);
  }
  const clash = [...by].filter(([, m]) => m.size > 1).map(([what, m]) => `${what}s: ${[...m].slice(0, 4).map(([n, ps]) => `${n} (${short(ps, 2)})`).join(' vs ')}`);
  const nFig = [...by.values()].reduce((s, m) => s + m.size, 0);
  add('figures', '', clash.length ? 'warn' : 'pass', clash.length ? `Different numbers for the same thing: ${clash.slice(0, 3).join('; ')}. Readers notice; pick the true one everywhere.` : nFig ? 'The figures the site gives about itself agree.' : 'The site gives no figures about itself (users, downloads, years). Real numbers build trust, if you have them.');
  void linkedFrom;
}

/** Results grouped by check, worst first: what Claude reads, and what Analytics shows as site health. */
export function byCheck(results: Result[]) {
  const ids = [...new Set(results.map((r) => r.check))];
  return ids.map((id) => {
    const rs = results.filter((r) => r.check === id);
    const fail = rs.filter((r) => r.status === 'fail'), warn = rs.filter((r) => r.status === 'warn');
    const site = rs.length === 1 && rs[0].page === '';
    return {
      id, ...CHECKS[id], site,
      status: fail.length ? 'fail' as const : warn.length ? 'warn' as const : 'pass' as const,
      pages: site ? 0 : rs.length, fail: fail.length, warn: warn.length,
      detail: site ? rs[0].detail : fail.length || warn.length ? `${fail.length + warn.length} of ${rs.length} pages` : `All ${rs.length} pages`,
      examples: [...fail, ...warn].slice(0, 8).map((r) => ({ page: r.page, detail: r.detail })),
    };
  }).sort((a, b) => ({ fail: 0, warn: 1, pass: 2 }[a.status] - { fail: 0, warn: 1, pass: 2 }[b.status]) || (b.fail + b.warn) - (a.fail + a.warn));
}
