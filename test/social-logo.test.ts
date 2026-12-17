// The business's logo on posts (modules/social/lib/logo.ts, styles/kit.ts brandMark): found on the website, kept
// when the owner chose one, light or dark, and drawn on the first slide and the ending. Run: npm test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { rmSync } from 'node:fs';
import { startDb, stopDb, reset, addBusiness } from './helpers.ts';

let L: typeof import('../modules/social/lib/logo.ts');
let S: typeof import('../modules/social/lib/styles.ts');
let K: typeof import('../modules/social/styles/kit.ts');
let planOf: typeof import('../modules/social/lib/plan.ts').planOf;
let social: import('../src/tools/types.ts').Tool;
let q: typeof import('../src/db.ts').q;
let BUSINESSES = '';
// File tests use a business id no real business has, and remove its folder after (business files have no test folder).
const FAKE = 990_123;

before(async () => {
  const app = await startDb();
  q = app.db.q;
  L = await import('../modules/social/lib/logo.ts');
  S = await import('../modules/social/lib/styles.ts');
  K = await import('../modules/social/styles/kit.ts');
  planOf = (await import('../modules/social/lib/plan.ts')).planOf;
  social = (await import('../modules/social/module.ts')).social;
  BUSINESSES = (await import('../src/files.ts')).BUSINESSES;
  console.error = () => {};
  console.log = () => {};
});
after(async () => { rmSync(`${BUSINESSES}/${FAKE}`, { recursive: true, force: true }); await stopDb(); });

/** A small RGBA PNG: one colour, or a colour per pixel. */
function png(w: number, h: number, rgba: [number, number, number, number] | ((x: number, y: number) => number[])) {
  const at = typeof rgba === 'function' ? rgba : () => rgba;
  const crc = (b: Buffer) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
  const chunk = (t: string, d: Buffer) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  const rows = Array.from({ length: h }, (_, y) => Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: w }, (_, x) => at(x, y)).flat())]));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
}

test('finds the logo: structured data first, then a picture marked as the logo, an inline SVG, then app icons', () => {
  const html = `<html><head>
    <link rel="icon" href="/favicon.ico"><link rel="apple-touch-icon" sizes="180x180" href="/apple.png">
    <script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization","logo":{"@type":"ImageObject","url":"/brand/logo-ld.png"}}</script>
    </head><body><header><a href="/"><img class="header__logo" src="//cdn.shop.com/logo.png?v=1&amp;width=400" alt="Shop"></a>
    <a href="/" class="home"><svg width="74" height="24" viewBox="0 0 74 24"><path fill="currentColor" d="M0 0h74v24H0z M10 10h5v5h-5z M20 10h5v5h-5z"/></svg></a></header>
    <footer><img src="/img/visa-logo.png"></footer></body></html>`;
  const c = L.logoCandidates(html, 'https://shop.com/');
  assert.equal(c[0], 'https://shop.com/brand/logo-ld.png');
  assert.equal(c[1], 'https://cdn.shop.com/logo.png?v=1&width=400');
  assert.match(c[2], /^data:image\/svg\+xml;base64,/);
  const svg = Buffer.from(c[2].slice(26), 'base64').toString();
  assert.match(svg, /xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.doesNotMatch(svg, /currentColor/);
  assert.equal(c[3], 'https://shop.com/apple.png');
  assert.ok(!c.some((u) => /visa|favicon/.test(u)), c.join('\n'));
});

test('light or dark: a white logo gets a dark chip, any other a white one', () => {
  assert.equal(L.toneOf(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><path fill="#FFFFFF" d="M0 0h9v9z"/></svg>')), 'light');
  assert.equal(L.toneOf(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0h9v9z"/></svg>')), 'dark');
  assert.equal(L.toneOf(png(40, 20, [255, 255, 255, 255]).subarray(0, 0)), 'dark'); // not a picture: dark
  const white = png(200, 80, [250, 250, 250, 255]);
  // A logo with no see-through pixels has its own background: fine on white.
  assert.equal(L.toneOf(white), 'dark');
  const clear = png(200, 80, [255, 255, 255, 0]); // all see-through: nothing to read, so its name decides
  assert.equal(L.toneOf(clear, 'https://x.com/logo-white.png'), 'light');
  // White letters on a see-through background (the Chaayos case), and dark letters the same way:
  const ink = (c: number) => png(200, 80, (x, y) => (x % 4 < 2 && y % 3 === 0 ? [c, c, c, 255] : [0, 0, 0, 0]));
  assert.equal(L.toneOf(ink(255)), 'light');
  assert.equal(L.toneOf(ink(20)), 'dark');
});

test('kept and removed: the owner’s logo is never replaced by one Flash finds', async () => {
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="#123"/></svg>');
  const l = L.saveLogo(FAKE, svg, 'Uploaded by you', 'you');
  assert.equal(l.file, 'library/brand-logo.svg');
  assert.equal(L.logoOf(FAKE)?.from, 'you');
  assert.ok(L.ownersChoice(FAKE));
  // collectLogo returns the owner's logo without touching the network.
  assert.equal((await L.collectLogo(FAKE, 'https://example.invalid'))?.file, 'library/brand-logo.svg');
  L.removeLogo(FAKE);
  assert.equal(L.logoOf(FAKE), null);
  assert.ok(L.ownersChoice(FAKE), 'removing is the owner’s choice too');
  L.forgetLogoChoice(FAKE);
  assert.ok(!L.ownersChoice(FAKE));
});

test('the brand mark: the logo on the first slide and the ending; the name when there is no logo; never on a creator clip', async () => {
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="#123"/></svg>');
  L.saveLogo(FAKE, svg, 'Uploaded by you', 'you');
  const p = planOf({});
  const { kit, assets } = S.withLogo(FAKE, S.kitFor('Chai Co', p, 'chaico', [], 'sell'));
  assert.equal(kit.logo, 'brand-logo.svg');
  assert.deepEqual(assets, ['library/brand-logo.svg']);
  const list = S.getStyle('list')!;
  const html = await S.layout(list, list.sample, kit);
  assert.match(html[0], /class="ff-mark"[\s\S]*brand-logo\.svg/);
  assert.doesNotMatch(html[0], /ff-mark[^]*background:#fff/, 'no white box behind the top-right logo');
  assert.doesNotMatch(html[1], /ff-mark/, 'only the first slide');
  assert.match(html.at(-1)!, /class="elg"[\s\S]*brand-logo\.svg/, 'the ending shows the logo');
  // Tweet and Page post put the logo in their left avatar instead of adding a duplicate top-right mark.
  const tweet = S.getStyle('tweet')!;
  const tweetHtml = await S.layout(tweet, tweet.sample, kit);
  assert.match(tweetHtml[0], /class="av[^"]*"[\s\S]*brand-logo\.svg/);
  assert.doesNotMatch(tweetHtml[0], /ff-mark/, 'no duplicate top-right mark when avatar shows the logo');
  // pov opts out (its headline fills the top); a UGC clip stays a creator's clip.
  const pov = S.getStyle('pov')!;
  assert.equal(pov.mark, false);
  assert.equal(S.getStyle('ugc-hook-reel')!.mark, false);
  // No logo: the name, unless the slide already shows it.
  const plain = S.kitFor('Chai Co', p, 'chaico', [], '');
  assert.match(K.brandMark(plain, false, '<div>hello</div>'), /Chai Co/);
  assert.equal(K.brandMark(plain, false, '<div>Chai Co</div>'), '');
  L.removeLogo(FAKE);
});

test('plan: Flash looks for the logo once a business has a website and no logo', async () => {
  await reset();
  const bid = await addBusiness('Shop', { social: { perWeek: 7 } });
  await q(`UPDATE businesses SET site = 'shop.example' WHERE id = $1`, [bid]);
  await q(`INSERT INTO facts (business_id, section, text, src, guess, position) VALUES ($1, 'about', 'Sells tea', 'you', false, 0)`, [bid]);
  const rows = await q('SELECT id, name, settings, site FROM businesses WHERE id = $1', [bid]);
  const due = await social.plan!({ businesses: rows.map((r: any) => ({ ...r, id: Number(r.id) })) } as any);
  assert.ok(due.some((d) => d.step === 'logo' && d.business === bid), due.map((d) => d.step).join(','));
});

test('a flat white background around a logo is cut out; white inside the logo and app icons are kept', async () => {
  const { cutLightBackground } = await import('../modules/social/lib/logo.ts');
  // 20×20: white all round, a red square in the middle with a white dot inside it.
  const w = 20, h = 20, px = Buffer.alloc(w * h * 4, 255);
  const set = (x: number, y: number, c: number[]) => px.set([...c, 255], (y * w + x) * 4);
  for (let y = 5; y < 15; y++) for (let x = 5; x < 15; x++) set(x, y, [200, 20, 20]);
  set(10, 10, [255, 255, 255]);
  assert.deepEqual(cutLightBackground(px, w, h), { cut: true, solid: false });
  assert.equal(px[3], 0, 'the corner is see-through');
  assert.equal(px[(10 * w + 10) * 4 + 3], 255, 'the white dot inside the logo stays');
  assert.equal(px[(7 * w + 7) * 4 + 3], 255, 'the logo itself stays');
  // An app icon: a dark background to the edge. Not cut, and marked solid (shown with rounded corners).
  const icon = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) icon.set([40, 10, 10, 255], i * 4);
  assert.deepEqual(cutLightBackground(icon, w, h), { cut: false, solid: true });
  // An app icon with pre-rounded transparent corners (~15% clear) and a solid center is still marked solid.
  const rounded = png(20, 20, (x, y) => ((x < 2 || x >= 18) && (y < 2 || y >= 18) ? [0, 0, 0, 0] : [40, 10, 10, 255]));
  assert.deepEqual(cutLightBackground(rounded, 20, 20), { cut: false, solid: true });
  // Already see-through: left alone.
  assert.deepEqual(cutLightBackground(Buffer.alloc(w * h * 4), w, h), { cut: false, solid: false });
});

test('endSlide shows the logo bare without a white chip (dark chip only for white logos on light cards)', async () => {
  const kit = { ...S.kitFor('Chai Co', planOf({}), 'chaico', [], 'sell'), logo: 'brand-logo.png', logoSolid: true };
  const reel = K.endSlide(kit, { line: 'Come say hi' }, 'brand', K.REEL_H);
  assert.match(reel, /<img src="brand-logo.png"[^>]*border-radius/);
  assert.doesNotMatch(reel, /display:inline-flex[^"]*background:#fff/);
  const postCard = K.endSlide(kit, { line: 'Come say hi' }, 'card');
  assert.match(postCard, /<img src="brand-logo.png"[^>]*border-radius/);
  assert.doesNotMatch(postCard, /display:inline-flex[^"]*background:#fff/);
  const lightLogoCard = K.endSlide({ ...kit, logoSolid: false, logoTone: 'light' }, { line: 'Come say hi' }, 'card');
  assert.match(lightLogoCard, /display:inline-flex[^"]*background:#0F1419/);
});
