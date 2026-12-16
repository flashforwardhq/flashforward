// Connecting Keyword Planner (SEO 1.18.2): the owner's choice of Google Ads account is followed, never asked again in a
// loop. A pretend agent answers each look; no database, no Chrome. Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectPlanner, customerIdOf, lookPrompt, ownerChoice, readReport, type Look } from '../modules/seo/lib/planner-account.ts';
import { PLANNER_URL, type Chosen, type PlannerAccount } from '../modules/seo/lib/planner.ts';

const signal = new AbortController().signal;
const at = (ocid: string) => `${PLANNER_URL}?ocid=${ocid}`;
const ACME = { id: '123-456-7890', name: 'Acme', manager: false };
const OTHER = { id: '111-222-3333', name: 'Other', manager: false };
const ready = (name: string, ocid: string, customerId = '') => ({ status: 'ready', page: '', tab: '7', url: at(ocid), name, customerId, choices: [] as any[] });
const list = (...choices: any[]) => ({ status: 'choose_account', page: 'Select a Google Ads account', tab: '7', url: '', name: '', customerId: '', choices });
const offered: PlannerAccount = { name: 'Acme', ocid: '99', url: at('99') };

async function run(answers: unknown[], o: { chosen?: Chosen; saved?: PlannerAccount; choices?: any[] } = {}) {
  const looks: Look[] = [];
  const state = await connectPlanner({ business: 'Flashforward Site', signal, ...o,
    look: async (x) => { looks.push(x); assert.ok(looks.length <= answers.length, 'no more looks than expected'); const a = answers[looks.length - 1]; return typeof a === 'string' ? a : JSON.stringify(a); } });
  assert.equal(looks.length, answers.length);
  return { state, looks };
}

test('first time: an account that isn’t named like the business is asked about, once', async () => {
  const { state } = await run([list(ACME)]);
  assert.equal(state.phase, 'choose_account');
  assert.deepEqual(state.choices, [ACME]);
});

test('“Use Acme · 123-456-7890” connects at once, also when the customer ID isn’t reported', async () => {
  const chosen = ownerChoice({ previous: { ok: false, at: '', choices: [ACME] }, choose: ACME.id });
  const { state, looks } = await run([ready('Acme', '99')], { chosen, choices: [ACME] });
  assert.equal(state.ok, true);
  assert.equal(state.account?.customerId, ACME.id);
  assert.deepEqual(looks[0].pick, { id: ACME.id, name: 'Acme' });
});

test('the bug: confirmed, then Google shows its list: Acme is picked from it, not asked again', async () => {
  const chosen = ownerChoice({ previous: { ok: false, at: '', phase: 'confirm_account', offered }, choose: 'current' });
  const { state, looks } = await run([list(ACME, OTHER), ready('Acme', '99', '1234567890')], { chosen });
  assert.equal(looks[0].url, at('99'), 'the confirmed account’s own address first');
  assert.equal(looks[1].pick?.id, ACME.id);
  assert.equal(state.ok, true);
});

test('Google keeps showing its list: said as it is, and the choice is kept for Try again', async () => {
  const { state } = await run([list(ACME), list(ACME)], { chosen: offered });
  assert.match(state.note, /kept showing its account list instead of opening Acme/);
  assert.deepEqual(ownerChoice({ previous: { ...state, at: '', chosen: offered } }), offered);
});

test('the chosen account isn’t in this Google account’s list', async () => {
  const { state } = await run([list(OTHER)], { chosen: { name: 'Acme', customerId: ACME.id } });
  assert.match(state.note, /Acme isn’t in the list/);
});

test('choosing another account never connects the remembered one', async () => {
  const { state } = await run([ready('Acme', '99'), ready('Acme', '99')], { saved: { ...offered, customerId: ACME.id }, chosen: { name: 'Other', customerId: OTHER.id } });
  assert.equal(state.ok, false);
  assert.equal(state.phase, 'confirm_account');
  assert.match(state.note, /opened for Acme, not Other/);
});

test('two accounts with the same name: the name alone never decides', async () => {
  const twins = [ACME, { ...ACME, id: '222-222-2222' }];
  const chosen = { name: 'Acme', customerId: ACME.id };
  assert.equal((await run([ready('Acme', '99'), ready('Acme', '99')], { chosen, choices: twins })).state.phase, 'confirm_account');
  assert.equal((await run([ready('Acme', '99', ACME.id)], { chosen, choices: twins })).state.ok, true);
});

test('an answer that can’t be read gets one more look, then says so', async () => {
  assert.equal((await run(['Sorry, I could not', ready('Acme', '99')], { chosen: offered })).state.ok, true);
  await assert.rejects(run(['', { ...ready('Acme', '99'), url: 'https://ads.google.com/aw/keywordplanner/home' }], { chosen: offered }), /couldn’t tell what the page showed/);
});

test('signed out, and no Ads account, are reported without another look', async () => {
  assert.equal((await run([{ ...list(), status: 'signed_out' }], { chosen: offered })).state.phase, 'signed_out');
  assert.equal((await run([{ ...list(), status: 'needs_browser', page: 'Welcome to Google Ads' }])).state.phase, 'no_ads_account');
});

test('a pasted link connects its own account; one without an account says what to copy', async () => {
  assert.equal((await run([ready('Acme', '99')], { chosen: ownerChoice({ url: at('99') }) })).state.ok, true);
  assert.throws(() => ownerChoice({ url: PLANNER_URL }), /ocid=/);
});

test('the report: IDs in any form, names without the ID, other sites refused', () => {
  for (const id of ['1234567890', '123 456 7890', 'Acme 123-456-7890']) assert.equal(customerIdOf(id), ACME.id);
  assert.equal(customerIdOf('11234567890'), undefined);
  const r = readReport({ ...ready('Acme 123-456-7890', '99'), choices: [{ id: '1234567890', name: 'Acme', manager: false }] });
  assert.deepEqual([r?.account?.name, r?.account?.customerId, r?.choices[0].id], ['Acme', ACME.id, ACME.id]);
  assert.equal(readReport({ ...ready('Acme', '99'), url: 'https://evil.example/aw/keywordplanner/home?ocid=99' }), undefined);
});

test('the agent is told the exact address and row', () => {
  const p = lookPrompt({ url: at('99'), pick: { id: ACME.id, name: 'Acme' } }, '');
  assert.ok(p.includes(at('99')) && p.includes('has the customer ID 123-456-7890'));
});
