// When the owner's agent runs out of its plan's usage (SEO 1.3.0, the owner's ask of 2026-12-06): on 6 Dec Codex said
// "You've hit your usage limit… try again at 10:08 PM" and the directory run counted a failed try for each of the three
// directories. Now the run stops at the first one, uses no try, and the directories wait until the reset time.
// Run: npm test
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startDb, stopDb, reset, addBusiness } from './helpers.ts';

let q: typeof import('../src/db.ts').q;
let bl: typeof import('../modules/seo/lib/backlinks.ts');
let agentLimit: typeof import('../src/agents.ts').agentLimit;
let bid = 0;

before(async () => {
  const app = await startDb();
  q = app.db.q;
  bl = await import('../modules/seo/lib/backlinks.ts');
  agentLimit = (await import('../src/agents.ts')).agentLimit;
});
after(stopDb);
beforeEach(async () => {
  await reset();
  bid = await addBusiness('Test');
});

const CODEX = 'You’ve hit your usage limit. Upgrade to Pro (https://chatgpt.com/explore/pro), visit https://chatgpt.com/settings/usage to purchase more credits or try again at 10:08 PM.';

test('reads the reset time from each agent’s limit message, and ignores other errors', () => {
  const now = new Date(2026, 11, 6, 19, 7);
  const at = (h: number, m: number, day = 6) => new Date(2026, 11, day, h, m).getTime();
  assert.equal(agentLimit(CODEX, now)?.until.getTime(), at(22, 8));
  assert.equal(agentLimit('You’ve hit your limit · resets 10pm (Asia/Calcutta)', now)?.until.getTime(), at(22, 0));
  assert.equal(agentLimit('usage limit reached, try again at 6:30 AM', now)?.until.getTime(), at(6, 30, 7)); // tomorrow
  assert.equal(agentLimit('Claude AI usage limit reached|1796570000', now)?.until.getTime(), 1796570000 * 1000);
  assert.equal(agentLimit('Quota exceeded. Try again in 2 hours.', now)?.until.getTime(), now.getTime() + 2 * 3600e3);
  assert.equal(agentLimit('RESOURCE_EXHAUSTED', now)?.until.getTime(), now.getTime() + 3600e3); // no time given: an hour
  assert.equal(agentLimit('the Chrome run ended without a result', now), null);
  assert.equal(agentLimit('Stopped.', now), null);
});

async function ready() {
  await bl.patchSettings(bid, { submission_email: 'test@example.com', materials: { tagline: 'Tag', short_desc: 'Short' } as any });
  for (const [id, dr] of [['a', 70], ['b', 60], ['c', 50]] as const) {
    await q(`INSERT INTO seo_backlinks (business_id, directory_id, name, domain, url, status, pricing, dr) VALUES ($1, $2, $3, $4, $5, 'queued', 'free', $6)`,
      [bid, id, `Dir ${id}`, `${id}.example`, `https://${id}.example`, dr]);
  }
}
const ctx = (think: () => Promise<any>) => ({ business: bid, run: 1, input: {}, progress: () => {}, signal: new AbortController().signal, think, log: () => {} } as any);

test('out of usage: stops at the first directory, uses no try, and everything waits until the reset', async () => {
  await ready();
  let calls = 0;
  const res: any = await bl.runBacklinkSubmit(ctx(async () => { calls++; return { ok: false, text: '', ms: 0, error: CODEX }; }));

  assert.equal(calls, 1, 'stopped after the first directory');
  assert.match(res.summary, /^Paused until .*: Your agent hit its usage limit · 3 directories wait, no tries used$/);
  const rows = await q(`SELECT directory_id, status, attempts, notes FROM seo_backlinks WHERE business_id = $1 ORDER BY directory_id`, [bid]);
  assert.deepEqual(rows.map((r: any) => [r.status, r.attempts]), [['queued', 0], ['queued', 0], ['queued', 0]]);
  assert.match(rows[0].notes, /Not tried yet: Your agent hit its usage limit/);
  const s = await bl.getSettings(bid);
  assert.ok(bl.agentWaiting(s));
  assert.equal(s.agent_wait_note, 'Your agent hit its usage limit');
});

test('the first answer after the wait clears it', async () => {
  await ready();
  await q(`UPDATE seo_backlink_settings SET agent_wait_until = now() - interval '1 minute', agent_wait_note = 'x' WHERE business_id = $1`, [bid]);
  await bl.runBacklinkSubmit(ctx(async () => ({ ok: true, text: '', ms: 0, error: '' }))); // no RESULT line: a normal failed try
  const s = await bl.getSettings(bid);
  assert.equal(s.agent_wait_until, null);
  const rows = await q(`SELECT status, attempts FROM seo_backlinks WHERE business_id = $1`, [bid]);
  assert.ok(rows.every((r: any) => r.status === 'retry' && r.attempts === 1));
});
