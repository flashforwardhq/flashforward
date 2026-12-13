// The website: its address, what it's built on, its pages (from the sitemap) and where each page's source file is
// (the site's folder on this computer, or its GitHub repo). Plain code, no model.
import { execFile } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const UA = 'Mozilla/5.0 (compatible; FlashForward SEO check)';
/** GitHub's API (tests point it at a fake). */
export const GITHUB = process.env.FF_GITHUB_API ?? 'https://api.github.com';

/** "flashforward.site", "https://www.x.com/about" → "https://flashforward.site", "https://www.x.com". */
export function siteUrl(raw: string) {
  let s = String(raw ?? '').trim();
  if (!s) throw new Error('Type your website’s address, like example.com.');
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  let u: URL;
  try { u = new URL(s); } catch { throw new Error('That isn’t a web address. Type it like example.com.'); }
  if (!/\./.test(u.hostname)) throw new Error('That isn’t a web address. Type it like example.com.');
  return `${u.protocol}//${u.hostname.toLowerCase()}`;
}

async function get(url: string, ms = 15_000) {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html,application/xml;q=0.9,*/*;q=0.8' }, redirect: 'follow', signal: AbortSignal.timeout(ms) });
  return { res, text: await res.text().catch(() => '') };
}

/** Open the home page: where it ends up (after redirects), what it's built on and where it's served from. */
export async function readHome(url: string) {
  let r;
  try { r = await get(url); } catch (e: any) { throw new Error(`Couldn’t open ${url}: ${e.cause?.code ?? e.message}. Check the address.`); }
  if (!r.res.ok) throw new Error(`${url} answered ${r.res.status}. Check the address, or that the site is live.`);
  const final = new URL(r.res.url);
  const html = r.text;
  const hd = (k: string) => r.res.headers.get(k) ?? '';
  const gen = html.match(/<meta[^>]+name=["']generator["'][^>]+content=["']([^"']+)/i)?.[1] ?? '';
  const platform =
    /astro/i.test(gen) || /\/_astro\//.test(html) ? 'Astro'
    : /__NEXT_DATA__|\/_next\//.test(html) ? 'Next.js'
    : /wp-content|wordpress/i.test(gen + html.slice(0, 20000)) ? 'WordPress'
    : /cdn\.shopify\.com|Shopify\.theme/.test(html) ? 'Shopify'
    : /static\.wixstatic\.com|wix\.com/i.test(gen + html.slice(0, 20000)) ? 'Wix'
    : /webflow/i.test(gen + html.slice(0, 5000)) ? 'Webflow'
    : /squarespace/i.test(gen + html.slice(0, 20000)) ? 'Squarespace'
    : /gatsby/i.test(gen) ? 'Gatsby'
    : /hugo/i.test(gen) ? 'Hugo'
    : gen.split(/\s/)[0] || '';
  const host = hd('x-vercel-id') || /vercel/i.test(hd('server')) ? 'Vercel'
    : hd('x-nf-request-id') || /netlify/i.test(hd('server')) ? 'Netlify'
    : /github\.com/i.test(hd('server')) ? 'GitHub Pages'
    : hd('cf-ray') ? 'Cloudflare' : '';
  const title = (html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1] ?? '').trim()
    .replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos|nbsp);/gi, (_m, e: string) => e[0] === '#' ? String.fromCodePoint(parseInt(e.slice(e[1].toLowerCase() === 'x' ? 2 : 1), e[1].toLowerCase() === 'x' ? 16 : 10)) : ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' } as any)[e.toLowerCase()]);
  return { url: `${final.protocol}//${final.hostname}`, platform, host, title };
}

/** Every page in the sitemap (robots.txt's Sitemap lines first, then the usual places). Same host only. */
export async function sitemapUrls(url: string, cap = 2000): Promise<string[]> {
  return (await sitemapInfo(url, cap)).urls;
}
/** The sitemap's pages, how many carry a <lastmod> date, and which sitemap files were read. */
export async function sitemapInfo(url: string, cap = 2000): Promise<{ urls: string[]; lastmod: number; files: string[] }> {
  let lastmod = 0;
  const files: string[] = [];
  const host = new URL(url).hostname.replace(/^www\./, '');
  const seen = new Set<string>();
  const pages = new Set<string>();
  const queue: string[] = [];
  try {
    const robots = (await get(`${url}/robots.txt`, 8000)).text;
    for (const m of robots.matchAll(/^\s*sitemap:\s*(\S+)/gim)) queue.push(m[1]);
  } catch { /* no robots.txt */ }
  if (!queue.length) queue.push(`${url}/sitemap.xml`, `${url}/sitemap-index.xml`, `${url}/sitemap_index.xml`);
  while (queue.length && seen.size < 30 && pages.size < cap) {
    const sm = queue.shift()!;
    if (seen.has(sm)) continue;
    seen.add(sm);
    let xml = '';
    try { const r = await get(sm, 12_000); if (!r.res.ok) continue; xml = r.text; } catch { continue; }
    const locs = [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1].replace(/&amp;/g, '&'));
    files.push(sm);
    if (/<sitemapindex/i.test(xml)) { queue.push(...locs); continue; }
    lastmod += (xml.match(/<lastmod>/gi) ?? []).length;
    for (const l of locs) {
      try { if (new URL(l).hostname.replace(/^www\./, '') === host) pages.add(l); } catch { /* skip a broken loc */ }
      if (pages.size >= cap) break;
    }
  }
  return { urls: [...pages], lastmod, files };
}

// ---------------------------------------------------------------- the site's code
const EXT = ['astro', 'md', 'mdx', 'html', 'tsx', 'jsx', 'ts', 'js', 'vue', 'svelte', 'njk', 'liquid'];
const ROOTS = ['src/pages', 'pages', 'src/app', 'app', 'src/routes', 'content', 'src/content', 'public', ''];

/** The source file most likely behind a URL path, from the repo's file list. '' when it's built some other way. */
export function fileFor(path: string, files: Set<string>): string {
  const p = path.replace(/^\/+|\/+$/g, '').replace(/\.html?$/, '');
  const join = (...a: string[]) => a.filter(Boolean).join('/');
  for (const root of ROOTS) {
    const cands = p
      ? [...EXT.map((e) => join(root, `${p}.${e}`)), ...EXT.map((e) => join(root, p, `index.${e}`)), ...['tsx', 'jsx', 'js', 'mdx'].map((e) => join(root, p, `page.${e}`)), join(root, p, '+page.svelte')]
      : [...EXT.map((e) => join(root, `index.${e}`)), ...['tsx', 'jsx', 'js'].map((e) => join(root, `page.${e}`)), join(root, '+page.svelte')];
    const hit = cands.find((c) => files.has(c));
    if (hit) return hit;
  }
  // A page made from a template ([slug].astro) has its text in a content file: src/content/blog/foo.md, or a flat
  // collection where the name is the path (src/content/launch/foo.md, research--foo.md for /research/foo/).
  const segs = p.split('/');
  const CONTENT = /^(src\/content|content|src\/data|data)\/.+\.(md|mdx|mdoc|json|ya?ml)$/;
  const names = new Set([segs.join('--'), segs.join('-'), segs.join('/'), segs.slice(1).join('/')].filter(Boolean));
  const content = [...files].filter((f) => CONTENT.test(f));
  const byPath = content.find((f) => { const rel = f.replace(/\.[a-z]+$/, '').replace(/\/index$/, ''); return [...names].some((n) => rel.endsWith(`/${n}`)); });
  if (byPath) return byPath;
  for (const root of ROOTS) {
    const tpl = [...files].find((f) => {
      if (!f.startsWith(root ? `${root}/` : '') || !/\.(astro|tsx|jsx|js|ts|vue|svelte|md|mdx)$/.test(f)) return false;
      const rel = (root ? f.slice(root.length + 1) : f).replace(/\.[a-z]+$/, '').replace(/\/(index|page)$/, '').split('/');
      if (rel.length === 1 && /^\[\.\.\..+\]$/.test(rel[0])) return true; // [...slug] catches every path
      return rel.length === segs.length && rel.every((x, i) => x === segs[i] || /^\[.+\]$/.test(x));
    });
    if (tpl) return tpl;
  }
  return '';
}

const expand = (p: string) => resolve(p.replace(/^~(?=$|\/)/, homedir()));
const git = async (dir: string, ...args: string[]) => (await run('git', ['-C', dir, ...args], { timeout: 20_000, maxBuffer: 64 * 1024 * 1024 })).stdout.trim();

/**
 * Check a folder is the site's git checkout, or a folder inside one (a site that lives in a bigger repo, like
 * wngman/pillar-website). File paths are relative to the folder given. Reads only: never changes the folder.
 */
export async function readFolder(raw: string) {
  const dir = expand(String(raw ?? '').trim()).replace(/\/+$/, '');
  if (!String(raw ?? '').trim()) throw new Error('Press Choose folder… and pick the folder with your website’s code, or type its full path, like ~/Sites/my-website.');
  if (!existsSync(dir) || !statSync(dir).isDirectory()) throw new Error(`There’s no folder at ${raw}. Press Choose folder… and pick it, or type its full path, like ~/Sites/my-website.`);
  let top = '';
  try { top = await git(dir, 'rev-parse', '--show-toplevel'); } catch { throw new Error('That folder isn’t a git checkout. Flash publishes approved changes with git, so it needs the folder you cloned from GitHub (or your host).'); }
  // Run in the folder itself: git lists only what's under it, relative to it.
  const files = (await git(dir, 'ls-files')).split('\n').filter(Boolean);
  if (!files.length) throw new Error('Git has no files in that folder. Pick the folder with the website’s code in it.');
  const current = await git(top, 'rev-parse', '--abbrev-ref', 'HEAD').catch(() => '');
  const remote = await git(top, 'remote', 'get-url', 'origin').catch(() => '');
  const live = (await git(top, 'symbolic-ref', '--short', 'refs/remotes/origin/HEAD').catch(() => '')).replace(/^origin\//, '') || 'main';
  const repo = remote.match(/github\.com[:/]([^/]+\/[^/.]+?)(\.git)?$/)?.[1] ?? '';
  const sub = await git(dir, 'rev-parse', '--show-prefix').catch(() => '');
  return { folder: dir, top, sub: sub.replace(/\/$/, ''), files, current, live, repo };
}

/** Check a GitHub token can read the repo (and whether it can push), and list its files on the live branch. */
export async function readGithub(repoRaw: string, token: string, branchRaw = '') {
  const repo = String(repoRaw ?? '').trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/, '').replace(/\/+$/, '');
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error('Type the repo as owner/name, like acme/website.');
  if (!token || token.length < 20 || /\s/.test(token)) throw new Error('That doesn’t look like a whole GitHub token. Copy it again and paste all of it.');
  const h = { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'FlashForward' };
  const res = await fetch(`${GITHUB}/repos/${repo}`, { headers: h, signal: AbortSignal.timeout(15_000) });
  const body: any = await res.json().catch(() => ({}));
  if (res.status === 404) throw new Error(`GitHub shows no repo ${repo} for this token. Check the name, and that the token was given this repo.`);
  if (!res.ok) throw new Error(body?.message ? `GitHub said: ${body.message}` : `GitHub answered ${res.status}.`);
  const live = String(branchRaw || body.default_branch || 'main');
  const tree = await fetch(`${GITHUB}/repos/${repo}/git/trees/${encodeURIComponent(live)}?recursive=1`, { headers: h, signal: AbortSignal.timeout(20_000) });
  const t: any = await tree.json().catch(() => ({}));
  if (!tree.ok) throw new Error(`Couldn’t read the ${live} branch: ${t?.message ?? tree.status}.`);
  const files = (t.tree ?? []).filter((x: any) => x.type === 'blob').map((x: any) => String(x.path));
  return { repo, live, files, push: !!body.permissions?.push };
}

/** What a site is built with, from its code, when its pages don't say (a zero-JavaScript Astro site, say). */
export function platformFromFiles(files: string[]) {
  const has = (re: RegExp) => files.some((f) => re.test(f));
  return has(/^astro\.config\.(mjs|ts|js|cjs)$/) ? 'Astro' : has(/^next\.config\.(mjs|ts|js|cjs)$/) ? 'Next.js'
    : has(/^gatsby-config\./) ? 'Gatsby' : has(/^(hugo|config)\.(toml|ya?ml)$/) && has(/^layouts\//) ? 'Hugo'
    : has(/^svelte\.config\./) ? 'SvelteKit' : has(/^nuxt\.config\./) ? 'Nuxt' : has(/^_config\.yml$/) ? 'Jekyll'
    : has(/^wp-content\//) ? 'WordPress' : has(/^(index\.html|src\/index\.html)$/) ? 'Plain HTML' : '';
}
