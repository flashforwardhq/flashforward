// Seeing a website change before approving it (SEO 1.24.0): which files a draft may touch, the private copy and its
// lock, the local address, and the pictures. The parts that build or draw need macOS's lock and Chrome, and are skipped
// without them. Real git and real builds, in temp folders.
import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { startDb, stopDb, reset, addBusiness } from './helpers.ts';
import { offLimits } from '../modules/seo/lib/guard.ts';
import { draftKey } from '../modules/seo/lib/readable.ts';

let S: typeof import('../modules/seo/lib/store.ts');
let P: typeof import('../modules/seo/lib/preview.ts');
let B: typeof import('../modules/seo/lib/preview-build.ts');
let seo: typeof import('../modules/seo/module.ts').seo;
let store: typeof import('../src/store.ts');
let files: typeof import('../src/files.ts');
let q: typeof import('../src/db.ts').q;
let bid = 0, canDraw = false;
const temp: string[] = [], made: [number, string][] = [];
before(async () => {
  q = (await startDb()).db.q;
  S = await import('../modules/seo/lib/store.ts');
  P = await import('../modules/seo/lib/preview.ts');
  B = await import('../modules/seo/lib/preview-build.ts');
  seo = (await import('../modules/seo/module.ts')).seo;
  store = await import('../src/store.ts');
  files = await import('../src/files.ts');
  canDraw = B.canBuild() && !!(await import('../src/chrome.ts')).chromePath();
});
after(async () => {
  B.keepCopies(bid, []); B.closeSite(`open:${bid}`);
  rmSync(dirname(B.workRoot(bid)), { recursive: true, force: true });
  for (const [b, id] of made) rmSync(files.pathIn(b, `seo/previews/${id}`), { recursive: true, force: true });
  try { rmdirSync(files.pathIn(bid, 'seo/previews')); rmdirSync(files.pathIn(bid, 'seo')); } catch { /* not there, or not empty */ }
  for (const d of temp) rmSync(d, { recursive: true, force: true });
  await stopDb();
});
beforeEach(async () => { await reset(); bid = await addBusiness('Acme'); });
const folder = (f: Record<string, string>) => {
  const d = mkdtempSync(join(tmpdir(), 'ff-pv-')); temp.push(d);
  for (const [p, t] of Object.entries(f)) { mkdirSync(dirname(join(d, p)), { recursive: true }); writeFileSync(join(d, p), t); }
  return d;
};
const site = (f: Record<string, string>) => {
  const d = folder(f), g = (...a: string[]) => execFileSync('git', a, { cwd: d });
  g('init', '-q'); g('add', '.'); g('-c', 'user.name=t', '-c', 'user.email=t@example.test', 'commit', '-q', '-m', 'x');
  return d;
};
const draft = async (dir: string, page: string, changes: any[]) => {
  await S.patchSite(bid, { url: '', source: 'folder', folder: dir, publish: 'live' });
  const id = await store.putItem(bid, { tool: 'seo', kind: 'fix', title: page, page, changes } as any);
  made.push([bid, id]);
  return id;
};
const item = async (id: string) => (await store.getItem(bid, id)) as any;

test('a draft may change the public part of the site only', () => {
  for (const f of ['api/fetch.js', 'src/pages/api/user.ts', 'app/api/pay/route.ts', 'src/app/pay/route.ts', 'netlify/functions/x.js', 'functions/x.ts', 'middleware.ts', 'src/middleware.ts', 'src/routes/pay/+server.ts',
    '.env', '.env.local', 'config/server.key', 'package.json', 'package-lock.json', '.github/workflows/deploy.yml', 'src/pages/login.astro', 'app/(dashboard)/page.tsx', 'src/app/admin/users/page.tsx', 'pages/account/index.tsx'])
    assert.notEqual(offLimits(f), '', f);
  for (const f of ['src/pages/index.astro', 'index.html', 'app/page.tsx', 'app/layout.tsx', 'src/content/blog/api-design.md', 'src/content/blog/admin-dashboard-ideas.md', 'src/pages/blog/admin-tips.astro', 'app/sitemap.ts', 'app/sitemap.xml/route.ts',
    'src/pages/robots.txt.ts', 'src/pages/rss.xml.js', 'public/robots.txt', 'astro.config.mjs', 'vercel.json', 'public/_redirects', 'src/layouts/Layout.astro', 'src/components/Dashboard.astro', 'src/data/site.json', 'web/src/pages/about.astro'])
    assert.equal(offLimits(f), '', f);
});

test('pictures belong to one exact draft', () => {
  const a = { page: '/', changes: [{ file: 'a', before: 'x', after: 'y' }] };
  assert.equal(draftKey(a), draftKey(structuredClone(a)));
  assert.notEqual(draftKey(a), draftKey({ ...a, changes: [{ file: 'a', before: 'x', after: 'z' }] }));
});

test('what Google shows is read from the page, and a change only Google sees isn’t a visible one', () => {
  const page = (t: string, d: string, body = '<p>Hi</p>') => `<html><head><title>${t}</title><meta content="${d}" name="description"><script type="application/ld+json">{"a":"${t}"}</script></head><body>${body}</body></html>`;
  assert.deepEqual(P.googleOf(page('Tom &amp; Co', 'It&#39;s here')), { title: 'Tom & Co', desc: 'It\'s here' });
  assert.equal(P.visible(page('A', 'b')), P.visible(page('C', 'd')));
  assert.notEqual(P.visible(page('A', 'b')), P.visible(page('A', 'b', '<p>Hello</p>')));
});

test('the local address serves the site’s pages and nothing outside it', async () => {
  const out = folder({ 'secret.txt': 'no', 'site/index.html': 'home', 'site/social.html': 'social', 'site/blog/index.html': 'blog', 'site/.env': 'no' }), dir = join(out, 'site');
  symlinkSync(join(out, 'secret.txt'), join(dir, 'link.txt'));
  for (const [p, f] of [['/', 'index.html'], ['/social', 'social.html'], ['/social?x=1', 'social.html'], ['/blog/', 'blog/index.html']]) assert.ok(B.fileAt(dir, p)?.endsWith(f), p);
  for (const p of ['/nope', '/../secret.txt', '/%2e%2e/secret.txt', '/.env', '/link.txt', '/%']) assert.equal(B.fileAt(dir, p), null, p);
  const port = await B.serveSite(bid, { kind: 'static', dir });
  assert.equal(await (await fetch(`http://localhost:${port}/social`)).text(), 'social');
  assert.equal((await fetch(`http://localhost:${port}/nope`)).status, 404);
  assert.equal(await B.serveSite(bid, { kind: 'static', dir }), port, 'started once');
  B.closeSite(dir);
  await assert.rejects(fetch(`http://localhost:${port}/social`));
});

test('a draft goes into the copy exactly, or says why it doesn’t fit', () => {
  const d = folder({ 'a.html': 'one two two' });
  B.applyDraft(d, [{ file: 'a.html', before: 'one', after: '$& 1' }, { file: 'new.html', create: true, after: 'new' }]);
  assert.equal(readFileSync(join(d, 'a.html'), 'utf8'), '$& 1 two two');
  assert.equal(readFileSync(join(d, 'new.html'), 'utf8'), 'new');
  assert.throws(() => B.applyDraft(d, [{ file: 'a.html', before: 'two', after: 'x' }]), /appears 2 times/);
  assert.throws(() => B.applyDraft(d, [{ file: 'a.html', before: 'gone', after: 'x' }]), /isn’t in a.html any more/);
  assert.throws(() => B.applyDraft(d, [{ file: '../b.html', create: true, after: 'x' }]), /isn’t a file in the site/);
});

test('a build can’t read the home folder, write outside its copy, or reach this computer', async (t) => {
  if (!B.canBuild()) return t.skip('needs macOS');
  const app = createServer((_q, r) => r.end('app')); await new Promise<void>((ok) => app.listen(0, '127.0.0.1', ok));
  t.after(() => { app.close(); app.closeAllConnections(); });   // closed even when the build fails, or the test run never ends
  const port = (app.address() as any).port, outside = join(homedir(), `.ff-lock-test-${process.pid}`);
  const b = `const fs=require('fs'),cp=require('child_process');(async()=>{const r={};const t=async(k,f)=>{try{await f();r[k]='reached'}catch{r[k]='blocked'}};
await t('home',()=>fs.readdirSync(${JSON.stringify(homedir())}));await t('write',()=>fs.writeFileSync(${JSON.stringify(outside)},'x'));
await t('app',()=>fetch('http://127.0.0.1:${port}/'));await t('run',()=>cp.execFileSync('/usr/bin/osascript',['-e','1']));r.keys=Object.keys(process.env).filter(k=>/FF_|DATABASE/.test(k)).length;
fs.mkdirSync('dist',{recursive:true});fs.writeFileSync('dist/index.html',JSON.stringify(r))})()`;
  const dir = site({ 'package.json': '{"name":"x","private":true,"scripts":{"build":"node b.js"}}', 'b.js': b });
  const base = await B.baseCopy(bid, dir);
  assert.deepEqual(JSON.parse(readFileSync(join(base.built.dir, 'index.html'), 'utf8')), { home: 'blocked', write: 'blocked', app: 'blocked', run: 'blocked', keys: 0 });
  assert.equal(existsSync(outside), false);
  assert.equal(existsSync(join(dir, 'dist')), false, 'the owner’s folder isn’t touched');
});

test('the close-up is cut around the first changes, never through the line above, and never off the page', () => {
  const box = (y: number, h: number, x = 320, w = 640) => ({ x, y, w, h });
  const one = P.closeUp('desktop', [box(600, 80)], 5000);
  assert.ok(one.y < 600 && one.y + one.h > 680 && one.x <= 320 && one.x + one.w >= 960, 'the change is inside');
  const snapped = P.closeUp('desktop', [box(600, 80)], 5000, [box(one.y - 30, 60)]);
  assert.equal(snapped.y, one.y - 44); assert.equal(snapped.h, one.h); assert.ok(snapped.y + snapped.h > 680);
  const far = P.closeUp('desktop', [box(600, 80), box(3000, 80)], 5000);
  assert.deepEqual(far, one, 'a change far below doesn’t make the picture longer');
  const tall = P.closeUp('desktop', [box(600, 3000)], 5000, [box(530, 60)]);
  assert.ok(tall.h <= 560 && tall.y < 600, 'a long change shows its start');
  for (const b of [box(0, 20, 0, 1280), box(4980, 20, 1100, 180)]) { const c = P.closeUp('desktop', [b], 5000); assert.ok(c.x >= 0 && c.y >= 0 && c.x + c.w <= 1280 && c.y + c.h <= 5000); }
  assert.deepEqual(P.closeUp('phone', [], 5000), { x: 0, y: 0, w: 390, h: 700 });
});

test('a new page has one picture, its words, and nothing from before', async (t) => {
  if (!canDraw) return t.skip('needs macOS and Chrome');
  const id = await draft(site({ 'index.html': '<h1>Hello</h1>' }), '/guide.html', [{ field: 'New page', create: true, file: 'guide.html', before: '', after: '<title>Guide</title><main><h1>The guide</h1><p>Read me first.</p></main>' }]);
  await P.runPreviews(bid, [id]);
  const p = (await item(id)).sitePreview;
  assert.equal(p.status, 'ready'); assert.equal(p.isNew, true); assert.equal(p.desktop.before, undefined); assert.ok(p.desktop.after && p.phone.after);
  assert.match(p.text, /The guide\s+Read me first\./); assert.equal(p.google.before, null); assert.equal(p.google.after.title, 'Guide');
});

test('before and after pictures, the page on this computer, and nothing changed in the site’s folder', async (t) => {
  if (!canDraw) return t.skip('needs macOS and Chrome');
  const dir = site({ 'index.html': '<title>A</title><h1>Hello</h1><p>Old words here</p>' });
  const id = await draft(dir, '/', [{ field: 'Text', file: 'index.html', before: 'Old words here', after: 'New words here, and more' }]);
  const r = await P.runPreviews(bid, [id]);
  const p = (await item(id)).sitePreview;
  assert.equal(r.ready, 1); assert.equal(p.status, 'ready'); assert.equal(p.mode, 'build'); assert.equal(p.google, null);
  assert.equal(p.marks, 2, 'the old words and the new ones are outlined');
  for (const v of ['desktop', 'phone']) for (const s of ['before', 'after', 'beforeFull', 'afterFull']) assert.ok(existsSync(files.pathIn(bid, `seo/previews/${id}/${v}-${s}.jpg`)), `${v} ${s}`);
  const { url }: any = await seo.routes!.openPreview(bid, { id });
  assert.match(url, /^http:\/\/localhost:46\d\d\/$/);
  assert.match(await (await fetch(url)).text(), /Nothing here is live/);
  assert.equal(readFileSync(join(dir, 'index.html'), 'utf8').includes('Old words'), true);
  assert.equal(execFileSync('git', ['status', '--porcelain'], { cwd: dir, encoding: 'utf8' }), '');
  assert.equal((await P.unpictured(bid)).length, 0);
  // Edited: those pictures are of another draft, so it's made again.
  await store.putItem(bid, { ...(await item(id)), changes: [{ field: 'Text', file: 'index.html', before: 'Old words here', after: 'Other' }] });
  assert.deepEqual((await P.unpictured(bid)).map((i) => i.id), [id]);
  assert.equal(await P.openPreview(bid, await item(id)), null, 'an old copy isn’t opened');
});

test('a change that stops the site from building is said before approving, and cleared once it’s fixed', async (t) => {
  if (!B.canBuild()) return t.skip('needs macOS');
  const dir = site({ 'package.json': '{"name":"x","private":true,"scripts":{"build":"node b.js"}}', 'title.txt': 'A',
    'b.js': `const fs=require('fs');const t=fs.readFileSync('title.txt','utf8');if(t==='bad'){console.error('Error: bad title');process.exit(1)}fs.mkdirSync('dist',{recursive:true});fs.writeFileSync('dist/index.html','<title>'+t+'</title><p>Hi</p>')` });
  const change = (after: string) => [{ field: 'Title', file: 'title.txt', before: 'A', after }];
  const id = await draft(dir, '/', change('bad'));
  await P.runPreviews(bid, [id]);
  let it = await item(id);
  assert.equal(it.sitePreview.status, 'broken'); assert.match(it.sitePreview.why, /bad title/); assert.match(it.warn, /doesn’t build/);
  await store.putItem(bid, { ...it, changes: change('B') });
  await P.runPreviews(bid, [id]);
  it = await item(id);
  assert.equal(it.sitePreview.status, 'same', 'only the title changed'); assert.equal(it.warn, null);
  assert.deepEqual(it.sitePreview.google, { before: { title: 'A', desc: '' }, after: { title: 'B', desc: '' } });
});

test('a site that can’t be built here: no pictures, the reason, and the draft can still be approved', async () => {
  const dir = site({ 'package.json': '{"name":"x","private":true,"scripts":{"build":"node b.js"}}', 'b.js': `console.error('Error: CMS_KEY is missing');process.exit(1)`, 'a.txt': 'old text' });
  const id = await draft(dir, '/', [{ field: 'Text', file: 'a.txt', before: 'old text', after: 'new text' }]);
  await P.runPreviews(bid, [id]);
  const it = await item(id);
  assert.equal(it.sitePreview.status, 'none'); assert.ok(it.sitePreview.why); assert.equal(it.status, 'ready'); assert.equal(it.warn, undefined);
});

test('drafts waiting from before get their pictures, once', async () => {
  const id = await draft(site({ 'index.html': 'x' }), '/', [{ file: 'index.html', before: 'x', after: 'y' }]);
  const due = async () => (await seo.plan!({ businesses: [await store.getBusinessRow(bid)] as any })).filter((d) => d.step === 'preview');
  const [d] = await due();
  assert.ok(d); assert.equal((await due())[0].key, d.key);
  await store.patchItem(bid, id, { sitePreview: { key: draftKey(await item(id)), status: 'none' } });
  assert.equal((await due()).length, 0);
  const r: any = await seo.routes!.makePreview(bid, { id });
  const [run] = await q(`SELECT step, input FROM runs WHERE id = $1`, [r.run]);
  assert.equal(run.step, 'preview'); assert.deepEqual(run.input.items, [id]);
});
