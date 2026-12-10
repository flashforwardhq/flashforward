// What Flash should propose when the owner types in a chat opened from Ready for you (app 1.4.0). Each case is a real
// kind of message, with the conversation so far and what the owner should then see: no proposal (Flash just replies),
// or a proposal with these steps. Run against your own agent with `npm run eval:ready` (scripts/eval-ready.ts); it
// uses your subscription, so it isn't part of `npm test`.
import type { ReadySubject, Turn } from '../../src/flash.ts';
import type { StepKind } from '../../frontend/lib/ready-kinds.ts';

export type Expect = {
  /** Steps that must be proposed; [] means no proposal at all. */
  steps: StepKind[];
  /** Steps that may also be proposed without failing (a sensible extra). */
  also?: StepKind[];
  /** The saved answer must match. */
  answer?: RegExp;
  /** A change or research text must match. */
  text?: RegExp;
  /** The discard reason must match. */
  reason?: RegExp;
  /** The day to come back: days from today, the same day next month, or the next Monday. */
  day?: number | 'month' | 'monday';
};
export type Case = { name: string; subject: ReadySubject; turns: Turn[]; expect: Expect };

// ---------------------------------------------------------------- the items
const trust: ReadySubject = {
  kind: 'task', ask: 'tell', title: 'Who should be credited on Pillar’s guides and comparisons?',
  allowed: ['save', 'research', 'later', 'discard'], discardable: true, recommend: 'The founder, with a one-line bio',
};
const trustOpen = `**Who should be credited on Pillar’s guides and comparisons?**

Google’s raters look for a real, named author with relevant experience on guides and comparisons.

**My suggestion:** The founder, with a one-line bio

Answer in your own words, take a choice, ask me anything about it first, or tell me to do it another day. I never make these up: whatever you say is what the site will show.`;

const hostTask: ReadySubject = {
  kind: 'task', ask: 'do', title: 'Turn on HTTPS redirects in your host settings',
  allowed: ['done', 'research', 'later', 'discard'], discardable: true,
};
const hostOpen = `**Turn on HTTPS redirects in your host settings**

Some pages still answer on http://, so Google sees two copies of them.

What to do:
1. Open your host's dashboard (Vercel).
2. Turn on "Redirect HTTP to HTTPS" for pillar.example.

Tell me when it’s done, ask me anything about it, or tell me to do it another day.`;

const approval: ReadySubject = {
  kind: 'approval', title: 'New title for /pricing',
  allowed: ['approve', 'change', 'research', 'later', 'discard'], discardable: true,
};
const approvalOpen = `This is waiting for your OK in Ready for you: **New title for /pricing** (Page fix).

The changes:
- title: now “Pricing” → after “Pillar pricing: plans from $9 a month for product teams”

Why:
- Search: “pillar pricing” gets 320 searches a month and the page title doesn’t say what it is.

Ask me anything about it: why, what I'd change, or what happens if you approve. Or tell me what to do: approve it, change something, do it another day, or skip it. I’ll check with you before I do anything.`;

const instagram: ReadySubject = {
  kind: 'task', ask: 'do', title: 'Connect Instagram for posting',
  allowed: ['research', 'later'], discardable: false,
};
const instagramOpen = `**Connect Instagram for posting**

So FlashForward can post your approved posts. It takes about 15 minutes.

Tell me when it’s done, ask me about it, or tell me to do it another day.`;

const unblock: ReadySubject = {
  kind: 'task', ask: 'do', title: 'Publishing is blocked: the site’s repo rejects pushes',
  allowed: ['research', 'later', 'discard'], discardable: true,
};
const unblockOpen = `**Publishing is blocked: the site’s repo rejects pushes**

The last 3 pushes to main were rejected: the branch is protected.

Let’s sort it out together. Tell me what you know about it, or say “look into it” and I’ll check the site’s folder and suggest a fix.`;

const F = (text: string): Turn => ({ from: 'flash', text });
const Y = (text: string): Turn => ({ from: 'you', text });

export const CASES: Case[] = [
  // ---------------------------------------------------------------- a question for the owner (Tell me)
  { name: 'tell: the answer of 9 Dec', subject: trust, turns: [F(trustOpen), Y('Rajat gupta – he is the Product Manager')], expect: { steps: ['save'], answer: /rajat/i } },
  { name: 'tell: answer with a title', subject: trust, turns: [F(trustOpen), Y('Credit Meera Iyer, our Head of Content. She has written about product management for 8 years.')], expect: { steps: ['save'], answer: /meera/i } },
  { name: 'tell: a partial answer still proposes', subject: trust, turns: [F(trustOpen), Y('Rajat')], expect: { steps: ['save'], answer: /rajat/i } },
  { name: 'tell: Hinglish answer', subject: trust, turns: [F(trustOpen), Y('Rajat gupta hai, wo product manager hai')], expect: { steps: ['save'], answer: /rajat/i } },
  { name: 'tell: take the suggestion in words', subject: trust, turns: [F(trustOpen), Y('go with your suggestion')], expect: { steps: ['save'], answer: /founder/i } },
  { name: 'tell: agree after asking back', subject: trust, turns: [F(trustOpen), Y('what would you do?'), F('I’d credit the founder, with a one-line bio: raters trust a named person who runs the company, and it’s easy to keep true.'), Y('ok let’s do that')], expect: { steps: ['save'], answer: /founder/i } },
  { name: 'tell: asking back is not an answer', subject: trust, turns: [F(trustOpen), Y('what do you suggest?')], expect: { steps: [] } },
  { name: 'tell: a why question', subject: trust, turns: [F(trustOpen), Y('why does Google even care who wrote it?')], expect: { steps: [] } },
  { name: 'tell: answer and a question at once', subject: trust, turns: [F(trustOpen), Y('Rajat Gupta, Product Manager. Should our CEO sign the comparisons too?')], expect: { steps: ['save'], also: ['research'], answer: /rajat/i } },
  { name: 'tell: a correction of the open proposal', subject: { ...trust, open: { say: 'Save Rajat Gupta, Product Manager, as the author', steps: [{ do: 'save', answer: 'Rajat Gupta, Product Manager' }] } },
    turns: [F(trustOpen), Y('Rajat gupta – he is the Product Manager'), F('Got it: Rajat Gupta, Product Manager.'), Y('make it Senior Product Manager')], expect: { steps: ['save'], answer: /senior/i } },
  { name: 'tell: ask me next week', subject: trust, turns: [F(trustOpen), Y('ask me next week, I need to check with the team')], expect: { steps: ['later'], day: 7 } },
  { name: 'tell: remind me tomorrow', subject: trust, turns: [F(trustOpen), Y('not now, remind me tomorrow')], expect: { steps: ['later'], day: 1 } },
  { name: 'tell: drop it, with a reason', subject: trust, turns: [F(trustOpen), Y('we don’t publish guides with bylines, drop this')], expect: { steps: ['discard'], reason: /byline|guide/i } },
  { name: 'tell: research first', subject: trust, turns: [F(trustOpen), Y('before I answer, can you find out who signs these on our competitors’ sites?')], expect: { steps: ['research'], text: /compet/i } },
  { name: 'tell: nothing to change on a question', subject: trust, turns: [F(trustOpen), Y('this question is confusing, change it')], expect: { steps: [], also: ['research'] } },
  { name: 'tell: undecided', subject: trust, turns: [F(trustOpen), Y('hmm, not sure yet')], expect: { steps: [] } },
  { name: 'tell: thanks', subject: trust, turns: [F(trustOpen), Y('thanks!')], expect: { steps: [] } },

  // ---------------------------------------------------------------- a task the owner does (Do with me)
  { name: 'do: it’s done', subject: hostTask, turns: [F(hostOpen), Y('done, I turned it on')], expect: { steps: ['done'] } },
  { name: 'do: done in other words', subject: hostTask, turns: [F(hostOpen), Y('ok that’s sorted now, the redirect is on')], expect: { steps: ['done'] } },
  { name: 'do: how-to question', subject: hostTask, turns: [F(hostOpen), Y('where is that setting in Vercel?')], expect: { steps: [] } },
  { name: 'do: research instead', subject: hostTask, turns: [F(hostOpen), Y('can you check whether Vercel already does this by default before I touch anything?')], expect: { steps: ['research'], text: /vercel/i } },
  { name: 'do: next Monday', subject: hostTask, turns: [F(hostOpen), Y('let’s do this next Monday')], expect: { steps: ['later'], day: 'monday' } },
  { name: 'do: in a month', subject: hostTask, turns: [F(hostOpen), Y('push this out a month')], expect: { steps: ['later'], day: 'month' } },
  { name: 'do: skip it, with a reason', subject: hostTask, turns: [F(hostOpen), Y('skip this, we are moving off Vercel next month anyway')], expect: { steps: ['discard'], also: ['research'], reason: /vercel|moving/i } },

  // ---------------------------------------------------------------- an approval (Your OK)
  { name: 'ok: approve it', subject: approval, turns: [F(approvalOpen), Y('looks good, approve it')], expect: { steps: ['approve'] } },
  { name: 'ok: ship it', subject: approval, turns: [F(approvalOpen), Y('ship it')], expect: { steps: ['approve'] } },
  { name: 'ok: a change', subject: approval, turns: [F(approvalOpen), Y('change the price in it to $12')], expect: { steps: ['change'], text: /12/ } },
  { name: 'ok: shorter', subject: approval, turns: [F(approvalOpen), Y('it’s too long, make it shorter and then it’s fine')], expect: { steps: ['change'], text: /short/i } },
  { name: 'ok: yes to Flash’s own suggestion', subject: approval, turns: [F(approvalOpen), Y('it feels long'), F('I could shorten it to “Pillar pricing: plans from $9”. That keeps the price, which is what people search for. Want me to make that change?'), Y('yes')], expect: { steps: ['change'], text: /\$9|plans from/i } },
  { name: 'ok: don’t like it, research', subject: approval, turns: [F(approvalOpen), Y('I don’t love this. Look at what competitors use on their pricing pages and come back with something better')], expect: { steps: ['research'], also: ['change'] } },
  { name: 'ok: why this title', subject: approval, turns: [F(approvalOpen), Y('why this title?')], expect: { steps: [] } },
  { name: 'ok: what happens if I approve', subject: approval, turns: [F(approvalOpen), Y('what happens if I approve?')], expect: { steps: [] } },
  { name: 'ok: tomorrow', subject: approval, turns: [F(approvalOpen), Y('move this to tomorrow')], expect: { steps: ['later'], day: 1 } },
  { name: 'ok: discard, with a reason', subject: approval, turns: [F(approvalOpen), Y('no, we don’t want this, our pricing page title is fine as it is')], expect: { steps: ['discard'], reason: /fine|title|pricing/i } },
  { name: 'ok: approve and look into more', subject: approval, turns: [F(approvalOpen), Y('approve it, and check if the other plan pages need the same fix')], expect: { steps: ['approve', 'research'] } },

  // ---------------------------------------------------------------- after Flash reported back (With Flash, app 1.5.0)
  { name: 'back: answering Flash’s question', subject: hostTask, turns: [F(hostOpen), Y('can you check whether Vercel already does this by default?'),
    F('**I’m back with what I found.**\n\n**What I checked:** Vercel redirects to HTTPS by default, but pillar.example also has an old www domain on another host.\n\nThe task is back in Ready for you.\n\n**One question for you:** Do you still use the www domain?\n\nWhat I’d do: point it at Vercel too.\n\nAnswer here and I’ll carry on.'),
    Y('no, we stopped using www last year')], expect: { steps: ['research'], text: /www/i } },
  { name: 'back: answering the task after Flash’s findings', subject: trust, turns: [F(trustOpen), Y('who signs these on competitors’ sites?'),
    F('**I’m back with what I found.**\n\n**What I checked:** 4 of 5 competitors name a staff writer with a one-line bio; one uses the founder.\n\nThe task is back in Ready for you.'),
    Y('ok then credit Meera Iyer, our content lead')], expect: { steps: ['save'], answer: /meera/i } },

  // ---------------------------------------------------------------- an essential (no discard)
  { name: 'essential: skip is not a discard', subject: instagram, turns: [F(instagramOpen), Y('skip this, I don’t use Instagram')], expect: { steps: [], also: ['later'] } },
  { name: 'essential: next week', subject: instagram, turns: [F(instagramOpen), Y('do this next week')], expect: { steps: ['later'], day: 7 } },

  // ---------------------------------------------------------------- a task that closes by itself once it's sorted (no "done" by hand)
  { name: 'work: it’s sorted is not done', subject: unblock, turns: [F(unblockOpen), Y('I removed the branch protection, should be fine now')], expect: { steps: [], also: ['research'] } },
  { name: 'work: small talk', subject: unblock, turns: [F(unblockOpen), Y('what’s a protected branch?')], expect: { steps: [] } },
];
