// Ready for you → With Flash (app 1.5.0): when the owner pushes back from a chat, the task or approval waits out of
// Ready for you while Flash works, then comes back with what Flash found written on it and in the chat. Checked on a
// throwaway database (never data/postgres). The loop isn't started: each follow-up is run here by hand, with a stand-in
// for the agent that answers with fixed lines, so no agent is called.
// Run: npm test
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startDb, stopDb, reset, addBusiness } from './helpers.ts';

let store: typeof import('../src/store.ts');
let ready: typeof import('../src/ready.ts');
let followup: typeof import('../src/followup.ts');
let db: typeof import('../src/db.ts');
let bid = 0;

before(async () => {
  await startDb();
  store = await import('../src/store.ts');
  ready = await import('../src/ready.ts');
  followup = await import('../src/followup.ts');
  db = await import('../src/db.ts');
});
after(stopDb);
beforeEach(async () => { await reset(); bid = await addBusiness('Pillar'); });

/** Run a follow-up the way the heartbeat would, with Flash's answer given as lines. Its run then ends. */
async function work(fid: number, lines: string[]) {
  const f = (await store.getFollowUp(bid, fid))!;
  const text = lines.join('\n');
  const ctx: any = {
    business: bid, run: f.run_id, input: { id: fid }, signal: new AbortController().signal, progress() {}, log() {},
    think: async (o: any) => { o.onEvent?.({ t: 'text', text: `${text}\n` }); return { ok: true, text }; },
  };
  try { await followup.runFollowUp(ctx); } finally { await db.q(`UPDATE runs SET status = 'done', ended_at = now() WHERE id = $1`, [f.run_id]); }
}
const chatMsgs = async (id: string) => ((await db.q(`SELECT msgs FROM chats WHERE business_id = $1 AND id = $2`, [bid, id]))[0]?.msgs ?? []) as any[];
const UPDATE = (did: string) => `UPDATE {"short":"Checked it","asked":"x","checked":"I looked at 5 competitors' pricing pages; 4 put the price in the title.","did":"${did}"}`;

test('research on an approval: it waits With Flash, then comes back first in the list with the findings on it, and no separate update', async () => {
  await store.putItem(bid, { id: 'r-old', tool: 'core', kind: 'note', title: 'An older approval', status: 'ready' } as any);
  await store.putItem(bid, { id: 'r-price', tool: 'core', kind: 'note', title: 'New title for /pricing', status: 'ready' } as any);
  await store.putChat(bid, 'c-price', 'About: pricing', [{ from: 'flash', text: 'This is waiting for your OK', item: 'r-price' }]);
  const s = (await ready.loadSubject(bid, { item: 'r-price', items: ['r-price'] }))!;
  const { proposal } = await ready.propose(bid, 'c-price', s, { say: 'Look into it', steps: [{ do: 'research', text: 'What do competitors put in their pricing titles?' }] });
  const { outcome } = await ready.confirm(bid, proposal.id);
  assert.match(outcome.text, /With Flash/);
  const fid = outcome.followups[0].id;

  let st: any = await store.state(bid);
  assert.deepEqual(st.ready.map((i: any) => i.id), ['r-old'], 'out of Ready for you while Flash works');
  assert.deepEqual(st.withFlashItems.map((i: any) => i.id), ['r-price']);
  assert.deepEqual(st.busy, [fid]);
  assert.equal(st.followups.find((f: any) => f.id === fid).via.chat, 'c-price', 'the follow-up knows its chat');

  // The owner's tab saves the chat meanwhile: it can't drop what Flash writes later.
  await work(fid, ['TASK {"title":"Check competitors’ pricing titles"}', UPDATE('I still think the new title is right.')]);
  // A tab that never saw Flash's message saves the chat again: the message stays.
  await store.putChat(bid, 'c-price', 'About: pricing', [{ from: 'flash', text: 'This is waiting for your OK', item: 'r-price' }, { from: 'you', text: 'look into it' }]);

  st = await store.state(bid);
  assert.deepEqual(st.ready.map((i: any) => i.id), ['r-price', 'r-old'], 'back, and first in the list');
  assert.deepEqual(st.busy, []);
  const back = st.ready[0];
  assert.match(back.flash_note.checked, /5 competitors/);
  assert.equal(back.flash_note.fu, fid);
  const f = await store.getFollowUp(bid, fid);
  assert.equal(f!.seen, true, 'the approval is the report: nothing extra in Updates from Flash');
  const msgs = await chatMsgs('c-price');
  const mine = msgs.filter((m) => m.srv === `fu-${fid}`);
  assert.equal(mine.length, 1, 'written into the chat once');
  assert.match(mine[0].text, /5 competitors/);
  assert.match(mine[0].text, /back in Ready for you/);
  assert.equal(msgs.at(-1).srv, `fu-${fid}`, 'and kept after the tab saved the chat');
});

test('research on a task: it waits With Flash, then the task is back, with an update in Updates from Flash and in the chat', async () => {
  await store.putTask(bid, { id: 't-auth', kind: 'answer', title: 'Who should be credited on Pillar’s guides?' });
  await store.putChat(bid, 'c-auth', 'Task', [{ from: 'flash', text: 'Who should be credited?', card: { type: 'task', id: 't-auth' } }]);
  const s = (await ready.loadSubject(bid, { task: 't-auth' }))!;
  const { proposal } = await ready.propose(bid, 'c-auth', s, { say: 'Look first', steps: [{ do: 'research', text: 'Who signs competitors’ guides?' }] });
  const fid = (await ready.confirm(bid, proposal.id)).outcome.followups[0].id;
  const task = async () => (await store.listTasks(bid)).find((t: any) => t.id === 't-auth') as any;
  assert.equal((await task()).with_flash, fid);
  assert.deepEqual((await store.state(bid) as any).busy, [fid], 'the dashboard hides a task whose follow-up is busy');

  await work(fid, [UPDATE('Most name a staff writer with a short bio.')]);
  const t = await task();
  assert.equal(t.status, 'open', 'the task is back to answer');
  assert.match(t.flash_note.did, /staff writer/);
  assert.equal((await store.getFollowUp(bid, fid))!.seen, false, 'no approval to carry it, so it shows in Updates from Flash');
  assert.deepEqual((await store.state(bid) as any).busy, []);
  const m = (await chatMsgs('c-auth')).find((x) => x.srv === `fu-${fid}`);
  assert.match(m.text, /staff writer/);
  assert.match(m.text, /task is back/);
});

test('Flash asks something when it reports back: the owner\'s answer in the chat continues the same thread', async () => {
  await store.putTask(bid, { id: 't-q', kind: 'do', title: 'Fix the pricing page' });
  await store.putChat(bid, 'c-q', 'Task', [{ from: 'flash', text: 'Fix it', card: { type: 'task', id: 't-q' } }]);
  let s = (await ready.loadSubject(bid, { task: 't-q' }))!;
  const p1 = (await ready.propose(bid, 'c-q', s, { say: 'Look', steps: [{ do: 'research', text: 'What is wrong with it?' }] })).proposal;
  const f1 = (await ready.confirm(bid, p1.id)).outcome.followups[0].id;
  await work(f1, ['ASK {"q":"Should the free plan be on the page?","recommend":"Yes, first.","choices":["Yes","No"]}', UPDATE('I need one answer first.')]);
  assert.match((await chatMsgs('c-q')).find((x) => x.srv === `fu-${f1}`).text, /One question for you:\*\* Should the free plan/);

  s = (await ready.loadSubject(bid, { task: 't-q' }))!;
  const p2 = (await ready.propose(bid, 'c-q', s, { say: 'Send your answer', steps: [{ do: 'research', text: 'Yes, show the free plan first' }] })).proposal;
  const f2 = (await ready.confirm(bid, p2.id)).outcome.followups[0].id;
  const next = (await store.getFollowUp(bid, f2))!;
  assert.equal(next.parent_id, f1, 'the same thread');
  assert.equal(next.source, 'answer');
});

test('an approval sent back for changes: Flash can keep it as it was, with its reasons, and it comes back to Ready for you', async () => {
  await store.putItem(bid, { id: 'r-t', tool: 'core', kind: 'note', title: 'New title for /pricing', status: 'ready' } as any);
  await store.putChat(bid, 'c-t', 'About', [{ from: 'flash', text: 'Waiting for your OK', item: 'r-t' }]);
  const s = (await ready.loadSubject(bid, { item: 'r-t', items: ['r-t'] }))!;
  const p = (await ready.propose(bid, 'c-t', s, { say: 'Shorter', steps: [{ do: 'change', text: 'make it shorter' }] })).proposal;
  const fid = (await ready.confirm(bid, p.id)).outcome.followups[0].id;
  assert.equal((await store.getItem(bid, 'r-t'))!.status, 'discarded', 'sent back: History says so');
  assert.equal(((await store.getItem(bid, 'r-t')) as any).feedback.kind, 'edit');
  assert.deepEqual((await store.state(bid) as any).busy, [fid]);

  await work(fid, ['KEEP {"why":"Every shorter version dropped the price, which is what people search for."}', UPDATE('Kept it as it was.')]);
  const it: any = await store.getItem(bid, 'r-t');
  assert.equal(it.status, 'ready', 'back for the owner to decide');
  assert.equal(it.feedback, null);
  assert.match(it.flash_note.kept, /dropped the price/);
  assert.equal((await store.getFollowUp(bid, fid))!.seen, true, 'the approval is the report');
  assert.match((await chatMsgs('c-t')).find((x) => x.srv === `fu-${fid}`).text, /still recommend the version you saw/);
});

test('KEEP only puts back approvals the owner sent back for changes, never one they discarded', async () => {
  await store.putItem(bid, { id: 'r-d', tool: 'core', kind: 'note', title: 'A post', status: 'ready' } as any);
  const s = (await ready.loadSubject(bid, { item: 'r-d', items: ['r-d'] }))!;
  const p = (await ready.propose(bid, 'c-d', s, { say: 'Skip', steps: [{ do: 'discard', reason: 'we don’t post on Sundays' }] })).proposal;
  const fid = (await ready.confirm(bid, p.id)).outcome.followups[0].id;
  await work(fid, ['KEEP {"why":"It is a good post."}', UPDATE('Dropped it.')]);
  assert.equal((await store.getItem(bid, 'r-d'))!.status, 'discarded');
});

test('stopped: the approval comes back as it was, without a note', async () => {
  await store.putItem(bid, { id: 'r-s', tool: 'core', kind: 'note', title: 'A note', status: 'ready' } as any);
  const s = (await ready.loadSubject(bid, { item: 'r-s', items: ['r-s'] }))!;
  const p = (await ready.propose(bid, 'c-s', s, { say: 'Look', steps: [{ do: 'research', text: 'Why?' }] })).proposal;
  const fid = (await ready.confirm(bid, p.id)).outcome.followups[0].id;
  assert.deepEqual((await store.state(bid) as any).ready.map((i: any) => i.id), []);
  const f = (await store.getFollowUp(bid, fid))!;
  const { stopRun } = await import('../src/heartbeat.ts');
  await stopRun(f.run_id!, bid); // Stop under With Flash
  const st: any = await store.state(bid);
  assert.deepEqual(st.ready.map((i: any) => i.id), ['r-s']);
  assert.ok(!st.ready[0].flash_note, 'no note: nothing was found');
});

test('a failed follow-up still reports back in the chat, so the owner isn\'t left waiting', async () => {
  await store.putTask(bid, { id: 't-f', kind: 'do', title: 'Check the logo' });
  await store.putChat(bid, 'c-f', 'Task', [{ from: 'flash', text: 'Check it', card: { type: 'task', id: 't-f' } }]);
  const s = (await ready.loadSubject(bid, { task: 't-f' }))!;
  const p = (await ready.propose(bid, 'c-f', s, { say: 'Look', steps: [{ do: 'research', text: 'Is it blurry?' }] })).proposal;
  const fid = (await ready.confirm(bid, p.id)).outcome.followups[0].id;
  await assert.rejects(work(fid, ['NOTE just a note, no update']));
  assert.match((await chatMsgs('c-f')).find((x) => x.srv === `fu-${fid}`).text, /couldn’t finish/);
  assert.equal(((await store.listTasks(bid)).find((t: any) => t.id === 't-f') as any).flash_note.ok, false);
});

test('a message Flash writes into a chat is added once', async () => {
  await store.putChat(bid, 'c-1', 'Chat', [{ from: 'you', text: 'hi' }]);
  assert.equal(await store.appendChatMsg(bid, 'c-1', { srv: 'fu-1', from: 'flash', text: 'back' }), true);
  assert.equal(await store.appendChatMsg(bid, 'c-1', { srv: 'fu-1', from: 'flash', text: 'back' }), false);
  assert.equal((await chatMsgs('c-1')).length, 2);
  // A tab that has it already saves the chat: no copy.
  await store.putChat(bid, 'c-1', 'Chat', [{ from: 'you', text: 'hi' }, { srv: 'fu-1', from: 'flash', text: 'back' }]);
  assert.equal((await chatMsgs('c-1')).length, 2);
});

test('research on an approval that ends in a new version: the old one is retired, so the owner never gets both', async () => {
  const data = await import('../modules/social/lib/data.ts');
  const day = new Date(Date.now() + 3 * 864e5).toLocaleDateString('en-CA');
  const slot = await data.addSlot(bid, { day, at: '19:30', purpose: 'teach', ending: '' });
  await store.putItem(bid, { id: 'p-1', tool: 'social', kind: 'post', title: 'Three ways to plan a roadmap', status: 'ready', slot } as any);
  await data.setSlot(bid, slot, { item_id: 'p-1', state: 'made' });
  await store.putChat(bid, 'c-p', 'About', [{ from: 'flash', text: 'Waiting for your OK', item: 'p-1' }]);
  const s = (await ready.loadSubject(bid, { item: 'p-1', items: ['p-1'] }))!;
  const p = (await ready.propose(bid, 'c-p', s, { say: 'Look', steps: [{ do: 'research', text: 'Is this the best hook for product managers?' }] })).proposal;
  const fid = (await ready.confirm(bid, p.id)).outcome.followups[0].id;
  await work(fid, ['REMAKE {"direction":"Open with the mistake most PMs make"}', UPDATE('I started a new version with a stronger hook.')]);

  const old: any = await store.getItem(bid, 'p-1');
  assert.equal(old.status, 'discarded', 'the old version doesn’t come back next to the new one');
  assert.equal(old.feedback.kind, 'edit', 'History: sent back to Flash for a new version');
  assert.equal((await data.getSlot(bid, slot))!.item_id, 'p-1', 'the day stays with the post until the new version takes it');
  const [q] = await db.q(`SELECT count(*)::int AS n FROM runs WHERE business_id = $1 AND tool = 'social' AND step = 'write_post' AND status = 'queued'`, [bid]);
  assert.equal(q.n, 1, 'the new version is being made');
  assert.equal((await store.getFollowUp(bid, fid))!.seen, true, 'the new version is the report');
  assert.deepEqual((await store.state(bid) as any).ready.map((i: any) => i.id), []);
  assert.match((await chatMsgs('c-p')).find((x) => x.srv === `fu-${fid}`).text, /new version comes back/);
});

test('a task Flash closed while working on it isn\'t said to be back', async () => {
  await store.putTask(bid, { id: 't-c', kind: 'do', title: 'Check the logo' });
  await store.putChat(bid, 'c-c', 'Task', [{ from: 'flash', text: 'Check it', card: { type: 'task', id: 't-c' } }]);
  const s = (await ready.loadSubject(bid, { task: 't-c' }))!;
  const p = (await ready.propose(bid, 'c-c', s, { say: 'Look', steps: [{ do: 'research', text: 'Is it blurry?' }] })).proposal;
  const fid = (await ready.confirm(bid, p.id)).outcome.followups[0].id;
  await store.setTask(bid, 't-c', 'done', 'Sorted');
  await work(fid, [UPDATE('It was fine, so I closed the task.')]);
  assert.doesNotMatch((await chatMsgs('c-c')).find((x) => x.srv === `fu-${fid}`).text, /task is back/);
});
