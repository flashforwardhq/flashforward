// Ready for you, Phase 4 (app 1.7.0): the remaining task chats follow the same method as the rest (Flash proposes, the
// owner says yes, "it's done" is checked), and a follow-up does only what the owner said yes to: anything more is offered
// first. Checked on a throwaway database (never data/postgres). The loop isn't started; follow-ups run here by hand with
// a stand-in for the agent, so no agent is called.
// Run: npm test
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startDb, stopDb, reset, addBusiness } from './helpers.ts';
import { allowedSteps, cleanStep, stepLabel } from '../frontend/lib/ready-kinds.ts';

let store: typeof import('../src/store.ts');
let ready: typeof import('../src/ready.ts');
let followup: typeof import('../src/followup.ts');
let db: typeof import('../src/db.ts');
let bid = 0;
let flows: Record<string, any> = {};

before(async () => {
  // The SEO pages close a menu on a click anywhere (a listener on document, at load): a stand-in document lets them load.
  (globalThis as any).document ??= { addEventListener() {} };
  flows = { ...(await import('../modules/seo/page-backlinks.ts')).backlinkFlows, ...(await import('../modules/seo/page-tasks.ts')).taskFlows };
  await startDb();
  store = await import('../src/store.ts');
  ready = await import('../src/ready.ts');
  followup = await import('../src/followup.ts');
  db = await import('../src/db.ts');
});
after(stopDb);
beforeEach(async () => { await reset(); bid = await addBusiness('Pillar'); });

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
const facts = async () => (await db.q(`SELECT text FROM facts WHERE business_id = $1`, [bid])).map((r: any) => r.text as string);
const task = async (id: string) => (await store.listTasks(bid)).find((t: any) => t.id === id) as any;
const UPDATE = `UPDATE {"short":"Looked into it","asked":"x","checked":"I read their pricing page.","did":"I'd like to save what you told me."}`;

/** A research follow-up from a chat on an approval, ended with Flash's lines. */
async function researched(lines: string[]) {
  await store.putItem(bid, { id: 'r-price', tool: 'core', kind: 'note', title: 'New title for /pricing', status: 'ready' } as any);
  await store.putChat(bid, 'c-price', 'About: pricing', [{ from: 'flash', text: 'Waiting for your OK', item: 'r-price' }]);
  const s = (await ready.loadSubject(bid, { item: 'r-price', items: ['r-price'] }))!;
  const { proposal } = await ready.propose(bid, 'c-price', s, { say: 'Look into it', steps: [{ do: 'research', text: 'Do we ship abroad?' }] });
  const { outcome } = await ready.confirm(bid, proposal.id);
  const fid = outcome.followups[0].id;
  await work(fid, lines);
  return fid;
}

test('a follow-up only offers what the owner didn’t say yes to: a fact waits for their yes in the chat, then saves once', async () => {
  const fid = await researched(['TASK {"title":"Check shipping"}', 'FACT {"section":"sell","text":"We don’t ship abroad","say":"Save that you don’t ship abroad"}', UPDATE]);
  assert.deepEqual(await facts(), [], 'nothing saved before the owner says yes');
  const f = (await store.getFollowUp(bid, fid))!;
  assert.equal(f.result.offer.state, 'open');
  assert.equal(f.seen, false, 'the update waits in Updates from Flash until they answer');
  const msgs = await chatMsgs('c-price');
  const card = msgs.find((m) => m.srv === `fu-offer-${fid}`)?.card;
  assert.equal(card?.type, 'proposal');
  assert.match(stepLabel(card.steps[0]), /Save in Your business: “We don’t ship abroad”/);

  const { outcome } = await ready.confirm(bid, card.id);
  assert.match(outcome.text, /Saved in Your business/);
  assert.deepEqual(await facts(), ['We don’t ship abroad']);
  // A second yes (the update in Ready for you, or a double click) never saves it twice.
  await followup.applyOffer(bid, fid);
  await ready.confirm(bid, card.id);
  assert.deepEqual(await facts(), ['We don’t ship abroad']);
  // Undo still puts back what it did after the yes.
  await followup.undoFollowUp(bid, fid);
  assert.deepEqual(await facts(), []);
});

test('no to the offer: nothing changes, the chat’s card is settled, and it can’t run after', async () => {
  const fid = await researched(['RULE {"text":"Never use emojis"}', UPDATE]);
  await followup.declineOffer(bid, fid);
  assert.deepEqual(await facts(), []);
  assert.equal((await store.getFollowUp(bid, fid))!.result.offer.state, 'declined');
  const card = (await chatMsgs('c-price')).find((m) => m.srv === `fu-offer-${fid}`)?.card;
  assert.equal(card.state, 'declined', 'the card in the chat follows the answer given on the update');
  await assert.rejects(followup.applyOffer(bid, fid), /said no/);
  await assert.rejects(ready.confirm(bid, card.id), /said no/);
});

test('a new draft still happens at once; skipping a day or dropping an idea is only offered (Social posts)', async () => {
  const fid = await store.addFollowUp(bid, { tool: 'social', source: 'edit', comment: 'Make it warmer, and skip Tuesday', items: [], context: {}, title: 'x' });
  await db.q(`INSERT INTO runs (business_id, tool, step, status, why, input) VALUES ($1, 'core', 'follow_up', 'running', 'x', $2)`, [bid, JSON.stringify({ id: fid })]);
  const [{ id: run }] = await db.q(`SELECT id FROM runs WHERE business_id = $1 ORDER BY id DESC LIMIT 1`, [bid]);
  await store.patchFollowUp(bid, fid, { run_id: Number(run) });
  await work(fid, ['REMAKE {"direction":"warmer","style":"x"}', 'SKIP_DAY {"why":"closed on Tuesday","say":"No post on Tuesday"}', 'DROP_IDEA {"why":"old"}', UPDATE]);
  const r = (await store.getFollowUp(bid, fid))!.result;
  assert.deepEqual(r.offer.actions.map((a: any) => a.k), ['SKIP_DAY', 'DROP_IDEA']);
  assert.equal(r.offer.actions[0].text, 'No post on Tuesday', 'Flash’s own words for it');
  assert.match(r.offer.actions[1].text, /^Drop idea: old/, 'or plain words from the action');
});

test('Find your competitors: names typed in the chat are added on yes (the task stays open), "done" keeps the list', async () => {
  await store.putTask(bid, { id: 't-riv', kind: 'decide', title: 'Find your competitors', flow: 'competitors', due: null } as any);
  await store.addCompetitor(bid, { name: 'Found Co', site: 'found.example' }, 'found');
  const s = (await ready.loadSubject(bid, { task: 't-riv' }))!;
  assert.deepEqual(ready.allowedFor(s), ['save', 'done', 'research', 'later', 'discard']);
  let p = (await ready.propose(bid, 'c-riv', s, { say: 'Add them', steps: [{ do: 'save', answer: 'acme.example, @rivalbrand, Beta Corp' }] })).proposal;
  assert.match(stepLabel(p.steps[0]), /^Add to your competitors: “acme\.example/, 'the card says what a save does here');
  let o = (await ready.confirm(bid, p.id)).outcome;
  assert.equal(o.closed, false);
  assert.match(o.receipts[0], /Competitors · added Acme, rivalbrand, Beta Corp/);
  assert.notEqual((await task('t-riv')).status, 'done');
  p = (await ready.propose(bid, 'c-riv', (await ready.loadSubject(bid, { task: 't-riv' }))!, { say: 'Keep the list', steps: [{ do: 'done' }] })).proposal;
  o = (await ready.confirm(bid, p.id)).outcome;
  assert.equal(o.closed, true);
  assert.match(o.text, /4 competitors/);
  assert.equal((await store.listCompetitors(bid)).find((r) => r.name === 'Found Co')?.status, 'kept');
});

test('Connect: "it’s done" checks it’s really connected; a needed one can’t be closed or discarded by hand', async () => {
  await store.putTask(bid, { id: 't-conn', kind: 'do', title: 'Connect Gemini', flow: 'connect', conns: ['gemini'], optional: false, due: null } as any);
  const s = (await ready.loadSubject(bid, { task: 't-conn' }))!;
  assert.deepEqual(ready.allowedFor(s), ['check', 'research', 'later']);
  let r = await ready.checkTask(bid, await task('t-conn'));
  assert.equal(r.closed, false);
  assert.match(r.text, /isn’t connected yet[\s\S]*FlashForward needs this/);
  await db.q(`INSERT INTO connectors (business_id, id, status, account) VALUES ($1, 'gemini', 'on', 'me@example.com')`, [bid]);
  r = await ready.checkTask(bid, await task('t-conn'));
  assert.equal(r.closed, true);
  assert.equal((await task('t-conn')).status, 'done');
});

test('backlink tasks: a detail is saved on yes and the task stays open for the next; discarding skips the directory', async () => {
  await db.q(`INSERT INTO seo_backlinks (business_id, directory_id, name, domain, url, status, fillable) VALUES ($1, 'dir1', 'Dir One', 'dirone.example', 'https://dirone.example', 'needs_info', $2)`,
    [bid, JSON.stringify({ missing: [{ label: 'Phone', kind: 'text' }, { label: 'Founded', kind: 'text' }] })]);
  await store.putTask(bid, { id: 't-info', kind: 'answer', title: 'Dir One asks for 2 details', flow: 'seo_backlink_info', tool: 'seo', directoryId: 'dir1', directoryName: 'Dir One', due: null } as any);
  let p = (await ready.propose(bid, 'c-info', (await ready.loadSubject(bid, { task: 't-info' }))!, { say: 'Save it', steps: [{ do: 'save', answer: '+91 98765 43210' }] })).proposal;
  let o = (await ready.confirm(bid, p.id)).outcome;
  assert.equal(o.closed, false);
  assert.match(o.text, /Next: \*\*Founded\*\*/);
  p = (await ready.propose(bid, 'c-info', (await ready.loadSubject(bid, { task: 't-info' }))!, { say: 'Save it', steps: [{ do: 'save', answer: '2019' }] })).proposal;
  o = (await ready.confirm(bid, p.id)).outcome;
  assert.equal(o.closed, true);
  assert.equal((await db.q(`SELECT status FROM seo_backlinks WHERE business_id = $1 AND directory_id = 'dir1'`, [bid]))[0].status, 'queued');

  await db.q(`INSERT INTO seo_backlinks (business_id, directory_id, name, domain, url, status) VALUES ($1, 'dir2', 'Dir Two', 'dirtwo.example', 'https://dirtwo.example', 'needs_approval')`, [bid]);
  await store.putTask(bid, { id: 't-choice', kind: 'decide', title: 'Dir Two: free queue or paid fast-track?', flow: 'seo_backlink_choice', tool: 'seo', directoryId: 'dir2', due: null } as any);
  p = (await ready.propose(bid, 'c-choice', (await ready.loadSubject(bid, { task: 't-choice' }))!, { say: 'Discard it', steps: [{ do: 'discard', reason: 'not for us' }] })).proposal;
  await ready.confirm(bid, p.id);
  assert.equal((await db.q(`SELECT status FROM seo_backlinks WHERE business_id = $1 AND directory_id = 'dir2'`, [bid]))[0].status, 'skipped');
});

test('typed words never act by themselves in a module’s task chat: only its buttons do, and the rest goes to Flash', () => {
  const calls: string[] = [];
  const h: any = new Proxy({}, { get: (_t, k) => (...a: any[]) => { calls.push(String(k)); return k === 'call' ? Promise.resolve({}) : undefined; } });
  const c: any = { S: {}, data: {}, h };
  const typed = ['is the free one any good?', 'done', 'skip it?', 'badge is live now', 'try again with my other email', 'I fixed it', 'paid', '+91 98765 43210'];
  for (const [name, flow] of Object.entries(flows)) {
    if (!flow.say) continue;
    for (const text of typed) {
      calls.length = 0;
      const t = { id: 't', flow: name, status: 'open', chat: 'c', directoryId: 'd', missing: [{ label: 'Phone' }], item: 'i' };
      const handled = flow.say(t, text, c);
      // A Game plan task proposes (a proposal waits for a yes); nothing else may act on typed words.
      const acted = calls.filter((k) => ['call', 'check', 'finish'].includes(k));
      assert.deepEqual(acted, [], `${name} acted on “${text}”: ${acted.join(', ')}`);
      if (handled) assert.ok(calls.every((k) => ['propose', 'tell', 'render'].includes(k)), `${name} handled “${text}” with ${calls.join(', ')}`);
    }
  }
});

test('steps: a check can carry what to do differently; a do-task with a save takes it', () => {
  assert.deepEqual(cleanStep({ do: 'check', note: 'use my other email' }), { do: 'check', note: 'use my other email' });
  assert.deepEqual(cleanStep({ do: 'check' }), { do: 'check' });
  assert.match(stepLabel({ do: 'check', note: 'use my other email' }), /Try it again with what you said \(“use my other email”\)/);
  assert.deepEqual(allowedSteps({ kind: 'task', task: { kind: 'do', flow: 'x' } }, { save: true, check: true }), ['save', 'check', 'research', 'later', 'discard']);
});
