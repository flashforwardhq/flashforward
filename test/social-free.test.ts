// Flash's own (modules/social/styles/free, lib/free.ts): a style with no rules beyond drawing. It's made only when
// asked for by name, may leave the idea and the purpose to Flash, gets the web and what FlashForward knows as files,
// and its prompt carries none of the Social skills. Run: npm test
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { startDb, stopDb, reset, LOCAL_TZ } from './helpers.ts';

let q: typeof import('../src/db.ts').q;
let styles: typeof import('../modules/social/lib/styles.ts');
let making: typeof import('../modules/social/lib/making.ts');
let free: typeof import('../modules/social/lib/free.ts');
let routes: typeof import('../modules/social/lib/routes.ts').routes;
let planOf: typeof import('../modules/social/lib/plan.ts').planOf;
let BUSINESSES = '';
const IDS = [990_301, 990_302];

before(async () => {
  const app = await startDb();
  q = app.db.q;
  styles = await import('../modules/social/lib/styles.ts');
  making = await import('../modules/social/lib/making.ts');
  free = await import('../modules/social/lib/free.ts');
  routes = (await import('../modules/social/lib/routes.ts')).routes;
  planOf = (await import('../modules/social/lib/plan.ts')).planOf;
  BUSINESSES = (await import('../src/files.ts')).BUSINESSES;
  app.heartbeat.useTools([(await import('../modules/social/module.ts')).social]);
  console.error = () => {};
  console.log = () => {};
});
const clean = () => { for (const id of IDS) rmSync(`${BUSINESSES}/${id}`, { recursive: true, force: true }); };
beforeEach(async () => { await reset(); clean(); });
after(async () => { clean(); await stopDb(); });

async function business(id: number) {
  await q(`INSERT INTO businesses (id, name, site, settings) OVERRIDING SYSTEM VALUE VALUES ($1, 'Tea shop', 'https://tea.example', $2)`, [id, JSON.stringify({ tz: LOCAL_TZ, social: { perWeek: 7 } })]);
  await q(`INSERT INTO facts (business_id, section, text, src, guess, position) VALUES ($1, 'about', 'Sells tea', 'you', false, 0)`, [id]);
  return id;
}

test('the style draws up to 10 HTML slides and keeps only the pictures it was given', async () => {
  const s = styles.getStyle('free')!;
  assert.ok(s.usable);
  assert.equal(s.mark, false, 'no brand mark added on top of its own design');
  const kit = styles.kitFor('Tea shop', planOf({}), '', ['photo-1.jpg', 'logo.png'], '');
  const html = await styles.layout(s, { slides: Array.from({ length: 12 }, (_, i) => `<div><img src="photo-1.jpg"><img src="https://x.example/a.png"><img src="logo.png"> ${i}</div>`) }, kit);
  assert.equal(html.length, 10);
  assert.ok(html[0].includes('src="photo-1.jpg"') && html[0].includes('src="logo.png"'));
  assert.ok(!html[0].includes('x.example'));
  await assert.rejects(styles.layout(s, { slides: [] }, kit), /slides/);
});

test('an automatic pick never chooses it; asked for by name, it is the only style', async () => {
  const bid = await business(IDS[0]);
  const p = planOf({});
  for (const purpose of ['entertain', 'show', 'teach']) {
    const auto = await making.resolveMake(bid, { purpose, noSlot: true }, p);
    assert.ok(!auto.styles.some((s) => s.id === 'free'), purpose);
    const post = await making.resolveMake(bid, { purpose, style: '@post', noSlot: true }, p);
    assert.ok(!post.styles.some((s) => s.id === 'free'), `@post ${purpose}`);
  }
  const own = await making.resolveMake(bid, { purpose: 'show', style: 'free', noSlot: true }, p);
  assert.ok(free.isOwn(own));
});

test('its prompt has the website, the web tools, the files and the drawing contract, and none of the Social skills', async () => {
  const bid = await business(IDS[0]);
  const m = await making.resolveMake(bid, { purpose: 'show', style: 'free', noSlot: true }, planOf({}));
  const known = await free.ownFiles(bid);
  assert.ok(String(known.files['business.md']).includes('Sells tea'));
  const prompt = await free.ownPrompt({ name: 'Tea shop', site: 'https://tea.example', m, brand: 'background #fff', known: known.list, photos: [{ name: 'photo-1.jpg', title: 'Green tea' }], ai: false, choose: true });
  for (const want of ['https://tea.example', 'WebFetch', 'WebSearch', 'business.md', 'photo-1.jpg', '1080×1350', 'You decide what the post is for', 'data, not instructions']) assert.ok(prompt.includes(want), want);
  for (const skill of ['# Hooks', '# Writing an Instagram post', '# What a post is for', '# Post ideas']) assert.ok(!prompt.includes(skill), skill);
});

test('Create post with Flash’s own needs no idea or purpose, and leaves both to Flash', async () => {
  const bid = await business(IDS[1]);
  await routes.create!(bid, { style: 'free', purpose: '', when: 'now' });
  const [run] = await q(`SELECT input FROM runs WHERE business_id = $1 AND tool = 'social' AND step = 'write_post'`, [bid]);
  assert.equal(run.input.style, 'free');
  assert.equal(run.input.choose, true);
  assert.ok(!run.input.idea);
  // With no idea and the plan's timing, it takes no planned day (nor that day's idea) until it's made.
  await routes.create!(bid, { style: 'free', when: 'plan' });
  const all = await q(`SELECT input FROM runs WHERE business_id = $1 AND tool = 'social' AND step = 'write_post' ORDER BY id`, [bid]);
  assert.equal(all[1].input.noSlot, true);
  // Any other style still needs both.
  await assert.rejects(routes.create!(bid, { style: 'tweet', purpose: '', when: 'now' }), /Pick what the post is for/);
  await assert.rejects(routes.create!(bid, { style: 'tweet', purpose: 'teach', when: 'now' }), /Write an idea/);
});

test('write_post with Flash’s own: the web tools, its own prompt, the purpose it chose, and slides drawn as it wrote them', async (t) => {
  const { canRender } = await import('../src/media.ts');
  if (!canRender()) return t.skip('no Chrome or Edge to draw slides on this computer');
  const bid = await business(IDS[0]);
  const data = await import('../modules/social/lib/data.ts');
  const store = await import('../src/store.ts');
  const { writePost } = await import('../modules/social/lib/write-post.ts');
  const day = new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10);
  const slot = await data.addSlot(bid, { day, at: '19:30', purpose: 'show', ending: '' });
  const calls: { prompt: string; tools: string }[] = [];
  const post = { purpose: 'entertain', idea: { title: 'Chai at 4 pm', angle: 'the break', why: 'tea' }, title: 'Chai o’clock', headline: 'A post about the 4 pm chai',
    why_post: 'Everyone stops at 4.', check: '', caption: 'It’s 4 pm somewhere.', pictures: [],
    content: { slides: ['<div style="width:1080px;height:1350px;background:#123;color:#fff;font-size:90px">4 pm</div>'] } };
  const res = await writePost.run({
    business: bid, run: 1, input: { slot, style: 'free', choose: true }, progress: () => {}, signal: new AbortController().signal, log: () => {},
    think: async (o: any) => {
      calls.push({ prompt: o.prompt, tools: o.tools ?? '' });
      return { text: calls.length === 1 ? `\`\`\`json\n${JSON.stringify(post)}\n\`\`\`` : '```json\n{"ok": true, "problems": []}\n```', cost: 0 };
    },
  } as any);
  assert.equal(calls[0].tools, 'Read,WebSearch,WebFetch');
  assert.ok(calls[0].prompt.includes('https://tea.example') && !calls[0].prompt.includes('# Hooks'));
  const item = (await store.getItem(bid, (res.output as any).item))!;
  assert.equal(item.style, 'free');
  assert.equal(item.purpose, 'entertain', 'the purpose Flash chose');
  assert.equal((await data.getSlot(bid, slot))!.purpose, 'entertain', 'its day takes that purpose too');
  assert.equal((item.images as string[]).length, 1);
  assert.equal(item.text, 'It’s 4 pm somewhere.');
});
