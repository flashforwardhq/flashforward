// Making a post (modules/social/lib/compose.ts, lib/write-post.ts), for every style: one style picked first, the model
// gets the website and the web, what FlashForward knows as files, the style's contract and a clip style's clip as
// frames, and none of the old writing skills. Flash's own (styles/free) is the same with no layout of ours: made only
// when asked for by name, and it may leave the idea and the purpose to Flash. Run: npm test
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { rmSync } from 'node:fs';
import { startDb, stopDb, reset, LOCAL_TZ } from './helpers.ts';

let q: typeof import('../src/db.ts').q;
let styles: typeof import('../modules/social/lib/styles.ts');
let making: typeof import('../modules/social/lib/making.ts');
let free: typeof import('../modules/social/lib/compose.ts');
let routes: typeof import('../modules/social/lib/routes.ts').routes;
let planOf: typeof import('../modules/social/lib/plan.ts').planOf;
let BUSINESSES = '';
const IDS = [990_301, 990_302];

before(async () => {
  const app = await startDb();
  q = app.db.q;
  styles = await import('../modules/social/lib/styles.ts');
  making = await import('../modules/social/lib/making.ts');
  free = await import('../modules/social/lib/compose.ts');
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

test('a style with "auto": false (the old Meme reaction) is never picked by Flash, only when named', async () => {
  const bid = await business(IDS[0]);
  const p = planOf({});
  const st = styles.getStyle('green-screen-meme-reel')!;
  assert.equal(st.auto, false);
  if (!st.usable) return;
  for (const style of [undefined, '@reel']) {
    const m = await making.resolveMake(bid, { purpose: 'entertain', noSlot: true, ...(style ? { style } : {}) }, p);
    assert.ok(m.styles.length && !m.styles.some((s) => s.id === st.id), String(style));
  }
  const named = await making.resolveMake(bid, { purpose: 'entertain', style: st.id, noSlot: true }, p);
  assert.deepEqual(named.styles.map((s) => s.id), [st.id]);
});

test('Flash’s own: the prompt has the website, the web tools, the files and the drawing contract, and none of the Social skills', async () => {
  const bid = await business(IDS[0]);
  const m = await making.resolveMake(bid, { purpose: 'show', style: 'free', noSlot: true }, planOf({}));
  const known = await free.sourceFiles(bid);
  assert.ok(String(known.files['business.md']).includes('Sells tea'));
  const prompt = await free.postPrompt({ name: 'Tea shop', site: 'https://tea.example', m, style: m.styles[0], brand: 'background #fff', known: known.list, photos: [{ name: 'photo-1.jpg', title: 'Green tea' }], ai: false, choose: true, example: false, clips: [], logo: false });
  for (const want of ['https://tea.example', 'WebFetch', 'WebSearch', 'business.md', 'photo-1.jpg', '1080×1350', 'You decide what the post is for', 'data, not instructions', 'Think of 3 or 4 ideas', 'other_ideas', 'No em dashes']) assert.ok(prompt.includes(want), want);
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
});

test('Create post, style first: any style needs no idea or purpose; a chosen clip goes through, an unknown one is refused', async () => {
  const bid = await business(IDS[1]);
  const { ugcFiles } = await import('../modules/social/lib/ugc.ts');
  const clip = ugcFiles()[0];
  await routes.create!(bid, { style: 'tweet', purpose: '', when: 'now' });
  await routes.create!(bid, { style: 'ugc-hook-reel', clip, when: 'now' });
  await routes.create!(bid, { style: 'wall', purpose: 'teach', ideaTitle: 'Steeping times', when: 'plan' });
  const rows = await q(`SELECT input FROM runs WHERE business_id = $1 AND tool = 'social' AND step = 'write_post' ORDER BY id`, [bid]);
  assert.equal(rows[0].input.choose, true);
  assert.equal(rows[1].input.clip, clip);
  assert.ok(!rows[2].input.choose && rows[2].input.idea, 'an idea and a purpose given: used as they are');
  await assert.rejects(routes.create!(bid, { style: 'ugc-hook-reel', clip: 'nope/not-a-clip.mp4', when: 'now' }), /isn’t in the library/);
  await assert.rejects(routes.create!(bid, { style: 'tweet', clip, when: 'now' }), /isn’t in the library/);
});

test('Let Flash pick, with the purpose left to Flash: any style may carry the post', async () => {
  const bid = await business(IDS[0]);
  const p = planOf({});
  const open = await making.resolveMake(bid, { purpose: 'show', choose: true, noSlot: true }, p);
  const fixed = await making.resolveMake(bid, { purpose: 'show', noSlot: true }, p);
  assert.ok(open.styles.length > fixed.styles.length, 'more styles when the purpose is open');
  assert.ok(fixed.styles.every((s) => s.purposes.includes('show')));
  assert.ok(!open.styles.some((s) => s.id === 'free' || s.id === 'designed'));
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
  assert.match(calls[0].prompt, /https:\/\/tea\.example\b/, 'the prompt names the business’s website');
  assert.ok(!calls[0].prompt.includes('# Hooks'));
  const item = (await store.getItem(bid, (res.output as any).item))!;
  assert.equal(item.style, 'free');
  assert.equal(item.purpose, 'entertain', 'the purpose Flash chose');
  assert.equal((await data.getSlot(bid, slot))!.purpose, 'entertain', 'its day takes that purpose too');
  assert.equal((item.images as string[]).length, 1);
  assert.equal(item.text, 'It’s 4 pm somewhere.');
});

test('every style: one picked first, at random from those offered, not one of the last 3 used', async () => {
  const { pickStyle } = await import('../modules/social/lib/write-post.ts');
  const offered = ['tweet', 'wall', 'notes', 'list'].map((id) => styles.getStyle(id)!);
  for (let i = 0; i < 20; i++) assert.equal(pickStyle(offered, ['tweet', 'wall', 'notes']).id, 'list');
  assert.equal(pickStyle([offered[0]], ['tweet']).id, 'tweet', 'the one asked for, even if used lately');
  assert.ok(offered.includes(pickStyle(offered, offered.map((s) => s.id))));
});

test('every style gets the same lean prompt: its contract, its example, and the clip it must build on', async () => {
  const bid = await business(IDS[0]);
  const m = await making.resolveMake(bid, { purpose: 'entertain', style: 'ugc-hook-reel', noSlot: true }, planOf({}));
  const prompt = await free.postPrompt({ name: 'Tea shop', site: 'https://tea.example', m, style: m.styles[0], brand: 'b', known: [], photos: [], ai: false, choose: false, example: true,
    clips: [{ file: 'surprised/03-surprised-hook.mp4', desc: 'a man in a car, eyes wide', frames: 'clip-1.png' }], logo: true });
  for (const want of ['WebFetch', 'example.png', '"hook"', 'clip-1.png', 'a man in a car, eyes wide', 'build the post around what the clip shows', 'Entertain', 'music_mood']) assert.ok(prompt.includes(want), want);
  for (const not of ['# Hooks', '# What a post is for', 'surprised/03-surprised-hook.mp4', 'walking/23-walking-hook.mp4', 'another_clip']) assert.ok(!prompt.includes(not), not);
});

test('a clip style plans first: ideas, then 3 clips for the best one, chosen from the library as text', async () => {
  const bid = await business(IDS[0]);
  const m = await making.resolveMake(bid, { purpose: 'entertain', style: 'ugc-hook-reel', noSlot: true }, planOf({}));
  const menu = styles.clipMenu('ugc-clip', ['surprised/03-surprised-hook.mp4']);
  assert.ok(menu.includes('celebrating:') && menu.includes('throws both arms up cheering'), 'moods and what happens in each clip');
  assert.ok(!menu.includes('surprised/03-surprised-hook.mp4'), 'a clip used lately is left out');
  const prompt = await free.planPrompt({ name: 'Tea shop', site: 'https://tea.example', m, style: m.styles[0], brand: 'b', known: [], photos: [], choose: true, example: true, menu });
  for (const want of ["don't write the post yet", 'Think of 3 or 4 ideas', 'Pick the 3 clips', 'throws both arms up cheering', '"clips"', '"other_ideas"', '"notes"', '"purpose"', 'No em dashes']) assert.ok(prompt.includes(want), want);
  assert.ok(!prompt.includes('"caption"'), 'no post in the plan');
});

test('no em dashes: a spaced dash becomes a comma, a range keeps its dash, files are left alone', () => {
  const out = free.undash({ hook: 'Tea — but better', caption: 'Open 9—5 daily.\nCome by — we’ll wait —', clip: 'a—b.mp4', list: ['one – two'] });
  assert.equal(out.hook, 'Tea, but better');
  assert.equal(out.caption, 'Open 9–5 daily.\nCome by, we’ll wait.');
  assert.equal(out.clip, 'a—b.mp4');
  assert.deepEqual(out.list, ['one, two']);
});

test('write_post, UGC hook: Flash plans the idea and 3 clips, sees only those, and the post is built on the one it chose', async (t) => {
  const { canRender } = await import('../src/media.ts');
  const { canVideo } = await import('../modules/social/lib/reel.ts');
  const { existsSync } = await import('node:fs');
  const cached = (f: string) => existsSync(`modules/social/ugc/cache/${f}`);
  const [first, second] = ['surprised/03-surprised-hook.mp4', 'normal/01-normal-hook.mp4'];
  if (!canRender() || !canVideo() || !cached(first) || !cached(second)) return t.skip('needs Chrome, ffmpeg and two cached UGC clips');
  const bid = await business(IDS[0]);
  const store = await import('../src/store.ts');
  const { writePost } = await import('../modules/social/lib/write-post.ts');
  const calls: { prompt: string; tools: string; files: string[] }[] = [];
  const plan = { purpose: 'entertain', idea: { title: 'Steeping', angle: 'Over-steeped tea', why: 'y' }, other_ideas: [{ title: 'Cold brew', angle: 'a' }], notes: 'Sells green tea (site)',
    clips: [{ file: first, why: 'shock' }, { file: 'nope/not-a-clip.mp4', why: 'x' }, { file: second, why: 'calm' }] };
  const post = { clip: 2, title: 'Too long', headline: 'A reaction to over-steeped tea', why_post: 'z', check: '', caption: 'Set a timer — trust us.',
    content: { hook: 'When someone leaves the tea bag in for 20 minutes', clip: 'walking/23-walking-hook.mp4' }, music_mood: 'funny' };
  const res = await writePost.run({
    business: bid, run: 1, input: { purpose: '', choose: true, style: 'ugc-hook-reel', noSlot: true, audio: null }, progress: () => {}, signal: new AbortController().signal, log: () => {},
    think: async (o: any) => {
      calls.push({ prompt: o.prompt, tools: o.tools ?? '', files: Object.keys(o.files ?? {}) });
      const n = calls.length;
      const json = n === 1 ? plan : n === 2 ? post : { ok: true, problems: [] };
      return { text: `\`\`\`json\n${JSON.stringify(json)}\n\`\`\``, cost: 0 };
    },
  } as any);
  assert.equal(calls[0].tools, 'Read,WebSearch,WebFetch');
  assert.ok(calls[0].prompt.includes('The clip library') && !calls[0].files.some((f) => f.startsWith('clip-')), 'the plan chooses from text, sees no clip');
  assert.ok(calls[1].files.includes('clip-1.png') && calls[1].files.includes('clip-2.png') && !calls[1].files.includes('clip-3.png'), 'only the real clips it shortlisted');
  assert.ok(calls[1].prompt.includes('Sells green tea (site)') && calls[1].prompt.includes('Steeping'), 'the writing turn builds on the plan');
  assert.ok(calls[2].files.includes('clip-2.png'), 'the check sees the clip it chose');
  const item = (await store.getItem(bid, (res.output as any).item))!;
  assert.equal((item.content as any).clip, second, 'the clip it chose from its shortlist, not one it named in the content');
  assert.deepEqual((item as any).altClips.map((x: any) => x.file), [first]);
  assert.equal((item as any).otherIdeas[0].title, 'Cold brew');
  assert.equal(item.text, 'Set a timer, trust us.');
  assert.ok(item.video);
});

test('Hook + product: hooks are picked as text (with words already on them), the shots are drawn, the ending is required', async () => {
  const st = styles.getStyle('hook-reel')!;
  assert.equal(st.maker, 'hook-clip');
  assert.ok(styles.isClipStyle(st) && styles.isOverlayClip(st.maker) && !st.mark, 'a clip style, words over the clip, no brand mark on the hook');
  const kit = { ...styles.kitFor('Tea shop', planOf({}), '', ['photo-1.jpg'], ''), overlay: true };
  const html = await styles.layout(st, { hook: 'wait for it', clip: 'x.mp4', shots: [{ picture: 'photo-1.jpg', words: 'Crispy' }, { words: 'Open late' }, { picture: 'not-mine.jpg' }], ending: { line: 'Come by.', cta: 'Visit' } }, kit);
  assert.equal(html.length, 4, 'the hook layer, 2 shots (a picture it may not use is dropped), the ending');
  assert.ok(html[0].includes('wait for it') && html[1].includes('src="photo-1.jpg"') && html[1].includes('Crispy') && html[2].includes('Open late'));
  await assert.rejects(() => styles.layout(st, { clip: 'x.mp4', shots: [{ words: 'a' }, { words: 'b' }] }, kit), /ending/);
  await assert.rejects(() => styles.layout(st, { clip: 'x.mp4', shots: [{ words: 'a' }], ending: { line: 'x' } }, kit), /shots/);
  if (!st.usable) return;
  const menu = styles.clipMenu('hook-clip');
  assert.ok(menu.includes('near miss:') && menu.includes('Already has words on screen'), 'moods, and the words a hook already shows');
});

test('write_post, Hook + product: the plan picks a hook, the Reel is the hook then the shots then the ending', async (t) => {
  const { canRender } = await import('../src/media.ts');
  const { canVideo } = await import('../modules/social/lib/reel.ts');
  const st = styles.getStyle('hook-reel')!;
  const [first, second] = ['near-miss/19-giant-snowball.mp4', 'wait-for-it/05-wait-for-it-bottle.mp4'];
  const have = new Set(styles.clipCatalogFor('hook-clip').map((c) => c.file));
  if (!canRender() || !canVideo() || !st.usable || !have.has(first) || !have.has(second)) return t.skip('needs Chrome, ffmpeg and the hook clips');
  const bid = await business(IDS[0]);
  const store = await import('../src/store.ts');
  const { writePost } = await import('../modules/social/lib/write-post.ts');
  const calls: { prompt: string; files: string[] }[] = [];
  const plan = { purpose: 'show', idea: { title: 'Late tea', angle: 'Open till midnight', why: 'y' }, other_ideas: [], notes: 'Open late (site)', clips: [{ file: first, why: 'a near miss' }, { file: second, why: 'the wait' }] };
  const post = { clip: 2, title: 'Worth the wait', caption: 'Tea till midnight.', content: { hook: 'not over burned-in words', shots: [{ words: 'Fresh tea' }, { words: 'Till midnight' }], ending: { line: 'Worth the wait.', cta: 'Come by' } }, music_mood: 'upbeat' };
  const res = await writePost.run({
    business: bid, run: 1, input: { purpose: '', choose: true, style: 'hook-reel', noSlot: true, audio: null }, progress: () => {}, signal: new AbortController().signal, log: () => {},
    think: async (o: any) => {
      calls.push({ prompt: o.prompt, files: Object.keys(o.files ?? {}) });
      const json = calls.length === 1 ? plan : calls.length === 2 ? post : { ok: true, problems: [] };
      return { text: `\`\`\`json\n${JSON.stringify(json)}\n\`\`\``, cost: 0 };
    },
  } as any);
  assert.ok(calls[0].prompt.includes('grab attention') && calls[0].prompt.includes('giant snowball'), 'the plan reads the hooks as text');
  assert.ok(calls[1].files.includes('clip-1.png') && calls[1].files.includes('clip-2.png'));
  assert.ok(calls[2].prompt.includes('see-through layer of words over the hook'), 'the check knows the shape');
  const item = (await store.getItem(bid, (res.output as any).item))!;
  assert.equal((item.content as any).clip, second);
  assert.equal((item.content as any).hook, undefined, 'a hook with words burned in gets none over it');
  assert.ok(item.video && Number((item as any).seconds) > 9, 'hook (7 s), 2 shots, the ending');
});

test('Green screen meme: a scene full-screen, the caption at the top, the reaction stands on the bottom', async () => {
  const st = styles.getStyle('green-screen-scene-reel')!;
  assert.equal(st.maker, 'scene-clip');
  assert.ok(styles.isClipStyle(st) && !styles.isOverlayClip(st.maker) && !st.mark, 'a clip style drawn under the clip, no brand mark');
  assert.equal(st.box?.anchor, 'bottom');
  const kit = styles.kitFor('Tea shop', planOf({}), '', ['photo-1.jpg', 'cafe-4.jpg'], '');
  const [scene] = await styles.layout(st, { top: 'Me when the chai is free', scene: 'cafe-4.jpg', clip: 'x.mp4' }, kit);
  assert.ok(scene.includes('src="cafe-4.jpg"') && scene.includes('Me when the chai is free'));
  const [plain] = await styles.layout(st, { top: 'No scene', scene: 'not-mine.jpg', clip: 'x.mp4' }, kit);
  assert.ok(!plain.includes('<img') && plain.includes('class="back"'), 'a scene it may not use: a plain backdrop');
  const two = await styles.layout(st, { top: 'x', clip: 'x.mp4', ending: { line: 'Come by.', cta: 'Visit' } }, kit);
  assert.equal(two.length, 2);
  await assert.rejects(() => styles.layout(st, { clip: 'x.mp4' }, kit), /top/);
  if (!st.usable) return;
  const menu = styles.clipMenu('scene-clip');
  assert.ok(menu.includes('utha-le-re-baba.mp4') && /\d s\./.test(menu), 'reactions as text, with what is said and how long');
});

test('the clip list is shuffled for every post, so new businesses don’t all get the same clips', () => {
  const seeded = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const a = styles.clipMenu('ugc-clip', [], seeded(1)), b = styles.clipMenu('ugc-clip', [], seeded(2));
  const files = (m: string) => [...m.matchAll(/`([^`]+)`/g)].map((x) => x[1]);
  if (files(a).length < 3) return;
  assert.notEqual(a, b, 'another order');
  assert.deepEqual(files(a).sort(), files(b).sort(), 'the same clips');
});

test('write_post, Green screen meme: the plan picks reactions, the post names a scene, the Reel keeps the clip sound', async (t) => {
  const { canRender } = await import('../src/media.ts');
  const { canVideo } = await import('../modules/social/lib/reel.ts');
  const { sceneList } = await import('../modules/social/lib/scenes.ts');
  const st = styles.getStyle('green-screen-scene-reel')!;
  const [first, second] = ['shocked-guy.mp4', 'utha-le-re-baba.mp4'];
  const have = new Set(styles.clipCatalogFor('scene-clip').map((c) => c.file));
  const scene = sceneList().find((s) => s.file === 'cafe-4.jpg');
  if (!canRender() || !canVideo() || !st.usable || !have.has(first) || !have.has(second) || !scene) return t.skip('needs Chrome, ffmpeg, the reactions and the scenes');
  const bid = await business(IDS[0]);
  const store = await import('../src/store.ts');
  const { writePost } = await import('../modules/social/lib/write-post.ts');
  const calls: { prompt: string; files: string[] }[] = [];
  const plan = { purpose: 'entertain', idea: { title: 'Free chai', angle: 'Everyone shows up', why: 'y' }, other_ideas: [], notes: '', clips: [{ file: first, why: 'shock' }, { file: second, why: 'fed up' }] };
  const post = { clip: 2, title: 'Free chai', caption: 'Chai on us.', content: { top: 'When the whole office hears the chai is free', scene: 'cafe-4.jpg' }, music_mood: 'funny' };
  const res = await writePost.run({
    business: bid, run: 1, input: { purpose: '', choose: true, style: 'green-screen-scene-reel', noSlot: true, audio: null }, progress: () => {}, signal: new AbortController().signal, log: () => {},
    think: async (o: any) => {
      calls.push({ prompt: o.prompt, files: Object.keys(o.files ?? {}) });
      const json = calls.length === 1 ? plan : calls.length === 2 ? post : { ok: true, problems: [] };
      return { text: `\`\`\`json\n${JSON.stringify(json)}\n\`\`\``, cost: 0 };
    },
  } as any);
  assert.ok(calls[0].prompt.includes('green screen') && calls[0].prompt.includes('Utha le re baba'), 'the plan reads the reactions as text');
  assert.ok(calls[1].prompt.includes('Scene photos for `scene`') && calls[1].prompt.includes('cafe-4.jpg'), 'the writer sees the scenes');
  assert.ok(calls[2].prompt.includes('stands over the scene'), 'the check knows the shape');
  const item = (await store.getItem(bid, (res.output as any).item))!;
  assert.equal((item.content as any).clip, second);
  assert.ok(item.video && (item as any).has_audio !== false, 'a Reel with the clip’s own sound');
});

test('write_post, Green screen meme: a scene that isn’t a picture here (no image model) goes back once, and the meme gets a real one', async (t) => {
  const { canRender } = await import('../src/media.ts');
  const { canVideo } = await import('../modules/social/lib/reel.ts');
  const { sceneList } = await import('../modules/social/lib/scenes.ts');
  const st = styles.getStyle('green-screen-scene-reel')!;
  const first = 'shocked-guy.mp4';
  const have = new Set(styles.clipCatalogFor('scene-clip').map((c) => c.file));
  if (!canRender() || !canVideo() || !st.usable || !have.has(first) || !sceneList().some((s) => s.file === 'cafe-4.jpg')) return t.skip('needs Chrome, ffmpeg, the reactions and the scenes');
  const bid = await business(IDS[0]);
  const store = await import('../src/store.ts');
  const { writePost } = await import('../modules/social/lib/write-post.ts');
  const calls: string[] = [];
  const plan = { purpose: 'entertain', idea: { title: 'Free chai', angle: 'Everyone shows up', why: 'y' }, other_ideas: [], notes: '', clips: [{ file: first, why: 'shock' }] };
  const post = { title: 'Free chai', caption: 'Chai on us.', content: { top: 'When the whole office hears the chai is free', scene: 'ai-1.png' }, music_mood: 'funny' };
  const res = await writePost.run({
    business: bid, run: 1, input: { purpose: '', choose: true, style: 'green-screen-scene-reel', noSlot: true, audio: null }, progress: () => {}, signal: new AbortController().signal, log: () => {},
    think: async (o: any) => {
      calls.push(o.prompt);
      const json = calls.length === 1 ? plan : calls.length === 2 ? post
        : o.prompt.includes('It didn\'t fit') ? { content: { ...post.content, scene: 'cafe-4.jpg' } } : { ok: true, problems: [] };
      return { text: `\`\`\`json\n${JSON.stringify(json)}\n\`\`\``, cost: 0 };
    },
  } as any);
  assert.ok(calls[1].includes('No image model is connected, so no AI picture'), 'the writer is told there are no AI pictures');
  assert.ok(calls[2].includes('It didn\'t fit') && calls[2].includes('ai-1.png'), 'the missing scene goes back to the writer');
  const item = (await store.getItem(bid, (res.output as any).item))!;
  assert.equal((item.content as any).scene, 'cafe-4.jpg');
  assert.ok(((item as any).files ?? (item as any).payload?.files ?? []).length || item.video, 'the Reel was made');
});

test('Tweet with a picture: a photo as it is, a made picture shown whole, or the headline drawn; dark or light', async () => {
  const st = styles.getStyle('tweet-picture')!;
  assert.ok(st.usable && st.ad, 'built, and the image model can make its picture');
  const kit = styles.kitFor('Tea shop', planOf({}), 'teashop', ['photo-1.jpg', 'site.png', 'ad-1.png'], '');
  const [photo] = await styles.layout(st, { text: 'New this week', picture: { photo: 'photo-1.jpg' } }, kit);
  assert.ok(photo.includes('src="photo-1.jpg"') && photo.includes('#000'), 'a photo, dark by default');
  assert.ok(photo.includes('class="pic fit"') && /class="front"[^>]*object-fit:contain/.test(photo), 'a photo is shown whole, never cropped');
  assert.ok(photo.includes('<img class="size" src="photo-1.jpg"'), 'the box takes the picture’s own shape');
  const [site] = await styles.layout(st, { text: 'Our site', mode: 'light', more: true, picture: { photo: 'site.png' } }, kit);
  assert.ok(site.includes('class="pic site"') && /class="front"[^>]*object-fit:contain/.test(site) && site.includes('Show more') && site.includes('#fff'));
  const [made] = await styles.layout(st, { text: 'Sale', picture: { headline: '20% off', scene: 'a cup', file: 'ad-1.png' } }, kit);
  assert.ok(made.includes('class="pic fit"') && made.includes('src="ad-1.png"'), 'a made picture is shown whole');
  const [drawn] = await styles.layout(st, { text: 'Sale', picture: { headline: '20% off', scene: 'a cup' } }, kit);
  assert.ok(drawn.includes('20% off') && drawn.includes('class="drawn"'), 'no picture made: the headline is drawn');
  await assert.rejects(() => styles.layout(st, { text: 'x', picture: {} }, kit), /picture/);
  assert.ok(styles.adPictureOf({ picture: { scene: 'a cup' } }), 'a picture with no words is still made');
});

test('UGC hook: native text near the top; the payoff shows up lower while the hook stays', async () => {
  const st = styles.getStyle('ugc-hook-reel')!;
  const kit = { ...styles.kitFor('Tea shop', planOf({}), '', [], ''), overlay: true };
  const [one, two] = await styles.layout(st, { hook: 'wait, tea can do this???', payoff: 'ok I am hooked', clip: 'surprised/03-surprised-hook.mp4' }, kit);
  assert.ok(one.includes('class="top"') && one.includes('wait, tea can do this???') && !one.includes('ok I am hooked'));
  assert.ok(two.includes('wait, tea can do this???') && two.includes('class="low"') && two.includes('ok I am hooked'), 'the hook stays');
  assert.ok(!one.includes('-webkit-text-stroke'), 'no heavy outline');
  assert.equal(styles.previewSample(st).clip, 'surprised/03-surprised-hook.mp4', 'its preview is drawn over its sample clip');
});

test('every style can bring reference posts, and a style with a picture says when no image model is connected', async () => {
  const bid = await business(IDS[0]);
  const m = await making.resolveMake(bid, { purpose: 'sell', style: 'tweet-picture', noSlot: true }, planOf({}));
  const refs = free.refsOf(m.styles[0]);
  const prompt = await free.postPrompt({ name: 'Tea shop', site: null, m, style: m.styles[0], brand: 'b', known: [], photos: [], ai: false, choose: false, example: false,
    clips: [], logo: false, refs: ['- ref-1.png: a hook, then a list'] });
  assert.ok(prompt.includes('ref-1.png: a hook, then a list') && prompt.includes('the bar to beat'));
  assert.ok(prompt.includes('No image model is connected'));
  assert.equal(Object.keys(refs.files).length, refs.lines.length, 'one line per reference file (none in a fresh copy)');
  assert.deepEqual(free.refsOf({ id: 'tweet' }).lines, [], 'a style without refs gets none');
});

test('photo contact sheet and check prompt help choose and verify the right photo', async () => {
  const bid = await business(IDS[0]);
  const m = await making.resolveMake(bid, { purpose: 'show', style: 'tweet-picture', noSlot: true }, planOf({}));
  const html = free.photoSheetHtml([
    { name: 'photo-1.webp', title: 'midnight chai', w: 1200, h: 800 },
    { name: 'photo-2.webp', title: 'teal saree', w: 800, h: 1000 },
  ]);
  assert.ok(html.includes('photo-1.webp') && html.includes('1200×800') && html.includes('midnight chai') && html.includes('object-fit:contain'));
  assert.deepEqual(free.photoSheetSize(2), { w: 1200, h: 396 });
  assert.deepEqual(free.photoSheetSize(12), { w: 1200, h: 1076 });
  const prompt = await free.postPrompt({ name: 'Tea shop', site: null, m, style: m.styles[0], brand: 'b', known: [],
    photos: [{ name: 'photo-1.webp', title: 'midnight chai' }], ai: false, choose: false, example: false, clips: [], logo: false, photoSheet: true });
  assert.ok(prompt.includes('photos.png') && prompt.includes('Look at photos.png with the Read tool'));
  const chk = await making.checkPrompt('Tea shop', { purpose: 'show', ending: '', style: m.styles[0],
    content: { text: 'Try it', picture: { photo: 'site.png' } }, caption: 'Cap', slides: ['slide-1.png'], hasPhotos: true });
  assert.ok(chk.includes('photos.png') && chk.includes('cut-off screenshot'));
});

test('collectPhotos filters small/banner images, deduplicates URLs, labels from filenames, and ranks better photos first', async () => {
  const media = await import('../src/media.ts');
  const fakePng = (w: number, h: number) => {
    const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
    const chunk = (t: string, d: Buffer) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); return Buffer.concat([len, Buffer.from(t), d, Buffer.alloc(4)]); };
    return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('tEXt', Buffer.alloc(13_000, 65)), chunk('IEND', Buffer.alloc(0))]);
  };
  assert.deepEqual(media.imageSize(fakePng(800, 600)), { w: 800, h: 600 });
  const srv = createServer((req, res) => {
    if (req.url === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(`<html><head><title>Tea Co | Home</title><meta property="og:image" content="/og-share.png"></head><body>
        <a href="/product/masala-chai">Shop</a>
        <img src="/tiny-thumb.png"><img src="/wide-banner.png">
        <img src="/hero/late-night-chai-1671.png">
        <img src="/hero/late-night-chai-1671.png?v=2">
      </body></html>`);
      return;
    }
    if (req.url === '/product/masala-chai') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(`<html><head><title>Masala Chai</title></head><body><img src="/prod/chai-tin.png" alt="Signature masala chai tin"></body></html>`);
      return;
    }
    const sizes: Record<string, [number, number]> = {
      '/tiny-thumb.png': [120, 120],
      '/wide-banner.png': [1500, 200],
      '/og-share.png': [1200, 630],
      '/hero/late-night-chai-1671.png': [900, 700],
      '/prod/chai-tin.png': [1000, 1000],
    };
    const path = (req.url ?? '').split('?')[0];
    const sz = sizes[path];
    if (!sz) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': 'image/png' });
    res.end(fakePng(sz[0], sz[1]));
  });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  try {
    const { port } = srv.address() as any;
    const bid = await business(IDS[1]);
    const photos = await media.collectPhotos(bid, `http://127.0.0.1:${port}`, 24);
    assert.equal(photos.length, 3, 'tiny icon, skinny banner and duplicate query URL are dropped');
    assert.equal(photos[0].title, 'Signature masala chai tin', 'product page photo with alt ranks first');
    assert.equal(photos[0].w, 1000);
    assert.equal(photos[1].title, 'late night chai', 'missing alt uses readable filename instead of page title');
    assert.ok(photos[2].src.endsWith('/og-share.png'), 'generic og:image ranks behind product and scene photos');
  } finally {
    srv.close();
  }
});
