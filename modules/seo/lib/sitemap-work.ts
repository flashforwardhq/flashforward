// Sitemap work (SEO 1.18.0, owner's call 2026-12-12): what a Game plan task about the sitemap or robots.txt gets to work
// from. A site with no sitemap gets one made (the framework's own way when it has one, else a sitemap.xml file); a
// sitemap with no dates gets each page's real last-changed date (from the site's git history); wrong pages come out,
// missing ones go in; robots.txt says where it is. Submitting it in Search Console is the owner's (one step).
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { q } from '../../../src/db.ts';
import * as S from './store.ts';

const run = promisify(execFile);

/** The Game plan checks a sitemap task works on. */
export const SITEMAP_CHECKS = new Set(['sitemap', 'sitemap_pages', 'robots_txt']);
export const isSitemapTask = (t: { check_id?: string | null }) => !!t.check_id && SITEMAP_CHECKS.has(t.check_id);

/** How a site of this kind makes its sitemap, so Flash uses the site's own way before a hand-made file. */
export function sitemapHow(platform: string, files: string[] = []): string {
  const has = (re: RegExp) => files.some((f) => re.test(f));
  const p = platform.toLowerCase();
  if (has(/(^|\/)app\/sitemap\.(ts|js|tsx|jsx)$/) || has(/next-sitemap\.config\./)) return 'The site already makes its sitemap in code (app/sitemap.* or next-sitemap): change that file.';
  if (/next/.test(p) || has(/(^|\/)next\.config\./)) return 'Next.js: an app/sitemap.ts (App Router) that returns every page with its lastModified, or public/sitemap.xml for a small fixed site.';
  if (/astro/.test(p) || has(/(^|\/)astro\.config\./)) return 'Astro: a src/pages/sitemap.xml.ts endpoint that lists the pages (no new package needed), or public/sitemap.xml for a small fixed site.';
  if (/gatsby|hugo|jekyll|eleventy|11ty|docusaurus|vitepress|nuxt|sveltekit/.test(p)) return `${platform}: use the framework's own sitemap (a config setting or its sitemap route) when it needs no new package; otherwise a sitemap.xml in the folder the site serves as-is (public/ or static/).`;
  return 'A sitemap.xml in the folder the site serves as-is (public/, static/, or the root for a plain HTML site).';
}

/** A page's last change in the site's code: the date of the last commit to its source file (YYYY-MM-DD). */
async function lastChanged(folder: string, files: string[]) {
  const out: Record<string, string> = {};
  for (const f of files.slice(0, 200)) {
    try { const d = (await run('git', ['-C', folder, 'log', '-1', '--format=%cs', '--', f], { timeout: 10_000 })).stdout.trim(); if (d) out[f] = d; } catch { /* not in git */ }
  }
  return out;
}

/** The brief for a sitemap task: the last audit's findings on the sitemap, every page that should be in it with its
 *  last change, and how this site makes its sitemap. */
export async function sitemapBrief(bid: number, site: { url: string; folder: string; platform: string }, files: string[] = []) {
  const [a] = await q(`SELECT id FROM seo_audits WHERE business_id = $1 AND finished_at IS NOT NULL ORDER BY finished_at DESC LIMIT 1`, [bid]);
  const findings = a ? await q(`SELECT check_id, status, detail FROM seo_checks WHERE business_id = $1 AND audit_id = $2 AND check_id = ANY($3) AND page = ''`, [bid, a.id, [...SITEMAP_CHECKS, 'sitemap_google']]) : [];
  const pages = (await S.listPages(bid, 500)).filter((p: any) => (p.status === 200 || p.status == null));
  const dates = site.folder ? await lastChanged(site.folder, pages.map((p: any) => p.file).filter(Boolean)) : {};
  return {
    findings: findings.map((f: any) => `${f.check_id} (${f.status}): ${f.detail}`),
    pages: pages.map((p: any) => ({ url: p.url, file: p.file || '', last_changed: p.file ? dates[p.file] ?? '' : '', via: p.via })),
    how: sitemapHow(site.platform, files),
  };
}

export function sitemapText(b: Awaited<ReturnType<typeof sitemapBrief>>) {
  return `## The sitemap (from the last audit)
${b.findings.join('\n') || '(no findings)'}
How this site should make it: ${b.how}
Every page that loads and may be indexed (put these in the sitemap, and only these), with the date its source file last
changed in git (use it as the page's lastmod; no date: leave lastmod out rather than guess, never today's date for all):
${JSON.stringify(b.pages, null, 0).slice(0, 30000)}
Pages found only by following links (via "link") are real pages the sitemap is missing.
`;
}
