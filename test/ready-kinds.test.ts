// Ready for you, for every module (app 1.4.0): what each item asks of the owner, what Flash may propose about it,
// reading Flash's PROPOSE line, and the owner's typed yes / no. Plain code, no database. Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allowedSteps, askOf, checkSteps, cleanStep, discardable, droppedNote, openProposalOf, stepLabel, takeProposal, yesNo, type Subject } from '../frontend/lib/ready-kinds.ts';

const task = (t: any): Subject => ({ kind: 'task', task: t });
const item: Subject = { kind: 'item', item: { id: 'r-1', tool: 'seo', kind: 'fix', title: 'Fix the title' }, ids: ['r-1'] };
const today = new Date('2026-12-09T12:00:00');

test('each kind of item asks the owner for something different', () => {
  assert.equal(askOf(task({ kind: 'answer', flow: 'seo_trust' })), 'tell');
  assert.equal(askOf(task({ kind: 'do', flow: 'seo_task' })), 'do');
  assert.equal(askOf(task({ kind: 'fix', flow: 'seo_publish' })), 'do');
  assert.equal(askOf(task({ kind: 'decide', flow: 'seo_backlink_choice' })), 'ok');
  assert.equal(askOf(item), 'ok');
});

test('what Flash may propose depends on the item: a question is saved, never changed', () => {
  // The bug of 9 Dec: a question task's "Save" went to "Ask for changes". A question has nothing to change.
  assert.deepEqual(allowedSteps(task({ kind: 'answer', flow: 'seo_trust' }), { save: true }), ['save', 'research', 'later', 'discard']);
  assert.deepEqual(allowedSteps(task({ kind: 'answer', flow: 'seo_backlink_info' }), {}), ['research', 'later', 'discard'], 'no save without a module hook');
  assert.deepEqual(allowedSteps(task({ kind: 'do', flow: 'seo_task' }), { done: true }), ['done', 'research', 'later', 'discard']);
  assert.deepEqual(allowedSteps(task({ kind: 'fix', flow: 'seo_unblock' }), {}), ['research', 'later', 'discard']);
  assert.deepEqual(allowedSteps(item), ['approve', 'change', 'research', 'later', 'discard']);
  for (const kinds of [allowedSteps(task({ kind: 'answer' }), { save: true }), allowedSteps(task({ kind: 'do' }), { done: true })]) {
    assert.ok(!kinds.includes('change') && !kinds.includes('approve'));
  }
});

test('essentials can only be moved later, never discarded', () => {
  assert.equal(discardable(task({ kind: 'do', flow: 'profile' })), false);
  assert.equal(discardable(task({ kind: 'do', flow: 'connect', optional: false })), false);
  assert.equal(discardable(task({ kind: 'do', flow: 'connect', optional: true })), true);
  assert.equal(discardable(task({ kind: 'do', essential: true })), false);
  assert.equal(discardable(task({ kind: 'answer', flow: 'seo_trust' })), true);
  assert.equal(discardable(item), true);
  const prof = allowedSteps(task({ kind: 'do', flow: 'profile' }), {});
  assert.ok(prof.includes('later') && !prof.includes('discard'));
});

test('Flash\'s PROPOSE line becomes a proposal and never shows as text', () => {
  const r = takeProposal('Got it, Rajat as the author.\nPROPOSE {"say":"Save Rajat Gupta, Product Manager, as the author","steps":[{"do":"save","answer":"Rajat Gupta, Product Manager"}]}', today);
  assert.equal(r.text, 'Got it, Rajat as the author.');
  assert.deepEqual(r.proposal, { say: 'Save Rajat Gupta, Product Manager, as the author', steps: [{ do: 'save', answer: 'Rajat Gupta, Product Manager' }] });
  // Several steps in one message, in order.
  const two = takeProposal('PROPOSE {"say":"x","steps":[{"do":"save","answer":"A"},{"do":"research","text":"Should the CEO sign too?"}]}', today);
  assert.deepEqual(two.proposal!.steps.map((s) => s.do), ['save', 'research']);
});

test('a PROPOSE line that doesn\'t read is no proposal, and older ANSWER / DO lines are taken out', () => {
  assert.equal(takeProposal('Hi\nPROPOSE {not json}', today).proposal, null);
  assert.equal(takeProposal('Hi\nPROPOSE {"say":"x","steps":[{"do":"fly"}]}', today).proposal, null);
  assert.equal(takeProposal('Hi\nPROPOSE {"say":"x","steps":[{"do":"save","answer":"  "}]}', today).proposal, null);
  assert.equal(takeProposal('Hello there', today).proposal, null);
  assert.equal(takeProposal('Fine.\nANSWER: Rajat\nDO: CHANGE make it shorter', today).text, 'Fine.');
});

test('a day to come back must be after today and within a year', () => {
  assert.deepEqual(cleanStep({ do: 'later', day: '2026-12-16' }, today), { do: 'later', day: '2026-12-16' });
  assert.equal(cleanStep({ do: 'later', day: '2026-12-09' }, today), null, 'today is not later');
  assert.equal(cleanStep({ do: 'later', day: '2026-12-01' }, today), null);
  assert.equal(cleanStep({ do: 'later', day: '2028-01-01' }, today), null);
  assert.equal(cleanStep({ do: 'later', day: 'next week' }, today), null);
  assert.deepEqual(cleanStep({ do: 'discard', reason: '  we don\'t write guides ' }, today), { do: 'discard', reason: 'we don\'t write guides' });
});

test('steps the item doesn\'t allow are dropped, and Flash says why', () => {
  const q = task({ kind: 'answer', flow: 'seo_trust' });
  const c = checkSteps([{ do: 'change', text: 'shorter' }], allowedSteps(q, { save: true }));
  assert.deepEqual(c.ok, []);
  assert.match(droppedNote(c.dropped, q), /question for you/);
  const prof = task({ kind: 'do', flow: 'profile' });
  const d = checkSteps([{ do: 'discard', reason: '' }], allowedSteps(prof, {}));
  assert.deepEqual(d.ok, []);
  assert.match(droppedNote(d.dropped, prof), /can.t be discarded/);
  // Finishing it and moving it later at once makes no sense: the later goes.
  const both = checkSteps([{ do: 'save', answer: 'A' }, { do: 'later', day: '2026-12-16' }], allowedSteps(q, { save: true }));
  assert.deepEqual(both.ok.map((s) => s.do), ['save']);
});

test('a plain yes or no answers the proposal; "yes, but…" goes to Flash', () => {
  for (const y of ['yes', 'Yes!', 'ok', 'Okay.', 'sure', 'go ahead', 'Save it', 'looks good', 'haan', 'theek hai', '👍', 'yes please']) assert.equal(yesNo(y), 'yes', y);
  for (const n of ['no', 'Nope', 'cancel', 'nahi', "don't"]) assert.equal(yesNo(n), 'no', n);
  for (const x of ['yes, but make it Senior PM', 'no, Senior Product Manager', 'why?', 'Rajat Gupta', 'ok what about the CEO', 'not now']) assert.equal(yesNo(x), null, x);
});

test('a typed yes answers only the open proposal that is Flash\'s latest message', () => {
  const card = (state = 'open') => ({ type: 'proposal', id: 7, state, steps: [{ do: 'save', answer: 'A' }] });
  assert.equal(openProposalOf([{ from: 'you', text: 'A' }, { from: 'flash', text: 'Here’s what I’ll do', card: card() }])?.id, 7);
  assert.equal(openProposalOf([{ from: 'flash', card: card() }, { from: 'did', text: 'Saved' }])?.id, 7, 'receipts don\'t count');
  assert.equal(openProposalOf([{ from: 'flash', card: card() }, { from: 'flash', text: 'Something else' }]), null, 'Flash said something since');
  assert.equal(openProposalOf([{ from: 'flash', card: card() }, { from: 'you', text: 'hmm' }]), null);
  assert.equal(openProposalOf([{ from: 'flash', card: card('done') }]), null);
  assert.equal(openProposalOf([{ from: 'flash', card: card('replaced') }]), null);
  assert.equal(openProposalOf([]), null);
});

test('each step reads plainly on the proposal', () => {
  assert.equal(stepLabel({ do: 'save', answer: 'Rajat Gupta, Product Manager' }), 'Save as your answer: “Rajat Gupta, Product Manager”');
  assert.match(stepLabel({ do: 'later', day: '2026-12-14' }), /Mon 14 Dec/);
  assert.match(stepLabel({ do: 'discard', reason: 'no guides' }), /your reason: “no guides”/);
});
