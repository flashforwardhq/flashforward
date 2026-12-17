// Who signs the pages is asked once for the whole site (SEO 1.22.0), and an install from before it needs nothing done.
import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startDb, stopDb, reset, addBusiness } from './helpers.ts';

let S: typeof import('../modules/seo/lib/store.ts');
let work: typeof import('../modules/seo/lib/work.ts');
let by: typeof import('../modules/seo/lib/byline.ts');
let trust: typeof import('../modules/seo/lib/trust.ts');
let mod: typeof import('../modules/seo/module.ts');
let store: typeof import('../src/store.ts');
let q: typeof import('../src/db.ts').q;
let bid = 0;
before(async () => {
  q = (await startDb()).db.q;
  S = await import('../modules/seo/lib/store.ts');
  work = await import('../modules/seo/lib/work.ts');
  by = await import('../modules/seo/lib/byline.ts');
  trust = await import('../modules/seo/lib/trust.ts');
  mod = await import('../modules/seo/module.ts');
  store = await import('../src/store.ts');
});
after(stopDb);
beforeEach(async () => { await reset(); bid = await addBusiness('Acme'); });

const Q = ['Who should the new “Claude Code for marketing” guide be signed by: Ana, the Acme team, or no one?',
  'Who should sign this comparison page: you by name, the company, or no one?',
  'Whose name should the "Made by" line on your free tool pages show?',
  'Who should this comparison page say wrote it?'];
const task = async (title: string) => Number((await q(`INSERT INTO seo_tasks (business_id, title, run_at) VALUES ($1, $2, now() - interval '1 hour') RETURNING id`, [bid, title]))[0].id);
/** A question the way 1.21.0 left it: on the task, with its own card, no mark. */
async function oldCard(question: string, answer?: string, at = '2026-12-17T06:00:00Z') {
  const id = await task(question.slice(0, 30));
  await S.patchTask(bid, id, { status: answer ? 'todo' : 'you', ask: { q: question, section: 'voice', ...(answer && { answer, at }) } });
  await store.putTask(bid, { id: `t-seo-ask-${bid}-${id}`, kind: 'answer', title: question, flow: 'seo_ask', tool: 'seo', seoTask: id });
  if (answer) await store.setTask(bid, `t-seo-ask-${bid}-${id}`, 'done', `Answered: ${answer}`);
  return id;
}
const cards = async () => ((await store.listTasks(bid)) as any[]).filter((t) => t.status !== 'done' && ['seo_ask', 'seo_trust'].includes(t.flow));
/** Work a task with a stand-in agent that writes these lines; returns the prompt it was given. */
async function run(id: number, ...lines: string[]) {
  let prompt = '';
  await S.patchSite(bid, { source: 'folder', folder: process.cwd(), url: 'https://example.test' });
  await work.runTask({ business: bid, input: { task: id }, progress() {}, signal: new AbortController().signal,
    think: async (o: any) => { prompt = o.prompt; for (const l of lines) o.onEvent({ t: 'text', text: `${l}\n` }); return { ok: true }; } } as any);
  return prompt;
}
const ASK = 'ASK {"q":"Who signs it?","key":"byline","recommend":"Ana","choices":["Ana"]}';

test('only a question about who signs pages counts as one', () => {
  for (const x of Q) assert.ok(by.isBylineAsk({ q: x }), x);
  for (const x of ['Who buys your product most?', 'Who should sign off changes to your pages?', 'Who wrote the reviews on your Social page?', 'Whose reviews should this page show?',
    'Should this page mention your price?', 'Which tools should this comparison page include?', 'Who should sign up for the free tools?', 'What name should the new page use for the product?'])
    assert.ok(!by.isBylineAsk({ q: x }), x);
  assert.ok(by.isBylineAsk({ q: 'Qui signe ?', key: 'byline' }));
});

test('what an answer means: a person, the company or no byline', async () => {
  const is = async (a: string) => trust.bylineKind(bid, a);
  for (const a of ['Ana, linked to the About page', 'Ana, Founder, Acme', 'Ana, founder, the Acme team', 'A real person (name, role, photo)', 'Ana, by name', 'Ana, but don’t add a photo']) assert.equal(await is(a), 'person', a);
  for (const a of ['The company, linked to the About page', 'The Acme team, linked to the About page', 'Acme, linked to the About page']) assert.equal(await is(a), 'company', a);
  for (const a of ['No bylines', 'No name on it', 'No name, just the updated date', 'Don’t sign them']) assert.equal(await is(a), 'none', a);
});

test('updating: an answer from before is used for the site, and its other open cards close', async () => {
  await oldCard(Q[0], 'Every guide should be signed by Ana, Founder, Acme.', '2026-12-17T06:46:31Z');
  await oldCard(Q[1], 'Ana, by name', '2026-12-17T06:46:43Z');
  const a = await oldCard(Q[2]), b = await oldCard(Q[3]);
  const other = await oldCard('How many people use Acme today?');
  assert.equal(await by.settleByline(bid), 2);
  assert.equal(await trust.bylineAnswer(bid), 'Every guide should be signed by Ana, Founder, Acme.', 'the fullest wording');
  for (const id of [a, b]) { const t = await S.getTask(bid, id); assert.equal(t.status, 'todo'); assert.match(t.ask.answer, /Ana, Founder/); }
  assert.deepEqual((await cards()).map((t) => Number(t.seoTask)), [other], 'another question stays open');
  assert.equal((await S.getTask(bid, other)).status, 'you');
  assert.equal(await by.settleByline(bid), 0, 'again: nothing to do');
  assert.equal((await S.history(bid)).filter((e: any) => e.kind === 'answer').length, 2, 'only what the owner typed');
});

test('updating: the same person with two titles: "every page" wins, else the latest title', async () => {
  await oldCard(Q[0], 'Sign all with Ana, Founder', '2026-12-17T06:00:00Z');
  await oldCard(Q[2], 'Ana, product lead at Acme, the marketing app', '2026-12-17T07:00:00Z');
  await by.settleByline(bid);
  // "Sign all with Ana" and "Ana" are the same person; the rule for all pages is the one kept.
  assert.equal(await trust.bylineAnswer(bid), 'Sign all with Ana, Founder');
  await reset(); bid = await addBusiness('Acme');
  await oldCard(Q[0], 'Ana, product lead at Acme, the app', '2026-12-17T06:00:00Z');
  await oldCard(Q[2], 'Ana, Founder', '2026-12-17T07:00:00Z');
  await oldCard(Q[3], 'Ana, by name', '2026-12-17T08:00:00Z');
  await by.settleByline(bid);
  assert.equal(await trust.bylineAnswer(bid), 'Ana, Founder');
});

test('updating: nothing is guessed from answers that disagree, say no name, or were about one page', async () => {
  for (const set of [['Ana, Founder', 'Ben, Editor'], ['Ana, Founder', 'The company'], ['No name on it'], ['Ana, only this page'], ['Yes.']]) {
    await reset(); bid = await addBusiness('Acme');
    for (const a of set) await oldCard(Q[1], a);
    const open = await oldCard(Q[3]);
    await by.settleByline(bid);
    assert.equal(await trust.bylineAnswer(bid), '', set.join(' / '));
    assert.equal((await cards()).length, 1, 'its open card is left as it was');
    assert.equal((await S.getTask(bid, open)).status, 'you');
  }
});

test('updating: a business that never had the question gets no new card, and another business keeps its own answer', async () => {
  assert.equal(await by.settleByline(bid), 0);
  assert.equal((await cards()).length, 0);
  await oldCard(Q[1], 'Ana, Founder');
  await by.settleByline(bid);
  const two = await addBusiness('Other');
  await by.settleByline(two);
  assert.equal(await trust.bylineAnswer(two), '');
});

test('updating: an answer already in Setup stays', async () => {
  await trust.askTrust(bid, { key: 'byline' });
  await trust.answerTrust(bid, 'byline', 'The company, linked to the About page');
  await oldCard(Q[1], 'Ana, Founder');
  await by.settleByline(bid);
  assert.match(await trust.bylineAnswer(bid), /^The company/);
});

test('asked once: the tasks wait on one card, and the answer starts them all', async () => {
  const a = await task('Guide A'), b = await task('Guide B');
  assert.match(await run(a, ASK), /not decided yet/);
  await run(b, ASK);
  const open = await cards();
  assert.equal(open.length, 1);
  assert.equal(open[0].flow, 'seo_trust');
  await mod.seo.routes!.answerTrust(bid, { key: 'byline', answer: 'Ana, Founder, Acme' });
  for (const id of [a, b]) assert.equal((await S.getTask(bid, id)).status, 'todo');
  const c = await task('Guide C');
  assert.match(await run(c), /Bylines: decided by the owner, in their words: “Ana, Founder, Acme”/);
});

test('answering an old card after updating signs the whole site', async () => {
  const a = await oldCard(Q[1]), b = await oldCard(Q[3]);
  const r: any = await mod.seoReady.seo_ask.save!(bid, { seoTask: a, title: Q[1] }, 'Ana, Founder, Acme');
  assert.match(r.text, /won’t ask again.*1 other task asked the same/);
  assert.equal((await S.getTask(bid, b)).status, 'todo');
  assert.equal(await trust.bylineAnswer(bid), 'Ana, Founder, Acme');
});

test('"only this page" answers that task alone', async () => {
  const a = await oldCard(Q[1]), b = await oldCard(Q[3]);
  await mod.seoReady.seo_ask.save!(bid, { seoTask: a, title: Q[1] }, 'Ben, Editor, only this page');
  assert.equal((await S.getTask(bid, a)).status, 'todo');
  assert.equal((await S.getTask(bid, b)).status, 'you');
  assert.equal(await trust.bylineAnswer(bid), '');
});

test('the question discarded: its tasks carry on unsigned and it isn’t asked again', async () => {
  const a = await task('Guide A');
  await run(a, ASK);
  await store.discardTask(bid, (await cards())[0].id, 'not now');
  await by.settleByline(bid);
  assert.equal((await S.getTask(bid, a)).status, 'todo');
  assert.match(await run(a), /set it aside: do the task with no byline/);
  const b = await task('Guide B');
  await run(b, ASK);
  assert.equal((await cards()).length, 0);
  assert.equal((await S.getTask(bid, b)).status, 'todo');
});
