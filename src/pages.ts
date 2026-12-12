// Reading a website's pages with plain code: fetch the HTML like a browser and turn it into readable text (headings kept).
// Claude then reads that text from files. This replaces WebFetch for reading the owner's own site: WebFetch hands Claude a
// summary written by a second, smaller model, which can leave out what a page says (it did on an AI companion app's site).
// No model, no new dependency.

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
export type Page = { url: string; path: string; title: string; description: string; text: string; links: string[] };

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', ndash: '–', mdash: '—', hellip: '…', middot: '·', rupee: '₹' };
const decode = (s: string) => s
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m);

/** The readable text of an HTML page: headings as "# …", list items as "- …", one block per line. */
export function htmlToText(html: string): string {
  let s = html.replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|template|iframe)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_, n, t) => `\n${'#'.repeat(Number(n))} ${t}\n`)
    .replace(/<li\b[^>]*>/gi, '\n- ')
    .replace(/<(br|hr)\b[^>]*>/gi, '\n')
    .replace(/<\/(p|div|section|article|header|footer|main|aside|nav|tr|table|ul|ol|li|blockquote|figure|figcaption|dd|dt|summary|details|form|label|button)>/gi, '\n')
    .replace(/<\/(td|th)>/gi, ' | ')
    .replace(/<[^>]+>/g, ' ');
  s = decode(s);
  return s.split('\n').map((l) => l.replace(/[ \t ]+/g, ' ').trim()).filter((l) => l && l !== '-' && l !== '|').join('\n').replace(/\n{3,}/g, '\n\n');
}

/** Why a website couldn't be read, in plain words with what to do (app 1.14.0). Before, the interview said
 *  "Something went wrong while reading acme.com: Flash found nothing." */
export function whyUnreadable(host: string, e: any, textLength?: number): string {
  const code = String(e?.cause?.code ?? e?.code ?? ''), msg = String(e?.message ?? e ?? '');
  const status = Number(/^\d{3}$/.test(msg) ? msg : 0);
  if (textLength != null && !e) return `The home page of ${host} has almost no text a program can read (it’s drawn by scripts).`;
  if (/ENOTFOUND/.test(code)) return `There’s no website at ${host}. Check the address (the spelling, .com or .in…).`;
  if (/EAI_AGAIN/.test(code)) return `${host} couldn’t be looked up: this Mac may be offline. Check the internet connection.`;
  if (/CERT|SSL|TLS|SELF_SIGNED|UNABLE_TO_VERIFY/i.test(code + msg)) return `${host}’s security certificate is broken, so it can’t be read safely. Whoever runs the website can renew it.`;
  if (/ECONNREFUSED|ECONNRESET|ETIMEDOUT|UND_ERR|TimeoutError|aborted due to timeout/i.test(code + msg + (e?.name ?? ''))) return `${host} didn’t answer: it may be down or slow. Open it in your browser to check.`;
  if ([401, 403, 429, 503].includes(status)) return `${host} blocks programs from reading it (it answered ${status}), often a protection like Cloudflare.`;
  if (status === 404 || status === 410) return `${host} answered “page not found”. Check the address.`;
  if (status >= 500) return `${host} had an error of its own (${status}). Try again later.`;
  if (/not a web page/.test(msg)) return `${host} isn’t a web page (it sent a file). Check the address.`;
  return `${host} couldn’t be read (${msg.slice(0, 80) || 'no answer'}).`;
}

/** Fetch one page and read it. */
export async function readPage(url: string, signal?: AbortSignal): Promise<Page> {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html,*/*' }, redirect: 'follow', signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(20_000)]) : AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`${res.status}`);
  if (!/html/i.test(res.headers.get('content-type') ?? 'text/html')) throw new Error('not a web page');
  const html = await res.text();
  const final = new URL(res.url || url);
  const meta = (name: string) => decode(new RegExp(`<meta[^>]+(?:name|property)=["']${name}["'][^>]*content=["']([^"']*)["']`, 'i').exec(html)?.[1] ?? new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:name|property)=["']${name}["']`, 'i').exec(html)?.[1] ?? '').trim();
  const links = new Set<string>();
  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["']/gi)) {
    try {
      const u = new URL(decode(m[1]), final);
      if (u.hostname.replace(/^www\./, '') !== final.hostname.replace(/^www\./, '') || !/^https?:$/.test(u.protocol)) continue;
      if (/\.(jpe?g|png|gif|webp|svg|pdf|zip|mp4|xml|css|js)$/i.test(u.pathname)) continue;
      u.search = ''; u.hash = '';
      links.add(u.toString());
    } catch { /* not a link */ }
  }
  return {
    url: final.toString(), path: final.pathname || '/',
    title: decode(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '').replace(/\s+/g, ' ').trim(),
    description: meta('description') || meta('og:description'),
    text: htmlToText(/<body\b[\s\S]*<\/body>/i.exec(html)?.[0] ?? html),
    links: [...links],
  };
}

// Pages that teach the most about a business, best first.
const WANT: [RegExp, number][] = [
  [/about|our-story|who-we-are|company/i, 10], [/pric|plans?\b|packs?|packages|rates|fees/i, 9], [/products?|shop|store|collections?|catalog|menu|services?|features?/i, 8],
  [/faq|questions|help/i, 7], [/reviews?|testimonials?|customers|case-stud/i, 6], [/contact|locations?|visit|stores/i, 5], [/how-it-works|why/i, 4],
];
const SKIP = /privacy|terms|cookie|refund|cancel|legal|login|sign-?in|sign-?up|register|account|cart|checkout|wp-|tag\/|category\/|author\/|page\/\d|\/feed/i;
/** Up to `n` of the home page's links worth reading, best first (one per kind of page). */
export function pickPages(home: Page, n: number): string[] {
  const scored = home.links.map((u) => {
    const p = new URL(u).pathname.toLowerCase();
    if (p === '/' || p === new URL(home.url).pathname.toLowerCase() || SKIP.test(p) || p.split('/').filter(Boolean).length > 2) return null;
    const hit = WANT.find(([re]) => re.test(p));
    return hit ? { u, s: hit[1], kind: hit[0].source } : null;
  }).filter(Boolean) as { u: string; s: number; kind: string }[];
  const seen = new Set<string>(), out: string[] = [];
  for (const x of scored.sort((a, b) => b.s - a.s)) {
    if (seen.has(x.kind)) continue;
    seen.add(x.kind); out.push(x.u);
    if (out.length >= n) break;
  }
  return out;
}

/** A page as a file for Claude to read: where it is, its title and description, then its text (capped). */
export function pageFile(p: Page, cap = 14_000) {
  const body = p.text.length > cap ? `${p.text.slice(0, cap)}\n… (the rest of the page is cut)` : p.text;
  return `URL: ${p.url}\nTitle: ${p.title}\nDescription: ${p.description}\n\n${body}\n`;
}
