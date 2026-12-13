// The sitemap (SEO 1.18.0): the audit finds pages by following links (a new site often has no sitemap), says when the
// sitemap lists the wrong pages or misses some, when robots.txt doesn't point to it, and whether Google has read it.
// A small site served on this computer; no database.
// Run: npm test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import { crawl } from '../modules/seo/lib/crawl.ts';
import { runChecks } from '../modules/seo/lib/checks.ts';
import { sitemapHow, isSitemapTask } from '../modules/seo/lib/sitemap-work.ts';

let server: Server, base = '';
let routes: Record<string, { status?: number; body: string; type?: string; to?: string }> = {};
const page = (title: string, links: string[], extra = '') => ({ body: `<html><head><title>${title}</title>${extra}</head><body><main><h1>${title}</h1><p>${links.map((l) => `<a href="${l}">${l}</a>`).join(' ')}</p></main></body></html>` });

before(async () => {
  server = createServer((req, res) => {
    const r = routes[(req.url ?? '/').split('?')[0]];
    if (!r) { res.writeHead(404, { 'Content-Type': 'text/html' }); return res.end('<html><title>Not found</title></html>'); }
    if (r.to) { res.writeHead(301, { Location: r.to }); return res.end(); }
    res.writeHead(r.status ?? 200, { 'Content-Type': r.type ?? 'text/html' });
    res.end(r.body);
  });
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${(server.address() as any).port}`;
});
after(() => server.close());

const NO_SITEMAP = () => ({
  '/': page('Home', ['/pricing', '/blog', '/guide.pdf']),
  '/pricing': page('Pricing', ['/']),
  '/blog': page('Blog', ['/blog/first-post']),
  '/blog/first-post': page('First post', ['/blog']),
});

test('no sitemap: the audit still finds every page by following links, and the check says so', async () => {
  routes = NO_SITEMAP();
  const { site, pages } = await crawl(base, ['/']);
  assert.deepEqual(pages.map((p) => [p.path, p.foundBy]), [['/', 'listed'], ['/blog', 'link'], ['/blog/first-post', 'link'], ['/pricing', 'link']]);
  const r = runChecks(site, pages);
  const sm = r.find((x) => x.check === 'sitemap')!;
  assert.equal(sm.status, 'fail');
  assert.match(sm.detail, /find pages only by following links: 4 found that way/);
  assert.equal(r.find((x) => x.check === 'robots_txt')!.status, 'warn');
  assert.ok(!r.some((x) => x.check === 'sitemap_pages' || x.check === 'sitemap_google'), 'nothing to say about a sitemap that isn’t there');
});

test('a crawl never reads more than its cap', async () => {
  routes = NO_SITEMAP();
  const { pages } = await crawl(base, ['/'], undefined, { cap: 2 });
  assert.equal(pages.length, 2);
});

test('a sitemap with the wrong pages: a redirect and a missing page in it, a real page left out; robots.txt points to it', async () => {
  routes = {
    ...NO_SITEMAP(),
    '/old': { body: '', to: '/pricing' },
    '/robots.txt': { type: 'text/plain', body: `User-agent: *\nAllow: /\nSitemap: ${base}/sitemap.xml\n` },
    '/sitemap.xml': { type: 'application/xml', body: `<urlset><url><loc>${base}/</loc><lastmod>2026-12-01</lastmod></url><url><loc>${base}/pricing</loc><lastmod>2026-12-01</lastmod></url><url><loc>${base}/old</loc></url><url><loc>${base}/gone</loc></url><url><loc>${base}/blog</loc><lastmod>2026-12-01</lastmod></url></urlset>` },
  };
  const { site, pages } = await crawl(base, ['/']);
  assert.ok(pages.some((p) => p.path === '/blog/first-post' && p.foundBy === 'link'));
  const r = runChecks(site, pages);
  const sp = r.find((x) => x.check === 'sitemap_pages')!;
  assert.equal(sp.status, 'fail');
  assert.match(sp.detail, /lists 2 pages it shouldn’t: \/gone doesn’t load \(404\), \/old redirects to \/pricing/);
  assert.match(sp.detail, /1 page that loads and may be indexed isn’t in it: \/blog\/first-post/);
  assert.equal(r.find((x) => x.check === 'robots_txt')!.status, 'pass');
  assert.equal(r.find((x) => x.check === 'sitemap')!.status, 'pass', '3 of 4 pages have a date');
});

test('Google has read the sitemap, or hasn’t got it, from Search Console’s Sitemaps report', async () => {
  routes = { ...NO_SITEMAP(), '/sitemap.xml': { type: 'application/xml', body: `<urlset><url><loc>${base}/</loc></url><url><loc>${base}/pricing</loc></url><url><loc>${base}/blog</loc></url><url><loc>${base}/blog/first-post</loc></url></urlset>` } };
  const { site, pages } = await crawl(base, ['/']);
  const g = (list: any[]) => runChecks(site, pages, { gscSitemaps: { at: new Date().toISOString(), list } }).find((x) => x.check === 'sitemap_google')!;
  const none = g([]);
  assert.equal(none.status, 'warn');
  assert.match(none.detail, new RegExp(`submit ${base}/sitemap.xml`));
  assert.equal(g([{ path: `${base}/sitemap.xml`, lastDownloaded: '2026-12-10', errors: 0 }]).status, 'pass');
  assert.match(g([{ path: `${base}/sitemap.xml`, errors: 3 }]).detail, /3 errors/);
  assert.equal(runChecks(site, pages).some((x) => x.check === 'sitemap_google'), false, 'not read yet: no verdict');
  const r = runChecks(site, pages);
  assert.equal(r.find((x) => x.check === 'robots_txt')!.status, 'warn');
  assert.match(r.find((x) => x.check === 'robots_txt')!.detail, /robots\.txt doesn’t say where the sitemap is|No robots\.txt/);
  assert.equal(r.find((x) => x.check === 'sitemap')!.status, 'warn', 'no dates');
});

test('Flash makes the sitemap the site’s own way', () => {
  assert.match(sitemapHow('Next.js'), /app\/sitemap\.ts/);
  assert.match(sitemapHow('', ['app/sitemap.ts']), /change that file/);
  assert.match(sitemapHow('Astro'), /src\/pages\/sitemap\.xml\.ts/);
  assert.match(sitemapHow(''), /sitemap\.xml in the folder the site serves/);
  assert.equal(isSitemapTask({ check_id: 'sitemap_pages' }), true);
  assert.equal(isSitemapTask({ check_id: 'title' }), false);
});
