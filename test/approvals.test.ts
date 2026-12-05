// What happens after the owner decides on an item (src/approvals.ts): every module goes through its own hooks, and
// Social's approve → scheduled → posted at its time keeps working. Run: npm test
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startDb, stopDb, reset, addBusiness } from './helpers.ts';

let q: typeof import('../src/db.ts').q;
let store: typeof import('../src/store.ts');
let A: typeof import('../src/approvals.ts');
let social: import('../src/tools/types.ts').Tool;
let data: typeof import('../modules/social/lib/data.ts');
let posting: typeof import('../modules/social/lib/posting.ts');
let hb: typeof import('../src/heartbeat.ts');

/** A module with only the two hooks, recording what it was told. */
const calls: string[] = [];
const deliverer: any = {
  id: 'deliverer', name: 'Deliverer', version: '1.0.0', steps: {},
  async decided(_b: number, item: any, action: string, reason = '') { calls.push(`decided:${item.id}:${action}${reason ? `:${reason}` : ''}`); },
  async approved(bid: number, item: any, o: any = {}) {
    calls.push(`approved:${item.id}${o.now ? ':now' : ''}${o.retry ? ':retry' : ''}`);
    if (o.now === true && item.title === 'refuse') throw new Error('Not connected.');
    await store.deliver(bid, item.id, 'scheduled');
  },
};
const quiet: any = { id: 'quiet', name: 'No hooks', version: '1.0.0', steps: {} };

before(async () => {
  const app = await startDb();
  q = app.db.q;
  store = await import('../src/store.ts');
  A = await import('../src/approvals.ts');
  social = (await import('../modules/social/module.ts')).social;
  data = await import('../modules/social/lib/data.ts');
  posting = await import('../modules/social/lib/posting.ts');
  hb = app.heartbeat;
  app.heartbeat.useTools([deliverer, quiet, social]);
  console.error = () => {};
  console.log = () => {};
});
after(stopDb);
beforeEach(async () => { await reset(); calls.length = 0; });

const ready = async (bid: number, tool: string, title = 'A thing', extra: Record<string, unknown> = {}) => {
  const id = await store.putItem(bid, { tool, kind: tool === 'social' ? 'post' : 'thing', title, ...extra });
  return id;
};
const move = async (bid: number, id: string, action: string) => {
  const r = await store.moveItem(bid, id, action);
  assert.ok(r.item, r.error);
  return A.afterMove(bid, r.item!, action);
};

// ---------------------------------------------------------------- every module, the same way

test('approve: the tool learns from it, then starts delivery; the item comes back as it is now', async () => {
  const bid = await addBusiness('A');
  const id = await ready(bid, 'deliverer');
  const item = await move(bid, id, 'approve');
  assert.deepEqual(calls, [`decided:${id}:approve`, `approved:${id}`]);
  assert.equal(item.status, 'scheduled');
});

test('discard: the tool learns from it, nothing is delivered', async () => {
  const bid = await addBusiness('A');
  const id = await ready(bid, 'deliverer');
  const item = await move(bid, id, 'discard');
  assert.deepEqual(calls, [`decided:${id}:discard`]);
  assert.equal(item.status, 'discarded');
});

test('a tool without hooks: moves still work', async () => {
  const bid = await addBusiness('A');
  const id = await ready(bid, 'quiet');
  assert.equal((await move(bid, id, 'approve')).status, 'approved');
});

test('a hook that fails doesn’t undo the owner’s move', async () => {
  const bid = await addBusiness('A');
  const id = await ready(bid, 'deliverer');
  const was = deliverer.decided;
  deliverer.decided = async () => { throw new Error('lessons broke'); };
  try { assert.equal((await move(bid, id, 'approve')).status, 'scheduled'); } finally { deliverer.decided = was; }
});

test('post now and try again go through `approved`, with their reason when they can’t', async () => {
  const bid = await addBusiness('A');
  const id = await ready(bid, 'deliverer');
  await assert.rejects(A.deliverNow(bid, id), /Only an approved item/);
  await store.moveItem(bid, id, 'approve');
  assert.equal((await A.deliverNow(bid, id)).status, 'scheduled');
  assert.deepEqual(calls, [`approved:${id}:now`]);

  const no = await ready(bid, 'deliverer', 'refuse');
  await store.moveItem(bid, no, 'approve');
  await assert.rejects(A.deliverNow(bid, no), /Not connected/);

  await A.retryDelivery(bid, id);
  assert.equal(calls.at(-1), `approved:${id}:retry`);

  const plain = await ready(bid, 'quiet');
  await store.moveItem(bid, plain, 'approve');
  await assert.rejects(A.deliverNow(bid, plain), /isn’t sent from here/);
  await assert.rejects(A.retryDelivery(bid, 'nope'), /No item/);
});

// ---------------------------------------------------------------- Social posts (its hook, called directly: its
// `decided` writes lessons into the business's folder, which tests don't touch)

/** Posting looks connected: an Instagram token and an image host. Nothing is called; the publish step never runs. */
async function connectPosting(bid: number) {
  await store.setConnector(bid, 'instagram_api', { status: 'on', account: '@test', secret: { key: 'x' }, data: { userId: '1' } });
  await store.setConnector(bid, 'imgbb', { status: 'on', account: 'Key …x', secret: { key: 'x' } });
}
const publishRuns = async (bid: number) => q(`SELECT run_at, input, max_attempts FROM runs WHERE business_id = $1 AND tool = 'social' AND step = 'publish' ORDER BY id`, [bid]);
const inTwoDays = () => { const d = new Date(Date.now() + 2 * 86_400_000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

test('Social: an approved post is scheduled for its slot, and the publish job is booked for that time', async () => {
  const bid = await addBusiness('A');
  await connectPosting(bid);
  const day = inTwoDays();
  const slot = await data.addSlot(bid, { day, at: '19:30', purpose: 'teach', ending: '' });
  const id = await ready(bid, 'social', 'A post', { slot, format: 'image' });
  const r = await store.moveItem(bid, id, 'approve');
  await social.approved!(bid, r.item!);
  const it = (await store.getItem(bid, id))!;
  assert.equal(it.status, 'scheduled');
  const [run, more] = await publishRuns(bid);
  assert.ok(run && !more, 'one publish job');
  const [y, m, d] = day.split('-').map(Number);
  assert.equal(new Date(run.run_at).getTime(), new Date(y, m - 1, d, 19, 30).getTime());
  assert.equal(run.input.item, id);
});

test('Social: without posting connected, approve leaves the post approved; post now says what to connect', async () => {
  const bid = await addBusiness('A');
  const id = await ready(bid, 'social');
  await store.moveItem(bid, id, 'approve');
  await social.approved!(bid, (await store.getItem(bid, id))!);
  assert.equal((await store.getItem(bid, id))!.status, 'approved');
  assert.equal((await publishRuns(bid)).length, 0);
  await assert.rejects(A.deliverNow(bid, id), /Connect Instagram posting/);
});

test('Social: post now books the publish job now; try again on a failed post queues it once more', async () => {
  const bid = await addBusiness('A');
  await connectPosting(bid);
  const id = await ready(bid, 'social');
  await store.moveItem(bid, id, 'approve');
  assert.equal((await A.deliverNow(bid, id)).status, 'scheduled');
  const [run] = await publishRuns(bid);
  assert.ok(Math.abs(new Date(run.run_at).getTime() - Date.now()) < 60_000, 'due now');

  await store.deliver(bid, id, 'failed', { error: 'Instagram said no' });
  await q(`UPDATE runs SET status = 'failed' WHERE business_id = $1`, [bid]);
  assert.equal((await A.retryDelivery(bid, id)).status, 'scheduled');
  assert.equal((await publishRuns(bid)).length, 2);
  await store.moveItem(bid, id, 'unapprove');
  await assert.rejects(A.retryDelivery(bid, id), /Only a post that failed/);
});

test('Social: taking back and re-approving for the same future slot creates a fresh publish job even if the first was stopped', async () => {
  const bid = await addBusiness('A');
  await connectPosting(bid);
  const day = inTwoDays();
  const slot = await data.addSlot(bid, { day, at: '19:30', purpose: 'teach', ending: '' });
  const id = await ready(bid, 'social', 'A post', { slot, format: 'image' });
  await store.moveItem(bid, id, 'approve');
  await social.approved!(bid, (await store.getItem(bid, id))!);
  const [firstRun] = await q(`SELECT id FROM runs WHERE business_id = $1 AND step = 'publish'`, [bid]);
  await hb.stopRun(Number(firstRun.id), bid);
  assert.equal((await q(`SELECT status FROM runs WHERE id = $1`, [firstRun.id]))[0].status, 'skipped');

  await store.moveItem(bid, id, 'unapprove');
  const r2 = await store.moveItem(bid, id, 'approve');
  await social.approved!(bid, r2.item!);
  const runs = await q(`SELECT id, status FROM runs WHERE business_id = $1 AND step = 'publish' ORDER BY id`, [bid]);
  assert.equal(runs.length, 2);
  assert.equal(runs[1].status, 'queued');
});

test('Social: missedReason allows posting within 2h outside quiet hours, and holds late or quiet-hour wakeups', () => {
  const now = new Date('2026-12-04T20:30:00+05:30');
  const settings = { tz: 'Asia/Kolkata', quiet: { on: true, from: '22:00', to: '07:00' } };
  assert.equal(posting.missedReason({ id: '1', tool: 'social', kind: 'post', title: 'x', status: 'scheduled', run_at: new Date('2026-12-04T19:30:00+05:30').toISOString() }, settings, now), null);
  assert.match(posting.missedReason({ id: '1', tool: 'social', kind: 'post', title: 'x', status: 'scheduled', run_at: new Date('2026-12-04T17:00:00+05:30').toISOString() }, settings, now)!, /2 hours/);
  const quietNow = new Date('2026-12-04T22:15:00+05:30');
  assert.match(posting.missedReason({ id: '1', tool: 'social', kind: 'post', title: 'x', status: 'scheduled', run_at: new Date('2026-12-04T21:45:00+05:30').toISOString() }, settings, quietNow)!, /Quiet hours/);
});

test('Social: a publish run waking >2h late holds the post in approved with missed info, and reschedule moves it to an open future slot', async () => {
  const bid = await addBusiness('A');
  await connectPosting(bid);
  await q(`INSERT INTO facts (business_id, section, text) VALUES ($1, 'about', 'A test shop')`, [bid]);
  const pastDay = '2026-12-01';
  const oldSlot = await data.addSlot(bid, { day: pastDay, at: '19:30', purpose: 'teach', ending: '' });
  const futureSlot = await data.addSlot(bid, { day: inTwoDays(), at: '19:30', purpose: 'teach', ending: '' });
  const id = await ready(bid, 'social', 'Late post', { slot: oldSlot, format: 'image' });
  await data.setSlot(bid, oldSlot, { state: 'made', item_id: id });
  await store.moveItem(bid, id, 'approve');
  await store.deliver(bid, id, 'scheduled', { at: new Date(Date.now() - 3 * 3600_000) });

  const res = await social.steps.publish.run({
    business: bid, run: 1, input: { item: id }, progress: () => {}, signal: new AbortController().signal,
    think: async () => ({ text: '', cost: 0 }), log: () => {},
  } as any);
  assert.match(res.summary, /Missed its time/);
  const held = (await store.getItem(bid, id))!;
  assert.equal(held.status, 'approved');
  assert.ok((held.missed as any)?.reason);

  const moved = await posting.reschedulePost(bid, id);
  assert.equal(moved.slot.id, futureSlot);
  assert.equal(moved.item.status, 'scheduled');
  assert.equal(moved.item.missed, null);
  assert.equal((await publishRuns(bid)).length, 1);
});

test('Social: plan() heals a scheduled item whose publish run was stopped (skipped)', async () => {
  const bid = await addBusiness('A');
  await connectPosting(bid);
  await q(`INSERT INTO facts (business_id, section, text) VALUES ($1, 'about', 'A test shop')`, [bid]);
  const day = inTwoDays();
  const slot = await data.addSlot(bid, { day, at: '19:30', purpose: 'teach', ending: '' });
  const id = await ready(bid, 'social', 'Stopped post', { slot, format: 'image' });
  await store.moveItem(bid, id, 'approve');
  await social.approved!(bid, (await store.getItem(bid, id))!);
  await q(`UPDATE runs SET status = 'skipped' WHERE business_id = $1 AND step = 'publish'`, [bid]);

  const biz = (await store.getBusinessRow(bid))!;
  await social.plan!({ businesses: [biz] });
  const it = (await store.getItem(bid, id))!;
  assert.equal(it.status, 'approved');
  assert.equal(it.missed, null, 'a future scheduled post whose run was stopped is unscheduled without a missed badge');

  // Moving a missed post to a future date via the Calendar slot route clears `missed` and schedules it.
  const pastDay = '2026-12-01';
  const oldSlot = await data.addSlot(bid, { day: pastDay, at: '19:30', purpose: 'teach', ending: '' });
  const id2 = await ready(bid, 'social', 'Moved post', { slot: oldSlot, format: 'image' });
  await data.setSlot(bid, oldSlot, { state: 'made', item_id: id2 });
  await store.moveItem(bid, id2, 'approve');
  await store.deliver(bid, id2, 'scheduled', { at: new Date(Date.now() - 3 * 3600_000) });
  await posting.missPost(bid, (await store.getItem(bid, id2))!, 'Missed');
  assert.ok(((await store.getItem(bid, id2))!.missed as any)?.at);
  await social.routes!.slot(bid, { id: oldSlot, day: inTwoDays(), at: '19:30' });
  const moved = (await store.getItem(bid, id2))!;
  assert.equal(moved.status, 'scheduled');
  assert.equal(moved.missed, null);
});
