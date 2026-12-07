// What came of a directory batch (modules/seo/lib/backlinks.ts `settleBatches`, SEO 1.3.0, the owner's ask of
// 2026-12-06): once every directory approved in a batch has reached an end, the batch says so (History), and Ready for
// you shows it. Directories Flash skipped by itself (paid only, couldn't be listed) don't use up the day: Flash offers
// as many others for today, waiting for the owner's OK. Otherwise an update from Flash says how it went. Run: npm test
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startDb, stopDb, reset, addBusiness } from './helpers.ts';

let q: typeof import('../src/db.ts').q;
let store: typeof import('../src/store.ts');
let bl: typeof import('../modules/seo/lib/backlinks.ts');
let today: () => string;
let bid = 0;

before(async () => {
  const app = await startDb();
  q = app.db.q;
  store = await import('../src/store.ts');
  bl = await import('../modules/seo/lib/backlinks.ts');
  today = (await import('../src/files.ts')).today;
});
after(stopDb);
beforeEach(async () => {
  await reset();
  bid = await addBusiness('Test');
});

async function dir(id: string, status: string, x: { pricing?: string; skipped_by?: string; pricing_live?: string; notes?: string; listing_url?: string; dr?: number } = {}) {
  await q(`INSERT INTO seo_backlinks (business_id, directory_id, name, domain, url, status, pricing, skipped_by, pricing_live, notes, listing_url, dr)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
  [bid, id, `Dir ${id}`, `${id}.example`, `https://${id}.example`, status, x.pricing ?? 'free', x.skipped_by ?? '', x.pricing_live ?? '', x.notes ?? '', x.listing_url ?? '', x.dr ?? 50]);
}
/** An approved batch of these directories, as the owner's go-ahead leaves it. */
async function batch(ids: string[], extra: Record<string, unknown> = {}, id = `r-bl-batch-${bid}-${today()}`) {
  await store.putItem(bid, { id, tool: 'seo', kind: 'backlink_batch', title: 'Today’s directory listings', batchDate: today(),
    directories: ids.map((d) => ({ id: d, name: `Dir ${d}`, selected: true })), ...extra });
  await q(`UPDATE items SET status = 'approved', decided_at = now() WHERE business_id = $1 AND id = $2`, [bid, id]);
  return id;
}
const item = async (id: string) => store.getItem(bid, id) as Promise<any>;
const notes = async () => q(`SELECT title, result FROM followups WHERE business_id = $1 AND source = 'note'`, [bid]);
const readyBatches = async () => q(`SELECT id, title, payload FROM items WHERE business_id = $1 AND kind = 'backlink_batch' AND status = 'ready'`, [bid]);

test('a batch with a directory still on its way isn’t written up yet', async () => {
  await dir('a', 'submitted');
  await dir('b', 'retry');
  const id = await batch(['a', 'b']);
  await bl.settleBatches(bid);
  assert.equal((await item(id)).outcome, undefined);
  assert.equal((await notes()).length, 0);
});

test('all three paid only: History says so, and three other directories are offered for today, with no note', async () => {
  await dir('toolify', 'skipped', { pricing: 'paid', skipped_by: 'flash', pricing_live: '$99' });
  await dir('aitoolnet', 'skipped', { pricing: 'paid', skipped_by: 'flash', pricing_live: '$9.90 one-time' });
  await dir('topai', 'skipped', { pricing: 'paid', skipped_by: 'flash', pricing_live: '$47 one-time minimum' });
  for (const [d, dr] of [['n1', 70], ['n2', 60], ['n3', 55], ['n4', 40]] as const) await dir(d, 'pending', { dr });
  await dir('paidone', 'pending', { pricing: 'paid', dr: 99 }); // never offered: free directories only
  const id = await batch(['toolify', 'aitoolnet', 'topai']);

  await bl.settleBatches(bid);
  const done = await item(id);
  assert.equal(done.done, '0 of 3 listed · 3 paid only');
  assert.equal(done.outcome.lines.length, 3);

  const [other] = await readyBatches();
  assert.equal(other.id, `r-bl-batch-${bid}-${today()}-more1`);
  assert.equal(other.title, '3 other directories I can try posting today');
  assert.deepEqual(other.payload.directories.map((d: any) => d.id), ['n1', 'n2', 'n3']);
  assert.match(other.payload.intro, /Dir toolify \(\$99\), Dir aitoolnet \(\$9\.90 one-time\) and Dir topai \(\$47 one-time minimum\) turned out to be paid only/);
  assert.match(other.payload.intro, /Here are 3 other directories I can try posting today\./);
  assert.equal(other.payload.round, 1);
  assert.equal((await q(`SELECT status FROM seo_backlinks WHERE business_id = $1 AND directory_id = 'n1'`, [bid]))[0].status, 'needs_approval');
  assert.equal((await notes()).length, 0);

  await bl.settleBatches(bid); // written up once
  assert.equal((await readyBatches()).length, 1);
});

test('listed and skipped by you: an update from Flash says how it went, nothing else is offered', async () => {
  await dir('a', 'submitted', { listing_url: 'https://a.example/pillar' });
  await dir('b', 'live');
  await dir('c', 'skipped'); // you skipped it
  await dir('n1', 'pending');
  const id = await batch(['a', 'b', 'c']);
  await bl.settleBatches(bid);
  assert.equal((await item(id)).done, '2 of 3 listed · 1 skipped by you');
  const [n] = await notes();
  assert.equal(n.title, 'Today’s directories: 2 of 3 listed · 1 skipped by you');
  assert.match(n.result.checked, /Dir a: sent, listing at https:\/\/a\.example\/pillar\./);
  assert.match(n.result.checked, /Dir c: you skipped it\./);
  assert.equal((await readyBatches()).length, 0);
});

test('skipped by Flash with nothing left to offer: the note says there are no other free directories', async () => {
  await dir('a', 'skipped', { pricing: 'paid', skipped_by: 'flash', pricing_live: '$20' });
  await dir('b', 'skipped', { skipped_by: 'flash', notes: 'Submissions are closed' });
  await batch(['a', 'b']);
  await bl.settleBatches(bid);
  const [n] = await notes();
  assert.match(n.result.short, /Dir a \(\$20\) turned out to be paid only, and Dir b couldn’t be listed, so I skipped them/);
  assert.match(n.result.did, /no other free directories left/);
});

test('a batch from before 1.3.0 (quiet) only gets its outcome in History', async () => {
  await dir('a', 'skipped', { pricing: 'paid', skipped_by: 'flash' });
  await dir('n1', 'pending');
  const id = await batch(['a'], { quiet: true });
  await bl.settleBatches(bid);
  assert.equal((await item(id)).done, '0 of 1 listed · 1 paid only');
  assert.equal((await notes()).length, 0);
  assert.equal((await readyBatches()).length, 0);
});

test('after three rounds of others the same day, the next ones wait for tomorrow’s batch', async () => {
  await dir('a', 'skipped', { pricing: 'paid', skipped_by: 'flash' });
  await dir('n1', 'pending');
  await batch(['a'], { round: 3 }, `r-bl-batch-${bid}-${today()}-more3`);
  await bl.settleBatches(bid);
  assert.equal((await readyBatches()).length, 0);
  assert.match((await notes())[0].result.did, /offered others three times today/);
});

test('Flash skipping a directory marks it as Flash’s skip; the owner moving it clears that', async () => {
  await dir('a', 'submitting');
  await bl.skipDirectory(bid, 'a', 'Submissions closed', 'flash');
  assert.equal((await q(`SELECT skipped_by FROM seo_backlinks WHERE business_id = $1 AND directory_id = 'a'`, [bid]))[0].skipped_by, 'flash');
  await bl.skipDirectory(bid, 'a', 'Skipped by you');
  assert.equal((await q(`SELECT skipped_by FROM seo_backlinks WHERE business_id = $1 AND directory_id = 'a'`, [bid]))[0].skipped_by, '');
});
