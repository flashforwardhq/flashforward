// The internal links track works every link check of the audit (SEO 1.17.1): besides target pages and orphans, pages
// that can't be reached from the home page (or are more than 3 clicks away) and pages whose own text links to few
// others. The audit leaves those checks to this track, so before 1.17.1 nothing ever worked them. Checked on a
// throwaway database (never data/postgres).
// Run: npm test
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startDb, stopDb, reset, addBusiness } from './helpers.ts';

let db: typeof import('../src/db.ts');
let links: typeof import('../modules/seo/lib/links.ts');
let S: typeof import('../modules/seo/lib/store.ts');
let bid = 0;

before(async () => {
  await startDb();
  db = await import('../src/db.ts');
  links = await import('../modules/seo/lib/links.ts');
  S = await import('../modules/seo/lib/store.ts');
});
after(stopDb);
beforeEach(async () => { await reset(); bid = await addBusiness('Pillar'); await S.patchSite(bid, { url: 'https://pillar.example', first_report_at: new Date().toISOString() } as any); });

test('far pages come as groups: one link to the top page reaches the rest; a group a task covers is left to it', () => {
  const depth = new Map<string, number | null>([['/', 0], ['/about', 1], ['/tools', null], ['/tools/a', null], ['/tools/b', null], ['/blog', 1], ['/blog/deep', 5]]);
  assert.deepEqual(links.farGroups(depth), [
    { page: '/tools', clicks_from_home: null, under: ['/tools/a', '/tools/b'] },
    { page: '/blog/deep', clicks_from_home: 5, under: [] },
  ]);
  assert.deepEqual(links.farGroups(depth, new Set(['/tools'])).map((g) => g.page), ['/blog/deep']);
});

test('the task says every kind of link work there is', () => {
  const { title, why } = links.linkTaskText({ targets: [], orphans: [], far: [{ page: '/tools', under: ['/tools/a', '/tools/b'] }], thin: [{ page: '/about', links_in_text: 1 }] });
  assert.equal(title, 'Internal links: 3 pages can’t be reached from the home page in 3 clicks; 1 page links to few of your other pages');
  assert.match(why, /\/tools and the 2 pages under it can’t be reached from the home page/);
  assert.match(why, /\/about links to only 1 other page in its text/);
});

const audit = async (rows: [string, string, string, string][]) => {
  const [a] = await db.q(`INSERT INTO seo_audits (business_id, finished_at) VALUES ($1, now()) RETURNING id`, [bid]);
  for (const [check, page, status, detail] of rows)
    await db.q(`INSERT INTO seo_checks (business_id, audit_id, check_id, page, status, detail) VALUES ($1, $2, $3, $4, $5, $6)`, [bid, a.id, check, page, status, detail]);
};
const link = (from: string, to: string, body = true) => db.q(`INSERT INTO seo_links (business_id, from_path, to_path, anchor, in_body) VALUES ($1, $2, $3, 'x', $4)`, [bid, from, to, body]);

test('after an audit: one Internal links task for pages far from home and thin text, and its brief says where links go', async () => {
  await link('/', '/about'); await link('/about', '/'); await link('/tools', '/tools/a'); await link('/tools/a', '/tools');
  await audit([
    ['depth', '/', 'pass', '0 clicks from the home page.'], ['depth', '/about', 'pass', '1 click from the home page.'],
    ['depth', '/tools', 'warn', 'Can’t be reached from the home page by following links.'], ['depth', '/tools/a', 'warn', 'Can’t be reached from the home page by following links.'],
    ['text_links', '/about', 'warn', '1 link to your other pages in the content.'], ['text_links', '/', 'pass', '4 links to your other pages.'],
  ]);
  assert.equal(await links.ensureLinkTask(bid), 1);
  const [t] = await db.q(`SELECT title, impact, check_id FROM seo_tasks WHERE business_id = $1`, [bid]);
  assert.match(t.title, /2 pages can’t be reached from the home page in 3 clicks; 1 page links to few/);
  assert.equal(t.impact, 'high');
  assert.match(t.check_id, /^links:/);
  const b = await links.linkBrief(bid);
  assert.deepEqual(b.far.map((g) => [g.page, g.under]), [['/tools', ['/tools/a']]]);
  assert.deepEqual(b.thin, [{ page: '/about', links_in_text: 1 }]);
  assert.deepEqual(b.near, ['/ (home)', '/about (1 click)'], 'where a link brings them closer');
});

test('a page an open links task already works on isn’t asked for twice', async () => {
  await link('/', '/about');
  await audit([['depth', '/', 'pass', '0 clicks from the home page.'], ['depth', '/tools', 'warn', 'Can’t be reached from the home page by following links.'],
    ['depth', '/tools/a', 'warn', 'Can’t be reached from the home page by following links.'], ['text_links', '/tools/a', 'warn', '0 links to your other pages in the content.']]);
  await S.addTasks(bid, [{ title: 'Put the free tools one click from every page', why: 'x', steps: [], proof: '', who: 'flash', kind: 'links', impact: 'high', pages: ['/tools'], check_id: 'stuck:free seo tools:links', due: '2026-12-20' } as any], { from: 'audit' });
  assert.equal(await links.ensureLinkTask(bid), 0, 'nothing else needs links');
});
