// Backlinks that finish (modules/seo/lib/backlinks.ts, SEO 1.6.0): a directory never ends "failed" silently. A try that
// doesn't finish is tried again, then becomes a task; details the owner gives are saved for every later directory;
// a discard with words still skips; a badge Flash can't draft or publish becomes the owner's task. Run: npm test
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startDb, stopDb, reset, addBusiness } from './helpers.ts';

let q: typeof import('../src/db.ts').q;
let store: typeof import('../src/store.ts');
let bl: typeof import('../modules/seo/lib/backlinks.ts');
let bid = 0;

before(async () => {
  const app = await startDb();
  q = app.db.q;
  store = await import('../src/store.ts');
  bl = await import('../modules/seo/lib/backlinks.ts');
});
after(stopDb);
beforeEach(async () => {
  await reset();
  bid = await addBusiness('Test');
});

async function dir(id: string, status: string, extra: Record<string, unknown> = {}) {
  await q(`INSERT INTO seo_backlinks (business_id, directory_id, name, domain, url, status, attempts, fillable, badge_item_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
  [bid, id, `Dir ${id}`, `${id}.example`, `https://${id}.example`, status, extra.attempts ?? 0, JSON.stringify(extra.fillable ?? {}), extra.badge_item_id ?? '']);
}
const row = async (id: string) => (await q('SELECT * FROM seo_backlinks WHERE business_id = $1 AND directory_id = $2', [bid, id]))[0];
const task = async (id: string) => (await q('SELECT status, payload FROM tasks WHERE business_id = $1 AND id = $2', [bid, id]))[0];

test('a directory left "submitting" by a run that died is tried again, then becomes a help task', async () => {
  await dir('a', 'submitting', { attempts: 1 });
  await bl.recoverBacklinks(bid);
  assert.equal((await row('a')).status, 'retry');

  await q(`UPDATE seo_backlinks SET status = 'submitting', attempts = 2 WHERE business_id = $1 AND directory_id = 'a'`, [bid]);
  await bl.recoverBacklinks(bid);
  assert.equal((await row('a')).status, 'needs_help');
  const t = await task(`t-seo-blhelp-${bid}-a`);
  assert.equal(t?.status, 'open');
  assert.equal(t.payload.flow, 'seo_backlink_help');
});

test('a submission still running is left alone; a retry comes due after 3 hours', async () => {
  const [run] = await q(`INSERT INTO runs (tool, step, business_id, status, dedupe_key) VALUES ('seo', 'backlink_submit', $1, 'running', 'k1') RETURNING id`, [bid]);
  await dir('live', 'submitting', { attempts: 1 });
  await q(`UPDATE seo_backlinks SET last_run_id = $2 WHERE business_id = $1 AND directory_id = 'live'`, [bid, run.id]);
  await dir('r', 'retry', { attempts: 1 });
  await q(`UPDATE seo_backlinks SET updated_at = now() - interval '4 hours' WHERE business_id = $1 AND directory_id = 'r'`, [bid]);
  await bl.recoverBacklinks(bid);
  assert.equal((await row('live')).status, 'submitting');
  assert.equal((await row('r')).status, 'queued');
});

test('details the owner gives are saved for every later directory, then the directory is submitted again', async () => {
  await dir('i', 'needs_info', { fillable: { missing: [{ label: 'Launch year', kind: 'text' }, { label: 'Logo', kind: 'file' }] } });
  const first = await bl.answerInfo(bid, 'i', 'Launch year', '2025');
  assert.equal(first.next?.label, 'Logo');
  assert.equal((await bl.getSettings(bid)).materials.answers?.['Launch year'], '2025');

  await assert.rejects(bl.answerInfo(bid, 'i', 'Logo', 'done'), /Upload it first/);
  await bl.patchSettings(bid, { materials: { logo_rel: 'seo/backlinks/logo.png' } });
  const done = await bl.answerInfo(bid, 'i', 'Logo', 'done');
  assert.equal(done.next, null);
  const r = await row('i');
  assert.equal(r.status, 'queued');
  assert.equal(r.attempts, 0);
  const [run] = await q(`SELECT input FROM runs WHERE business_id = $1 AND step = 'backlink_submit'`, [bid]);
  assert.equal(run.input.directoryId, 'i');
});

test('discarding a paid directory with words still skips it', async () => {
  await dir('p', 'needs_approval');
  await store.putItem(bid, { id: 'r-bl-paid-x', tool: 'seo', kind: 'backlink_paid', directoryId: 'p', title: 'Paid' });
  await store.moveItem(bid, 'r-bl-paid-x', 'discard');
  await store.patchItem(bid, 'r-bl-paid-x', { feedback: { kind: 'discard', text: 'i do not want to pay', next: 'skip' } });
  await bl.syncDiscarded(bid, [await store.getItem(bid, 'r-bl-paid-x')]);
  const r = await row('p');
  assert.equal(r.status, 'skipped');
  assert.match(r.notes, /do not want to pay/);
});

test('a badge edit that keeps failing to publish becomes the owner’s task', async () => {
  await dir('b', 'needs_badge');
  await bl.redraftBadge(bid, { backlinkDir: 'b', redrafts: 2 }, 'the text to change isn’t there any more');
  const t = await task(`t-seo-blbadge-${bid}-b`);
  assert.equal(t?.status, 'open');
  assert.equal(t.payload.flow, 'seo_backlink_badge');
});

test('the owner’s retry clears the tries and passes their words to the next try', async () => {
  await dir('h', 'needs_help', { attempts: 2 });
  await bl.retryDirectory(bid, 'h', 'The owner said: use the free plan', 'test');
  const r = await row('h');
  assert.equal(r.status, 'queued');
  assert.equal(r.attempts, 0);
  assert.match(r.owner_note, /free plan/);
});
