// Approved changes going live together (SEO 1.23.0): one push 30 minutes after the first approval, one commit a page.
// A site from before keeps publishing right away. Real git, in temp folders; the loop isn't started, so runs only queue.
import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startDb, stopDb, reset, addBusiness } from './helpers.ts';

let S: typeof import('../modules/seo/lib/store.ts');
let pub: typeof import('../modules/seo/lib/publish.ts');
let seo: typeof import('../modules/seo/module.ts').seo;
let store: typeof import('../src/store.ts');
let approvals: typeof import('../src/approvals.ts');
let q: typeof import('../src/db.ts').q;
let bid = 0, dir = '', site = '';
const git = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
before(async () => {
  q = (await startDb()).db.q;
  S = await import('../modules/seo/lib/store.ts');
  pub = await import('../modules/seo/lib/publish.ts');
  seo = (await import('../modules/seo/module.ts')).seo;
  store = await import('../src/store.ts');
  approvals = await import('../src/approvals.ts');
});
after(async () => { await stopDb(); if (dir) rmSync(dir, { recursive: true, force: true }); });
beforeEach(async () => {
  await reset(); bid = await addBusiness('Acme');
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = mkdtempSync(join(tmpdir(), 'ff-pub-')); site = join(dir, 'site');
  git(dir, 'init', '-q', '--bare', '-b', 'main', 'hub.git'); git(dir, 'clone', '-q', 'hub.git', 'site');
  git(site, 'config', 'user.name', 'T'); git(site, 'config', 'user.email', 't@example.test'); git(site, 'checkout', '-q', '-B', 'main');
  for (const f of ['a', 'b', 'c']) writeFileSync(join(site, `${f}.html`), `<h1>Old ${f}</h1>`);
  git(site, 'add', '.'); git(site, 'commit', '-q', '-m', 'start'); git(site, 'push', '-q', '-u', 'origin', 'main');
});
const setUp = (every: number) => S.patchSite(bid, { url: 'https://example.test', source: 'folder', folder: site, publish: 'live', publish_every: every });
const fix = (f: string) => store.putItem(bid, { tool: 'seo', kind: 'fix', title: `/${f}`, page: `/${f}`, changes: [{ field: 'Text', file: `${f}.html`, before: `Old ${f}`, after: `New ${f}` }] } as any);
const move = async (id: string, action: string) => { const r = await store.moveItem(bid, id, action); assert.ok(r.item, r.error); return approvals.afterMove(bid, r.item!, action); };
const ago = (id: string, min: number) => q(`UPDATE items SET decided_at = now() - make_interval(mins => $2) WHERE id = $1`, [id, min]);
const runs = () => q(`SELECT id, status, run_at, input FROM runs WHERE business_id = $1 AND step = 'publish' AND status = 'queued' ORDER BY id`, [bid]);
const pushes = () => Number(git(join(dir, 'hub.git'), 'rev-list', '--count', 'main')) - 1;
const mins = (d: any) => Math.round((+new Date(d) - Date.now()) / 60_000) + 0; // + 0: never -0

test('updating: a site from before publishes each approval right away, and a new one starts together', async () => {
  await q(`INSERT INTO seo_sites (business_id, url, source, folder, publish) VALUES ($1, 'https://example.test', 'folder', $2, 'live')`, [bid, site]);
  assert.equal((await S.getSite(bid)).publish_every, 0);
  await move(await fix('a'), 'approve');
  const [r] = await runs();
  assert.ok(mins(r.run_at) <= 0); assert.equal(r.input.now, true);
  await seo.routes!.savePublish(bid, { mode: 'pr' });
  assert.equal((await S.getSite(bid)).publish_every, 0, 'changing the way keeps their choice');
  const two = await addBusiness('New');
  await seo.routes!.savePublish(two, { mode: 'live' });
  assert.equal((await S.getSite(two)).publish_every, 30);
});

test('the first approval starts the wait, later ones join it, and one push carries a commit a page', async () => {
  await setUp(30);
  const a = await fix('a'), b = await fix('b');
  await move(a, 'approve'); await ago(a, 20);
  await move(b, 'approve');
  const booked = await runs();
  assert.equal(booked.length, 1, 'one publish for both'); assert.equal(mins(booked[0].run_at), 10, 'the wait didn’t start over');
  assert.match(String((await store.getItem(bid, b) as any).done), /^Goes live at \d\d:\d\d$/);
  assert.equal(await S.publishBusy(bid), null, 'booked for later isn’t busy');
  const early = await pub.publishFixes(bid);
  assert.equal(early.published, 0); assert.match(early.summary, /go live together at/); assert.equal(pushes(), 0);
  await ago(a, 31);
  const r = await pub.publishFixes(bid);
  assert.equal(r.published, 2); assert.equal(pushes(), 2, 'a commit for each page');
  const commits = await Promise.all([a, b].map(async (id) => (await store.getItem(bid, id) as any).publish.commit));
  assert.notEqual(commits[0], commits[1]);
  await pub.undoFix(bid, a);
  assert.match(git(join(dir, 'hub.git'), 'show', 'main:a.html'), /Old a/); assert.match(git(join(dir, 'hub.git'), 'show', 'main:b.html'), /New b/);
});

test('one taken back doesn’t go out, and the others’ time moves; none left: nothing is booked', async () => {
  await setUp(30);
  const a = await fix('a'), b = await fix('b');
  await move(a, 'approve'); await ago(a, 20); await move(b, 'approve'); await ago(b, 5);
  await move(a, 'unapprove');
  assert.deepEqual((await runs()).map((r: any) => mins(r.run_at)), [25]);
  assert.equal((await store.getItem(bid, a) as any).done, null);
  await move(b, 'unapprove');
  assert.equal((await runs()).length, 0);
});

test('Publish now sends everything, and Try again doesn’t wait or take the others along', async () => {
  await setUp(30);
  const a = await fix('a'), b = await fix('b');
  await move(a, 'approve'); await move(b, 'approve');
  await q(`UPDATE items SET status = 'failed', payload = payload || '{"publish":{"status":"error"}}' WHERE id = $1`, [a]);
  await seo.routes!.retryFix(bid, { id: a });
  assert.equal((await runs()).filter((r: any) => mins(r.run_at) <= 0).length, 1);
  assert.equal((await pub.publishFixes(bid)).published, 1);
  assert.equal((await store.getItem(bid, b))!.status, 'approved', 'still waiting for its time');
  await q(`UPDATE runs SET status = 'done' WHERE input->>'now' = 'true'`);
  await seo.routes!.publishNow(bid, {});
  assert.equal((await runs()).some((r: any) => r.input.all === true), true);
  assert.equal((await pub.publishFixes(bid, undefined, true)).published, 1);
});

test('Pause cancels the booked publish; switching to right away sends what waits', async () => {
  await setUp(30);
  await move(await fix('a'), 'approve');
  await seo.routes!.publishPause(bid, {});
  assert.equal((await runs()).length, 0);
  await S.patchSite(bid, { publish_paused: false });
  await pub.bookTogether(bid); await pub.bookTogether(bid);
  assert.equal((await runs()).length, 1, 'booked once');
  const r: any = await seo.routes!.publishTogether(bid, { on: false });
  assert.ok(r.run); assert.equal(r.every, 0);
  assert.deepEqual((await runs()).map((x: any) => mins(x.run_at)), [0]);
});

test('the computer was off when the time came: it goes out at the next chance', async () => {
  await setUp(30);
  const a = await fix('a');
  await move(a, 'approve'); await ago(a, 300);
  const due = await seo.plan!({ businesses: [await store.getBusinessRow(bid)] as any });
  assert.ok(due.some((d) => d.step === 'publish'));
});

test('the dashboard says when it goes live', async () => {
  await setUp(30);
  await move(await fix('a'), 'approve');
  const p = ((await seo.state!(bid)) as any).publish;
  assert.equal(mins(p.at), 30); assert.equal(p.every, 30); assert.equal(p.running, false);
  assert.deepEqual(p.waiting.map((w: any) => [w.page, w.approved]), [['/a', true]]);
});
