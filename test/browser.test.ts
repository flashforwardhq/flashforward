// The full browser (src/browser.ts, src/chrome-session.ts `full`): which Chrome tools a step gets in each mode, and
// that a step only gets the full browser when Chrome is connected to the agent.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startDb, stopDb, reset } from './helpers.ts';
// Import app code only after startDb(): src/config.ts reads DATABASE_URL when first imported, and a module imported at
// the top (chrome-session → chrome → config) would point the tests at the real database.

let q: typeof import('../src/db.ts').q;
let fullBrowser: typeof import('../src/browser.ts').fullBrowser;
let chromeTools: typeof import('../src/chrome-session.ts').chromeTools;

before(async () => {
  ({ db: { q } } = await startDb());
  ({ fullBrowser } = await import('../src/browser.ts'));
  ({ chromeTools } = await import('../src/chrome-session.ts'));
});
after(stopDb);
beforeEach(reset);

const names = (i?: Parameters<typeof import('../src/chrome-session.ts').chromeTools>[0]) => chromeTools(i).map((t) => t.name);

test('full mode adds click_text and read_text; limited modes do not', () => {
  assert.ok(!names({ origins: ['https://search.google.com'] }).includes('click_text'));
  assert.ok(!names({ origins: ['https://search.google.com'], type: true }).includes('read_text'));
  const full = names({ origins: [], anyOrigin: true, type: true, full: true });
  for (const t of ['navigate', 'click', 'type_text', 'press_key', 'click_text', 'read_text']) assert.ok(full.includes(t), t);
  assert.deepEqual(names(), ['read_page']);
});

test('fullBrowser: none without a connected Chrome; with one, any site, typing, and what is connected', async () => {
  const [b] = await q(`INSERT INTO businesses (name) VALUES ('Test') RETURNING id`);
  assert.equal(await fullBrowser(b.id), null);
  await q(`INSERT INTO settings (key, value) VALUES ('agent_setup', $1)`, [JSON.stringify({ id: 'codex', browser: 'connected' })]);
  await q(`INSERT INTO connectors (business_id, id, status, account) VALUES ($1, 'instagram', 'on', '@test')`, [b.id]);
  const fb = await fullBrowser(b.id, ['- **Search Console**, property sc-domain:example.com']);
  assert.ok(fb);
  assert.equal(fb.chromeInteraction.anyOrigin, true);
  assert.equal(fb.chromeInteraction.full, true);
  assert.equal(fb.chromeInteraction.type, true);
  assert.match(fb.text, /Instagram in Chrome \(@test\)/);
  assert.match(fb.text, /Search Console/);
  assert.match(fb.text, /Never type a password/);
  assert.match(fb.text, /FlashForward’s own Chrome profile/);
});
