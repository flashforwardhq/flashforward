// Ready for you, from a chat (app 1.4.0): Flash proposes, the owner says yes, then src/ready.ts runs it. Checked on a
// throwaway database (never data/postgres); the loop isn't started, so follow-ups are only queued, never run.
// Run: npm test
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startDb, stopDb, reset, addBusiness } from './helpers.ts';

let store: typeof import('../src/store.ts');
let ready: typeof import('../src/ready.ts');
let db: typeof import('../src/db.ts');
let bid = 0;

before(async () => {
  await startDb();
  store = await import('../src/store.ts');
  ready = await import('../src/ready.ts');
  db = await import('../src/db.ts');
});
after(stopDb);
beforeEach(async () => { await reset(); bid = await addBusiness('Pillar'); });

const day = (n: number) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA');
const taskOf = async (id: string) => (await store.listTasks(bid)).find((x: any) => x.id === id) as any;
/** The trust question of 9 Dec, as SEO & AEO raises it. */
async function trustTask() {
  await db.q(`INSERT INTO seo_trust (business_id, key, question, section) VALUES ($1, 'author', 'Who should be credited on Pillar''s guides and comparisons?', 'about')`, [bid]);
  await store.putTask(bid, { id: 't-trust', kind: 'answer', title: 'Who should be credited on Pillar’s guides and comparisons?', flow: 'seo_trust', tool: 'seo', trustKey: 'author', recommend: 'The founder' });
  return (await ready.loadSubject(bid, { task: 't-trust' }))!;
}

test('the bug of 9 Dec: saying yes to the answer saves it to Your business and closes the task', async () => {
  const s = await trustTask();
  const { proposal } = await ready.propose(bid, 'c-1', s, { say: 'Save Rajat as the author', steps: [{ do: 'save', answer: 'Rajat Gupta, Product Manager' }] });
  assert.ok(proposal, 'a question task can propose saving the answer');
  const { outcome } = await ready.confirm(bid, proposal.id);
  assert.equal(outcome.closed, true);
  assert.deepEqual(outcome.receipts, ['Saved · Your business']);
  const [row] = await db.q(`SELECT answer FROM seo_trust WHERE business_id = $1 AND key = 'author'`, [bid]);
  assert.equal(row.answer, 'Rajat Gupta, Product Manager');
  assert.match(await store.factsText(bid), /Rajat Gupta, Product Manager/);
  const t = await taskOf('t-trust');
  assert.equal(t.status, 'done', 'out of Ready for you');
  assert.match(t.note, /Answered: Rajat Gupta/);
  // A second yes (a double click, two tabs) runs nothing again.
  const again = await ready.confirm(bid, proposal.id);
  assert.deepEqual(again.outcome.receipts, ['Saved · Your business']);
  assert.equal((await ready.getProposal(bid, proposal.id))!.status, 'done');
});

test('a question task has nothing to change: Flash can\'t propose it, and the server refuses it', async () => {
  const s = await trustTask();
  const r = await ready.propose(bid, 'c-1', s, { say: 'x', steps: [{ do: 'change', text: 'make it shorter' }] });
  assert.equal(r.proposal, null);
  assert.match(r.note, /question for you/);
  await assert.rejects(ready.taskFollowUp(bid, s.kind === 'task' ? s.task : null, 'change', 'make it shorter'), (e: any) => e.code === 400 && /question for you/.test(e.message));
});

test('a proposal belongs to its chat: a newer one in the same chat replaces it, another chat leaves it alone', async () => {
  const s = await trustTask();
  const a1 = (await ready.propose(bid, 'c-a', s, { say: 'one', steps: [{ do: 'save', answer: 'A' }] })).proposal;
  const b1 = (await ready.propose(bid, 'c-b', s, { say: 'other chat', steps: [{ do: 'later', day: day(7) }] })).proposal;
  assert.equal((await ready.getProposal(bid, a1.id))!.status, 'open', 'another chat doesn\'t touch it');
  const a2 = (await ready.propose(bid, 'c-a', s, { say: 'corrected', steps: [{ do: 'save', answer: 'B' }] })).proposal;
  assert.equal((await ready.getProposal(bid, a1.id))!.status, 'replaced');
  await assert.rejects(ready.confirm(bid, a1.id), /replaced by a newer one/);
  assert.equal((await ready.openProposal(bid, 'c-a'))!.id, a2.id);
  assert.equal((await ready.openProposal(bid, 'c-b'))!.id, b1.id);
});

test('no runs nothing: a declined proposal can\'t be confirmed', async () => {
  const s = await trustTask();
  const { proposal } = await ready.propose(bid, 'c-1', s, { say: 'x', steps: [{ do: 'save', answer: 'A' }] });
  assert.equal((await ready.decline(bid, proposal.id)).status, 'declined');
  await assert.rejects(ready.confirm(bid, proposal.id), /said no/);
  const [row] = await db.q(`SELECT answer FROM seo_trust WHERE business_id = $1`, [bid]);
  assert.equal(row.answer, null);
  assert.equal((await taskOf('t-trust')).status, 'open');
});

test('a proposal for something no longer waiting doesn\'t run', async () => {
  const s = await trustTask();
  const { proposal } = await ready.propose(bid, 'c-1', s, { say: 'x', steps: [{ do: 'save', answer: 'A' }] });
  await store.setTask(bid, 't-trust', 'done', 'Answered elsewhere');
  await assert.rejects(ready.confirm(bid, proposal.id), /isn’t waiting in Ready for you/);
  assert.equal((await ready.getProposal(bid, proposal.id))!.status, 'failed');
});

test('later: a task leaves Ready for you until that day', async () => {
  await store.putTask(bid, { id: 't-do', kind: 'do', title: 'Change a host setting', flow: 'seo_task', tool: 'seo', seoTask: 1 });
  const s = (await ready.loadSubject(bid, { task: 't-do' }))!;
  const { proposal } = await ready.propose(bid, 'c-1', s, { say: 'Next week', steps: [{ do: 'later', day: day(7) }] });
  const { outcome } = await ready.confirm(bid, proposal.id);
  assert.match(outcome.receipts[0], /^Moved to /);
  const t = await taskOf('t-do');
  assert.ok(t.later && new Date(t.later).getTime() > Date.now() + 5 * 864e5);
  assert.equal(t.status, 'open', 'still a task, just later');
});

test('discard keeps the owner\'s reason; essentials can\'t be discarded', async () => {
  await store.putTask(bid, { id: 't-x', kind: 'do', title: 'Write a comparison page' });
  const s = (await ready.loadSubject(bid, { task: 't-x' }))!;
  const { proposal } = await ready.propose(bid, 'c-1', s, { say: 'Skip it', steps: [{ do: 'discard', reason: 'we don’t write comparisons' }] });
  await ready.confirm(bid, proposal.id);
  const t = await taskOf('t-x');
  assert.ok(t.discarded_at);
  assert.match(t.note, /we don’t write comparisons/);

  await store.putTask(bid, { id: 't-prof', kind: 'do', title: 'Create your business profile', flow: 'profile' });
  const p = (await ready.loadSubject(bid, { task: 't-prof' }))!;
  const r = await ready.propose(bid, 'c-2', p, { say: 'Skip', steps: [{ do: 'discard', reason: '' }] });
  assert.equal(r.proposal, null);
  assert.match(r.note, /can’t be discarded/);
  assert.equal((await taskOf('t-prof')).status, 'open');
});

test('done: a task the owner does closes, through its module', async () => {
  // A core task (no flow): "done" just closes it.
  await store.putTask(bid, { id: 't-core', kind: 'do', title: 'Check the logo' });
  const s = (await ready.loadSubject(bid, { task: 't-core' }))!;
  assert.ok(ready.allowedFor(s).includes('done'));
  const { proposal } = await ready.propose(bid, 'c-1', s, { say: 'Done', steps: [{ do: 'done' }] });
  const { outcome } = await ready.confirm(bid, proposal.id);
  assert.equal(outcome.closed, true);
  assert.equal((await taskOf('t-core')).status, 'done');
  // A module's task with no "done" hook (it closes by itself when it's sorted) can't be marked done by hand.
  await store.putTask(bid, { id: 't-pub', kind: 'fix', title: 'A fix didn’t go live', flow: 'seo_publish', tool: 'seo' });
  assert.ok(!ready.allowedFor((await ready.loadSubject(bid, { task: 't-pub' }))!).includes('done'));
});

test('approvals: approve, and research that queues a follow-up for Flash', async () => {
  await store.putItem(bid, { id: 'r-a', tool: 'core', kind: 'note', title: 'A note', status: 'ready' } as any);
  const s = (await ready.loadSubject(bid, { item: 'r-a' }))!;
  const res = (await ready.propose(bid, 'c-1', s, { say: 'Look into it', steps: [{ do: 'research', text: 'What do competitors say?' }] })).proposal;
  const out = await ready.confirm(bid, res.id);
  assert.equal(out.outcome.followups.length, 1);
  assert.ok(out.outcome.followups[0].run, 'a follow-up run is queued (the loop isn\'t running in tests)');
  assert.equal((await store.getItem(bid, 'r-a'))!.status, 'ready', 'research leaves it waiting');
  const ok = (await ready.propose(bid, 'c-1', s, { say: 'Approve', steps: [{ do: 'approve' }] })).proposal;
  const done = await ready.confirm(bid, ok.id);
  assert.equal(done.outcome.closed, true);
  assert.equal((await store.getItem(bid, 'r-a'))!.status, 'approved');
});
