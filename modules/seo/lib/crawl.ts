// The crawl: fetch every page in the sitemap the way a browser does, read what matters for search and AI answers out of
// the HTML (no JavaScript runs, which is what most AI crawlers see too), and check how the site treats Google's and the
// AI engines' bots: robots.txt, and whether the server answers them. Plain code, no model, no dependencies.
import { sitemapInfo } from './site.ts';

const BROWSER = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
/** The bots that matter: robots.txt name → the user agent they send. */
export const BOTS: Record<string, { name: string; ua: string; kind: 'search' | 'ai-search' | 'ai-training' }> = {
  Googlebot: { name: 'Google', kind: 'search', ua: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' },
  Bingbot: { name: 'Bing (and ChatGPT search results)', kind: 'search', ua: 'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)' },
  'OAI-SearchBot': { name: 'ChatGPT search', kind: 'ai-search', ua: 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; OAI-SearchBot/1.0; +https://openai.com/searchbot' },
  'ChatGPT-User': { name: 'ChatGPT reading a page for a user', kind: 'ai-search', ua: 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot' },
  PerplexityBot: { name: 'Perplexity', kind: 'ai-search', ua: 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)' },
  'Claude-SearchBot': { name: 'Claude search', kind: 'ai-search', ua: 'Mozilla/5.0 (compatible; Claude-SearchBot/1.0; +https://www.anthropic.com)' },
  GPTBot: { name: 'OpenAI training', kind: 'ai-training', ua: 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.2; +https://openai.com/gptbot' },
  ClaudeBot: { name: 'Anthropic training', kind: 'ai-training', ua: 'Mozilla/5.0 (compatible; ClaudeBot/1.0; +claudebot@anthropic.com)' },
  'Google-Extended': { name: 'Gemini training', kind: 'ai-training', ua: '' }, // a robots.txt token only; Google crawls with Googlebot
};

export type Anchor = { to: string; text: string; body: boolean };
export type PageFacts = {
  url: string; path: string; status: number; finalUrl: string; ms: number; bytes: number; error?: string;
  /** How the audit came to read it (1.18.0): listed (the pages mapped in setup), the sitemap, or a link on a page it read. */
  foundBy?: 'listed' | 'sitemap' | 'link';
  title: string; description: string; canonical: string; noindex: boolean; lang: string;
  h1: string[]; h2: number; words: number; mainWords: number; opening: string; firstWords: number;
  schema: string[]; schemaErrors: number; faqQuestions: string[]; faqOnPage: boolean;
  images: number; noAlt: number; links: string[]; textLinks: number; ogTitle: boolean; ogImage: boolean;
  /** Every link to the site's own pages, with its words and whether it sits in the page's own text (`body`: the main
   *  content, not the menu, header, footer or a sidebar). The internal links track reads these (lib/links.ts). */
  anchors: Anchor[];
  text: string;
  /** Trust signals (E-E-A-T, 2026-11-30): who wrote it, when, how it was compared, who's behind the site. */
  trust: TrustFacts;
};
export type TrustFacts = {
  /** A byline in the page's text ("By Asha Rao", rel=author, an author/byline element). */
  byline: string;
  /** The author in the structured data of an Article / BlogPosting / Review: name, Person or Organization, and whether
   *  it links to a page or profile that says who they are (url or sameAs). */
  author: { name: string; type: string; linked: boolean } | null;
  published: string; modified: string;
  /** A date the reader can see ("Last updated: 26 September 2026"). */
  shown: string;
  /** "How we compared / tested / chose…", "Our method". */
  method: boolean;
  /** "X is our app", "we make…", an affiliate or sponsor note. */
  disclosure: boolean;
  /** Links to the business's profiles (Instagram, LinkedIn, X, YouTube, app stores…). */
  socials: string[];
  /** Organization structured data: its profiles (sameAs), logo, a way to contact. */
  org: { sameAs: string[]; logo: boolean; contact: boolean } | null;
  /** Offers or deadlines that have passed ("till 14 Nov"), and the copyright year. */
  expired: string[]; copyright: number | null;
  /** Figures the site gives about itself ("10,000+ users", "12 languages"), from sentences with we / our. */
  figures: { n: string; what: string; text: string }[];
  /** A fingerprint of the main text, to tell a real update from a date that only moved. */
  hash: string;
};
export type SiteFacts = {
  url: string; robots: string; robotsFound: boolean; llms: boolean;
  /** The sitemap: how many pages it lists, how many carry a date, its files, and (1.18.0) the paths it lists. */
  sitemap: { pages: number; lastmod: number; files: string[]; paths?: string[] };
  bots: Record<string, { allowed: boolean; status?: number; note?: string }>;
  /** The business's profiles linked from the site or its structured data, and what each answers (404 = gone). */
  profiles?: { url: string; status: number }[];
};

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', ndash: '–', mdash: '—', hellip: '…' };
const decode = (s: string) => s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => e[0] === '#' ? String.fromCodePoint(parseInt(e[1] === 'x' || e[1] === 'X' ? e.slice(2) : e.slice(1), e[1] === 'x' || e[1] === 'X' ? 16 : 10)) : ENT[e.toLowerCase()] ?? m);
const strip = (html: string) => decode(html.replace(/<(script|style|noscript|svg|template)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const attrs = (tag: string) => Object.fromEntries([...tag.matchAll(/([a-zA-Z:-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/g)].map((m) => [m[1].toLowerCase(), decode(m[3] ?? m[4] ?? m[5] ?? '')]));
const count = (s: string) => (s.match(/[\p{L}\p{N}]+/gu) ?? []).length;

// ---------------------------------------------------------------- trust signals
const ARTICLE = /^(Article|BlogPosting|NewsArticle|TechArticle|Review|ScholarlyArticle|Report|HowTo|WebPage|AboutPage|FAQPage|CollectionPage|ItemList)$/;
const ORG = /^(Organization|Corporation|LocalBusiness|OnlineBusiness|OnlineStore|Store|ProfessionalService|NGO|.*Business)$/;
const SOCIAL = /^(?:[a-z]+\.)?(instagram\.com|facebook\.com|x\.com|twitter\.com|linkedin\.com|youtube\.com|tiktok\.com|threads\.net|pinterest\.[a-z.]+|reddit\.com|github\.com|t\.me|play\.google\.com|apps\.apple\.com|medium\.com|producthunt\.com|wa\.me|whatsapp\.com)$/;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MON = '(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)';
/** "14 Nov", "Nov 14, 2026", "14th November 2026" → a date; with no year, the nearest one that isn't over 6 months ahead. */
function readDate(s: string, now = new Date()): Date | null {
  const a = s.match(new RegExp(`(\\d{1,2})(?:st|nd|rd|th)?\\s+${MON}\\.?,?(?:\\s+(\\d{4}))?`, 'i'));
  const b = s.match(new RegExp(`${MON}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?(?:\\s+(\\d{4}))?`, 'i'));
  const [day, mon, yr] = a ? [a[1], a[2], a[3]] : b ? [b[2], b[1], b[3]] : [];
  if (!day || !mon) return null;
  const m = MONTHS.indexOf(mon.slice(0, 3).toLowerCase());
  let d = new Date(yr ? Number(yr) : now.getFullYear(), m, Number(day), 23, 59);
  if (!yr && d.getTime() - now.getTime() > 183 * 864e5) d = new Date(now.getFullYear() - 1, m, Number(day), 23, 59);
  return isNaN(d.getTime()) ? null : d;
}
function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
const NOT_A_NAME = /^(clicking|continuing|using|signing|submitting|tapping|default|the|our|this|now|far|day|night|then|way|choosing|joining|visiting|creating|the way)$/i;

/** The business's own profiles: links that sit on most pages (the header or footer, not a competitor linked from one
 *  article), plus what its Organization structured data names. */
export function siteProfiles(pages: { status: number; trust: TrustFacts }[]) {
  const ok = pages.filter((p) => p.status === 200);
  const seen = new Map<string, number>();
  for (const p of ok) for (const s of new Set(p.trust.socials)) seen.set(s, (seen.get(s) ?? 0) + 1);
  const sameAs = [...new Set(ok.flatMap((p) => p.trust.org?.sameAs ?? []))];
  const linked = [...seen].filter(([, n]) => n >= Math.max(2, ok.length * 0.5)).map(([u]) => u);
  return { linked, sameAs, all: [...new Set([...linked, ...sameAs])].slice(0, 12) };
}

export function trustFacts(url: string, html: string, body: string, text: string, mainText: string, ld: any[], now = new Date()): TrustFacts {
  // Structured data: the page's author and dates, and who the business is.
  let author: TrustFacts['author'] = null, published = '', modified = '', org: TrustFacts['org'] = null;
  for (const o of ld) {
    const types = [o['@type']].flat().filter(Boolean).map(String);
    if (types.some((t) => ARTICLE.test(t))) {
      const a = [o.author].flat().find((x: any) => x && (typeof x === 'string' || x.name));
      if (a && !author) author = typeof a === 'string' ? { name: a, type: 'Text', linked: false } : { name: String(a.name).slice(0, 80), type: String([a['@type']].flat()[0] ?? ''), linked: !!(a.url || (Array.isArray(a.sameAs) ? a.sameAs.length : a.sameAs) || a['@id']) };
      if (o.datePublished && !published) published = String(o.datePublished).slice(0, 10);
      if (o.dateModified && !modified) modified = String(o.dateModified).slice(0, 10);
    }
    if (types.some((t) => ORG.test(t)) && !org) org = { sameAs: [o.sameAs].flat().filter((x: any) => typeof x === 'string').slice(0, 20), logo: !!o.logo, contact: !!(o.contactPoint || o.email || o.telephone) };
  }
  // A byline the reader sees.
  const relAuthor = body.match(/<a\b[^>]*rel=["'][^"']*\bauthor\b[^>]*>([\s\S]*?)<\/a>/i)?.[1] ?? body.match(/<[a-z]+\b[^>]*(?:class|itemprop)=["'][^"']*\b(?:author|byline)(?:-name)?\b[^"']*["'][^>]*>([^<]{3,80})</i)?.[1] ?? '';
  const by = text.match(/\b(?:By|Written by|Author:|Reviewed by|Words by)\s+([\p{Lu}][\p{L}.'’-]+(?:\s+[\p{Lu}][\p{L}.'’-]+){0,3})/u);
  const byline = (relAuthor ? strip(relAuthor) : by && !NOT_A_NAME.test(by[1].split(/\s+/)[0]) ? by[1] : '')
    .replace(/^(?:published|written|posted|reviewed)?\s*by\s+/i, '').replace(/[\s·|•,–-]+$/, '').trim().slice(0, 80);
  const shown = text.match(new RegExp(`\\b(?:last updated|updated(?: on)?|published(?: on)?|reviewed(?: on)?|last reviewed)\\s*:?\\s*((?:\\d{1,2}(?:st|nd|rd|th)?\\s+${MON}\\.?,?\\s+\\d{4})|(?:${MON}\\.?\\s+\\d{1,2},?\\s+\\d{4})|\\d{4}-\\d{2}-\\d{2})`, 'i'))?.[1] ?? '';
  const method = /\bhow we (compared|tested|chose|picked|ranked|reviewed|rated|evaluated|selected|scored)\b|\bour (method|methodology|testing process|criteria)\b|\bmethodology\b/i.test(text);
  const disclosure = /\b(is|are) our (own )?(app|apps|product|products|tool|company|service|site|brand)\b|\bwe (make|made|built|build|run|own|develop|developed)\b|\bdisclosure\b|\baffiliate (link|links|commission)\b|\bwe may earn\b|\bsponsored\b/i.test(text);
  // Profiles the site links to (not share buttons).
  const socials = [...new Set([...body.matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["']/gi)].map((m) => decode(m[1])).filter((h) => {
    try { const u = new URL(h, url); return SOCIAL.test(u.hostname.replace(/^www\./, '')) && !/sharer|share\?|intent\/|\/share\b|send\?|shareArticle/i.test(u.href) && u.pathname.length > 1; } catch { return false; }
  }).map((h) => new URL(h, url).href.replace(/\/$/, '')))].slice(0, 20);
  // Offers that have ended, and the copyright year.
  const ended = new Map<string, string>(); // the deadline → the longest phrase it appears in
  for (const m of text.matchAll(new RegExp(`\\b(?:till|until|ends?|ending|expires?|valid (?:till|until)|offer ends|last date|only till)\\s*:?\\s*((?:\\d{1,2}(?:st|nd|rd|th)?\\s+${MON}\\.?(?:,?\\s+\\d{4})?)|(?:${MON}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?))`, 'gi'))) {
    const d = readDate(m[1], now);
    if (!d || d.getTime() >= now.getTime()) continue;
    // The phrase it sits in: back to the last sentence break or separator, at most 80 characters.
    const before = text.slice(Math.max(0, (m.index ?? 0) - 80), m.index ?? 0);
    const seps = ['. ', '! ', '? ', '·', '|', '•'];
    let cut = Math.max(...seps.map((s) => before.lastIndexOf(s)));
    // Too short ("· till 14 Nov"): take the few words before the separator too ("Diwali offer · till 14 Nov").
    const lead = cut >= 0 && before.length - cut >= 18 ? before.slice(cut + 1) : before.slice(-32).replace(/^\S*\s/, '');
    const phrase = `${lead.trim()} ${m[0]}`.trim();
    const k = m[1].toLowerCase();
    if (phrase.length > (ended.get(k)?.length ?? 0)) ended.set(k, phrase);
  }
  const cy = [...text.matchAll(/(?:©|&copy;|copyright)\s*(?:\d{4}\s*[-–]\s*)?(\d{4})/gi)].map((m) => Number(m[1])).filter((y) => y > 1990 && y < 2100);
  // What the site says about itself, in numbers.
  const figures: TrustFacts['figures'] = [];
  for (const sent of mainText.split(/(?<=[.!?])\s+/)) {
    if (!/\b(we|our|us)\b/i.test(sent) || sent.length > 400) continue;
    for (const m of sent.matchAll(/(\d[\d,.]*\s*(?:k|K|lakh|lakhs|million|M|crore|cr)?\+?)\s+(?:happy\s+|active\s+|real\s+|monthly\s+)?(users|downloads|installs|customers|members|clients|subscribers|chats|conversations|messages|reviews|ratings|countries|cities|languages|years (?:of experience|in business))\b/gi))
      figures.push({ n: m[1].replace(/\s+/g, ''), what: m[2].toLowerCase().replace(/^(\w+?)s?\b.*$/, '$1'), text: sent.slice(0, 200) });
  }
  return { byline, author, published, modified, shown, method, disclosure, socials, org, expired: [...ended.values()].slice(0, 6), copyright: cy.length ? Math.max(...cy) : null, figures: figures.slice(0, 20), hash: hash(mainText.replace(/\d+/g, '#').slice(0, 20000)) };
}

/** Read what matters out of a page's HTML. */
export function parse(url: string, html: string): Omit<PageFacts, 'status' | 'finalUrl' | 'ms' | 'bytes' | 'path' | 'url'> {
  const metas = [...html.matchAll(/<meta\b[^>]*>/gi)].map((m) => attrs(m[0]));
  const meta = (k: string, v: string) => metas.find((a) => (a[k] ?? '').toLowerCase() === v)?.content ?? '';
  const linkTags = [...html.matchAll(/<link\b[^>]*>/gi)].map((m) => attrs(m[0]));
  const main = html.match(/<main\b[\s\S]*?<\/main>/i)?.[0] ?? html.match(/<article\b[\s\S]*?<\/article>/i)?.[0] ?? '';
  const body = html.match(/<body\b[\s\S]*<\/body>/i)?.[0] ?? html;
  const schema: string[] = [];
  const faqQuestions: string[] = [];
  let schemaErrors = 0;
  const ld: any[] = [];
  const walk = (o: any) => {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) { o.forEach(walk); return; }
    ld.push(o);
    for (const t of [o['@type']].flat().filter(Boolean)) schema.push(String(t));
    if ([o['@type']].flat().includes('FAQPage')) for (const q of [o.mainEntity].flat().filter(Boolean)) if (q?.name) faqQuestions.push(String(q.name));
    if (o['@graph']) walk(o['@graph']);
  };
  for (const m of html.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { walk(JSON.parse(m[1].trim())); } catch { schemaErrors++; }
  }
  const host = new URL(url).hostname.replace(/^www\./, '');
  const hrefs = (h: string) => [...h.matchAll(/<a\b[^>]*\bhref\s*=\s*("([^"]*)"|'([^']*)')/gi)].map((m) => decode(m[2] ?? m[3] ?? ''));
  const internal = (list: string[]) => list.map((x) => { try { const u = new URL(x, url); return u.hostname.replace(/^www\./, '') === host && /^https?:$/.test(u.protocol) ? u.pathname : ''; } catch { return ''; } }).filter(Boolean);
  const links = [...new Set(internal(hrefs(body)))];
  // Links with their words: those in the page's own text (the main content, or the body without its menu, header,
  // footer and sidebars) count for internal linking; the rest are the menu and footer.
  const anchorsIn = (h: string) => [...h.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)].map((m) => {
    const to = internal([attrs(`<a ${m[1]}>`).href ?? ''])[0] ?? '';
    const words = strip(m[2]) || attrs(m[2].match(/<img\b[^>]*>/i)?.[0] ?? '').alt || attrs(`<a ${m[1]}>`)['aria-label'] || '';
    return { to, text: words.slice(0, 120) };
  }).filter((a) => a.to);
  const bodyScope = main || body.replace(/<(nav|header|footer|aside)\b[\s\S]*?<\/\1>/gi, ' ');
  const inBody = anchorsIn(bodyScope).map((a) => ({ ...a, body: true }));
  const bodyTo = new Set(inBody.map((a) => a.to));
  const seenA = new Set<string>();
  const anchors = [...inBody, ...anchorsIn(body).filter((a) => !bodyTo.has(a.to)).map((a) => ({ ...a, body: false }))]
    .filter((a) => { const k = `${a.to}|${a.text}|${a.body}`; if (seenA.has(k)) return false; seenA.add(k); return true; }).slice(0, 400);
  const imgs = [...body.matchAll(/<img\b[^>]*>/gi)].map((m) => attrs(m[0]));
  const text = strip(body);
  const mainText = main ? strip(main) : text;
  // The opening: the first real paragraph after the main heading (not a breadcrumb, label or menu before it).
  const scope = main || body;
  const h1At = scope.search(/<\/h1>/i);
  const afterH1 = (h1At >= 0 ? scope.slice(h1At) : scope).replace(/<(nav|header|aside|footer)\b[\s\S]*?<\/\1>/gi, ' ');
  // Paragraphs of 8+ words between the main heading and the first subheading, joined until about 40 words.
  const h2At = afterH1.search(/<h2\b/i);
  const lead = h2At > 0 ? afterH1.slice(0, h2At) : afterH1;
  const paras = (h: string) => [...h.matchAll(/<p\b([^>]*)>([\s\S]*?)<\/p>/gi)].filter((m) => !/breadcrumb|eyebrow|kicker|label|badge/i.test(m[1])).map((m) => strip(m[2])).filter((t) => count(t) >= 8);
  const leadParas = paras(lead);
  let opening = '';
  for (const t of leadParas.slice(0, 3)) { opening = `${opening} ${t}`.trim(); if (count(opening) >= 40) break; }
  const firstPara = leadParas[0] ?? '';
  return {
    title: strip(html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? ''),
    description: meta('name', 'description'),
    canonical: linkTags.find((a) => (a.rel ?? '').toLowerCase() === 'canonical')?.href ?? '',
    noindex: /noindex/i.test(meta('name', 'robots') + meta('name', 'googlebot')),
    lang: attrs(html.match(/<html\b[^>]*>/i)?.[0] ?? '').lang ?? '',
    h1: [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map((m) => strip(m[1])).filter(Boolean),
    h2: (html.match(/<h2\b/gi) ?? []).length,
    words: count(text), mainWords: count(mainText), opening: opening.slice(0, 600), firstWords: count(firstPara),
    schema: [...new Set(schema)], schemaErrors, faqQuestions,
    faqOnPage: /frequently asked|\bFAQs?\b/i.test(text),
    images: imgs.length, noAlt: imgs.filter((a) => !('alt' in a)).length,
    links, textLinks: main ? new Set(internal(hrefs(main))).size : links.length, anchors,
    ogTitle: !!meta('property', 'og:title'), ogImage: !!meta('property', 'og:image'),
    text: mainText.slice(0, 20000),
    trust: trustFacts(url, html, body, text, mainText, ld),
  };
}

export async function fetchPage(url: string, ua = BROWSER, ms = 20_000) {
  const t0 = Date.now();
  const res = await fetch(url, { headers: { 'User-Agent': ua, Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'en' }, redirect: 'follow', signal: AbortSignal.timeout(ms) });
  const html = await res.text().catch(() => '');
  return { status: res.status, finalUrl: res.url, ms: Date.now() - t0, html, xRobots: res.headers.get('x-robots-tag') ?? '' };
}

// ---------------------------------------------------------------- robots.txt
/** Is this bot allowed to fetch this path? Longest matching rule wins; Allow wins a tie. Groups for the bot by name, else '*'. */
export function robotsAllows(robots: string, bot: string, path = '/'): boolean {
  const groups: { agents: string[]; rules: { allow: boolean; path: string }[] }[] = [];
  let cur: (typeof groups)[number] | null = null;
  let lastWasAgent = false;
  for (const raw of robots.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    const m = line.match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!m) continue;
    const k = m[1].toLowerCase(), v = m[2].trim();
    if (k === 'user-agent') { if (!cur || !lastWasAgent) { cur = { agents: [], rules: [] }; groups.push(cur); } cur.agents.push(v.toLowerCase()); lastWasAgent = true; continue; }
    lastWasAgent = false;
    if (cur && (k === 'allow' || k === 'disallow') && (v || k === 'allow')) cur.rules.push({ allow: k === 'allow', path: v });
  }
  const b = bot.toLowerCase();
  const mine = groups.filter((g) => g.agents.some((a) => a !== '*' && b.startsWith(a)));
  const use = mine.length ? mine : groups.filter((g) => g.agents.includes('*'));
  let best: { allow: boolean; len: number } | null = null;
  for (const r of use.flatMap((g) => g.rules)) {
    const re = new RegExp(`^${r.path.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$')}`);
    if (!re.test(path)) continue;
    if (!best || r.path.length > best.len || (r.path.length === best.len && r.allow)) best = { allow: r.allow, len: r.path.length };
  }
  return best ? best.allow : true;
}

// ---------------------------------------------------------------- the crawl
const sameSite = (u: string, base: string) => { try { return new URL(u).hostname.replace(/^www\./, '') === new URL(base).hostname.replace(/^www\./, ''); } catch { return false; } };
/** Links that aren't pages to read: files, feeds, the site's own API. */
const NOT_A_PAGE = /\.(pdf|jpe?g|png|gif|webp|svg|ico|zip|gz|mp4|mp3|webm|css|js|json|xml|txt|csv|docx?|xlsx?|pptx?)$|^\/(api|cdn-cgi|_next|wp-admin|wp-json)\//i;
/** The most pages one audit reads for a small site (listed, the sitemap's and found by following links together). */
export const CRAWL_CAP = 400;
const key = (p: string) => p.replace(/\/+$/, '') || '/';

/**
 * Read the site: the pages given (mapped in setup), every page in the sitemap, and (1.18.0, owner's call 2026-12-12)
 * every page found by following the links on the pages read, the way Google finds them. A new site often has no
 * sitemap, and pages added after setup were never read before.
 */
export async function crawl(siteUrl: string, paths: string[], onProgress?: (done: number, total: number) => void, o: { cap?: number; follow?: boolean } = {}) {
  const base = siteUrl.replace(/\/$/, '');
  // The site: robots.txt, llms.txt, the sitemap, and how the server answers each bot.
  const robotsRes = await fetchPage(`${base}/robots.txt`, BROWSER, 10_000).catch(() => null);
  const robotsFound = !!robotsRes && robotsRes.status === 200 && !/<html/i.test(robotsRes.html.slice(0, 200));
  const robots = robotsFound ? robotsRes!.html : '';
  const llmsRes = await fetchPage(`${base}/llms.txt`, BROWSER, 10_000).catch(() => null);
  const llms = !!llmsRes && llmsRes.status === 200 && !/<html/i.test(llmsRes.html.slice(0, 200)) && llmsRes.html.trim().length > 20;
  const sm = await sitemapInfo(base);
  const bots: SiteFacts['bots'] = {};
  for (const [token, b] of Object.entries(BOTS)) {
    const allowed = robotsAllows(robots, token, '/');
    if (!b.ua) { bots[token] = { allowed }; continue; }
    try {
      const r = await fetchPage(`${base}/`, b.ua, 15_000);
      const challenge = /just a moment|attention required|cf-chl|access denied/i.test(r.html.slice(0, 3000));
      bots[token] = { allowed, status: r.status, note: challenge ? 'gets a bot check page' : r.status >= 400 ? `gets ${r.status}` : '' };
    } catch (e: any) { bots[token] = { allowed, note: `no answer (${e.cause?.code ?? e.name})` }; }
  }
  const smPaths = sm.urls.map((u) => { try { return new URL(u).pathname || '/'; } catch { return ''; } }).filter(Boolean);
  const site: SiteFacts = { url: base, robots, robotsFound, llms, sitemap: { pages: sm.urls.length, lastmod: sm.lastmod, files: sm.files, paths: smPaths }, bots };

  // Every page, six at a time: the listed ones and the sitemap's, then what their links lead to, round by round.
  // Never fewer than before (every listed and sitemap page), plus up to 200 found by links.
  const cap = o.cap ?? Math.max(CRAWL_CAP, paths.length, smPaths.length) + 200;
  const pages: PageFacts[] = [];
  const seen = new Set<string>();
  const todo: { path: string; by: PageFacts['foundBy'] }[] = [];
  const want = (path: string, by: PageFacts['foundBy']) => {
    const k = key(path);
    if (seen.has(k) || seen.size >= cap || NOT_A_PAGE.test(k)) return;
    seen.add(k); todo.push({ path, by });
  };
  for (const p of paths) want(p, 'listed');
  for (const p of smPaths) want(p, 'sitemap');
  let i = 0, done = 0;
  const worker = async () => {
    while (i < todo.length) {
      const { path, by } = todo[i++];
      const url = `${base}${path.startsWith('/') ? path : `/${path}`}`;
      try {
        const r = await fetchPage(url);
        const f = parse(r.finalUrl || url, r.html);
        if (/noindex/i.test(r.xRobots)) f.noindex = true;
        pages.push({ url, path, status: r.status, finalUrl: r.finalUrl, ms: r.ms, bytes: r.html.length, foundBy: by, ...f });
        // A page that loads on this site leads on to the pages it links to (not one that redirected elsewhere).
        if (o.follow !== false && r.status === 200 && sameSite(r.finalUrl || url, base)) for (const l of f.links) want(l, 'link');
      } catch (e: any) {
        pages.push({ url, path, status: 0, finalUrl: url, ms: 0, bytes: 0, error: e.cause?.code ?? e.message, foundBy: by, ...parse(url, '') });
      }
      onProgress?.(++done, todo.length);
    }
  };
  // Workers end when the list runs dry; links found meanwhile start another round.
  while (i < todo.length) await Promise.all(Array.from({ length: Math.min(6, todo.length - i) }, worker));
  pages.sort((a, b) => a.path.localeCompare(b.path));
  // The business's profiles (links and Organization sameAs): does each still answer? Only a 404 / 410 counts as gone,
  // since social sites often answer a logged-out reader with a login wall or a rate limit.
  const profileUrls = siteProfiles(pages).all;
  site.profiles = [];
  for (const u of profileUrls) {
    try { const r = await fetchPage(u, BROWSER, 12_000); site.profiles.push({ url: u, status: r.status }); }
    catch { site.profiles.push({ url: u, status: 0 }); }
  }
  return { site, pages };
}
