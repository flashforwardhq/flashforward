import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { addBusiness, startDb, stopDb } from './helpers.ts';

let q: typeof import('../src/db.ts').q;
let index: typeof import('../modules/seo/lib/indexing.ts');
let chromeIndexing: typeof import('../modules/seo/lib/indexing-chrome.ts').chromeIndexing;
before(async () => {
  ({ db: { q } } = await startDb());
  index = await import('../modules/seo/lib/indexing.ts');
  ({ chromeIndexing } = await import('../modules/seo/lib/indexing-chrome.ts'));
});
after(stopDb);

test('browser readings match exact audit URLs and keep priority inspection separate from report examples', () => {
  const property = 'sc-domain:example.com';
  const root = 'https://example.com/';
  const path = 'https://example.com/article';
  const exact = `${path}/?version=1`;
  const priority = 'https://example.com/priority';
  const unknown = 'https://example.com/unseen';
  const conflict = 'https://example.com/conflict';
  const canonical = 'Alternative page with proper canonical tag';
  const read = chromeIndexing(property, [
    { url: root, path: '/' }, { url: exact, path: '/article/' }, { url: priority, path: '/priority' },
    { url: unknown, path: '/unseen' }, { url: conflict, path: '/conflict' },
  ], [priority], [{ reason: canonical, pages: 8 }], 10);

  read.receive('INDEX_ROWS', { section: 'View data about indexed pages', rows: [[root, '2026-12-01'], [path], [`${path}/`], [`http://example.com/article/?version=1`], [`https://www.example.com/article/?version=1`], [conflict]] });
  read.receive('INDEX_ROWS', { section: canonical, rows: [[exact, '2026-02-31'], [conflict]] });
  read.receive('INDEX_ROWS', { section: 'Unrecognised reason', rows: [[unknown]] });
  read.receive('INDEX_URL', { url: unknown, indexed: false, reason: 'URL is unknown to Google' });
  read.receive('INDEX_URL', { url: priority, indexed: false, reason: 'URL is unknown to Google', lastCrawled: null });

  const { pageStatuses, issues } = read.readings();
  assert.deepEqual(Object.keys(pageStatuses), [root, exact, priority]);
  assert.equal(pageStatuses[root].lastCrawled, '2026-12-01');
  assert.equal(pageStatuses[exact].reason, canonical);
  assert.equal(pageStatuses[exact].lastCrawled, undefined);
  assert.equal(pageStatuses[priority].source, 'inspection');
  assert.deepEqual(issues[0].examples, ['/article/']);
});

test('weekly indexing saves URL details separately from totals and treats canonical exclusions as expected', async () => {
  const bid = await addBusiness('Indexing test');
  const property = 'sc-domain:example.com', page = 'https://example.com/alternate';
  const reason = 'Alternative page with proper canonical tag';
  await q('INSERT INTO seo_sites (business_id, gsc_property) VALUES ($1, $2)', [bid, property]);
  const result = await index.saveWeek(bid, 'chrome', {
    issues: [{ reason, pages: 4, examples: ['/alternate'] }], indexed: 11, notIndexed: 4,
    pageStatuses: { [page]: { indexed: false, reason, source: 'report' } },
  }, property);
  assert.deepEqual(result, { problems: 0, added: 0 });
  await q('UPDATE seo_index_issues SET problem = true WHERE business_id = $1', [bid]); // an old classification
  const state = await index.indexState(bid);
  assert.equal(state.pageStatuses[page]?.reason, reason);
  assert.equal(state.totals.indexed, 11);
  assert.equal(state.totals.pageStatuses, undefined);
  assert.equal(state.issues[0].problem, false);
  await q('UPDATE seo_sites SET gsc_property = $2 WHERE business_id = $1', [bid, 'sc-domain:other.example']);
  assert.deepEqual((await index.indexState(bid)).pageStatuses, {});
  await assert.rejects(index.saveWeek(bid, 'chrome', { issues: [], indexed: 0 }, property), /property changed/);
});
