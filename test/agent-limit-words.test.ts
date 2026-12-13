// Claude Code's own usage limit, in every wording it uses (app 1.15.2): "You've hit your 5-hour limit · resets 3:20pm"
// was taken for a plain failure (run 609). Plain functions; no database.
// Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agentLimit } from '../src/agents.ts';
import { agentExitMessage } from '../src/startup.ts';
import { explainChrome } from '../src/chrome-doctor.ts';

const FIVE_HOUR = 'You\'ve hit your 5-hour limit · resets 3:20pm (Asia/Calcutta)';
const WORDINGS = [FIVE_HOUR, 'You\'ve hit your weekly limit · resets Mon 9am', 'You\'ve hit your limit · resets 10pm', 'You\'ve hit your usage limit. Try again at 10:08 PM.'];

test('every wording of the limit is a usage limit, with the time it resets', () => {
  for (const w of WORDINGS) assert.ok(agentLimit(w), w);
  const now = new Date(2026, 11, 12, 15, 6);
  const until = agentLimit(FIVE_HOUR, now)!.until;
  assert.deepEqual([until.getDate(), until.getHours(), until.getMinutes()], [12, 15, 20], 'resets at 15:20 today');
  assert.equal(agentLimit('Claude Code stopped: the page took too long'), null, 'other failures aren’t limits');
});

test('the run says it in plain words, and Chrome’s doctor doesn’t blame Chrome', () => {
  assert.match(agentExitMessage({ code: 1, result: FIVE_HOUR }), /^Claude Code has reached its usage limit for now\. Flash tries again after it resets\./);
  assert.equal(explainChrome({ ok: false, error: FIVE_HOUR } as any, 'claude', { chrome: true, extension: true, linked: true } as any).code, 'usage_limit');
});
