import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseIgAudio, audioConfigFor } from '../modules/social/lib/audio.ts';
import { parseStyleSpec, suggestIdeasPrompt } from '../modules/social/lib/making.ts';
import { social } from '../modules/social/module.ts';
import { planOf, mergePlan } from '../modules/social/lib/plan.ts';
import { clampTextScale, clipCatalogFor, getStyle, kitFor, layout } from '../modules/social/lib/styles.ts';

test('parseIgAudio requires audio_id and download_url and formats audio_configuration', () => {
  assert.equal(parseIgAudio({ audio_id: '123', title: 'No DL' }), null);
  const track = parseIgAudio({
    audio_id: '1579921342191993',
    title: 'Motive (Instrumental)',
    display_artist: 'Giulio Cercato',
    duration_in_ms: 189100,
    download_url: 'https://scontent.example/track.mp3',
  }, 'upbeat');
  assert.ok(track);
  assert.equal(track.mood, 'upbeat');
  assert.equal(
    audioConfigFor({ ...track, audio_volume: 80, video_volume: 0 }),
    '{"audio_id":"1579921342191993","audio_volume":80,"video_volume":0}',
  );
  assert.equal(audioConfigFor(null), undefined);
});

test('parseStyleSpec validates Auto, @reel, @post, and usable style ids', () => {
  assert.equal(parseStyleSpec(''), '');
  assert.equal(parseStyleSpec('@reel'), '@reel');
  assert.equal(parseStyleSpec('@post'), '@post');
  assert.equal(parseStyleSpec('ugc-hook-reel'), 'ugc-hook-reel');
  assert.throws(() => parseStyleSpec('nonexistent-style-xyz'));
});

test('planOf and mergePlan handle optional reelsTarget bounds cleanly', () => {
  assert.equal(planOf({}).reelsTarget, null);
  assert.equal(planOf({ social: { perWeek: 5, reelsTarget: 2 } }).reelsTarget, 2);
  assert.equal(planOf({ social: { perWeek: 3, reelsTarget: 9 } }).reelsTarget, 3);
  assert.equal(mergePlan({ social: { perWeek: 5 } }, { reelsTarget: 2 }).reelsTarget, 2);
  assert.equal(mergePlan({ social: { perWeek: 5, reelsTarget: 2 } }, { reelsTarget: null }).reelsTarget, null);
});

test('clipCatalogFor lists UGC and meme clips with mood and url metadata', () => {
  const ugc = clipCatalogFor('ugc-clip');
  assert.ok(ugc.length >= 40);
  assert.ok(ugc[0].file && ugc[0].mood);
  assert.deepEqual(clipCatalogFor('other'), []);
});

test('social module registers suggest_ideas step, write_post, and create route', async () => {
  assert.ok(social.steps.suggest_ideas);
  assert.equal(social.steps.suggest_ideas.manual, true);
  assert.ok(social.steps.write_post);
  assert.equal(typeof social.routes?.create, 'function');
  await assert.rejects(() => social.routes!.create(6, {}), /Pick what the post is for/);
  const prompt = suggestIdeasPrompt('Brief', [], 'entertain', '@reel', 'weekend offer', 'Mon Dec 7 2026');
  assert.ok(prompt.includes('weekend offer'));
  assert.ok(prompt.includes('Reel'));
});

test('clampTextScale and layout scale slide font sizes proportionally without mutating layout size', async () => {
  assert.equal(clampTextScale(undefined), 1);
  assert.equal(clampTextScale(0.4), 0.75);
  assert.equal(clampTextScale(2.5), 1.5);
  assert.equal(clampTextScale(1.25), 1.25);

  const style = getStyle('list');
  assert.ok(style);
  const plan = planOf({});
  const content = { hook: 'Three quick tips', points: ['First point', 'Second point'] };
  const baseHtml = await layout(style!, content, kitFor('Acme', plan, 'acme', [], ''));
  const scaledHtml = await layout(style!, content, kitFor('Acme', plan, 'acme', [], '', 1.25));
  assert.match(baseHtml[0], /width:1080px;height:1350px/);
  assert.match(scaledHtml[0], /width:1080px;height:1350px/);
  assert.match(baseHtml[0], /font-size:102px/);
  assert.match(scaledHtml[0], /font-size:127\.5px/);
});

test('mixReelAudio mixes a track into an existing MP4 without losing the video or audio stream', async () => {
  const { execFileSync } = await import('node:child_process');
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { pathIn } = await import('../src/files.ts');
  const { mixReelAudio, probe } = await import('../modules/social/lib/reel.ts');

  const tmp = mkdtempSync(join(tmpdir(), 'ff-mix-'));
  const bid = 999998;
  try {
    const srcRel = 'social/posts/test-mix/dry.mp4';
    const outRel = 'social/posts/test-mix/mixed.mp4';
    const trackPath = join(tmp, 'track.m4a');
    const srcPath = pathIn(bid, srcRel);
    const outPath = pathIn(bid, outRel);
    const { mkdirSync } = await import('node:fs');
    mkdirSync(pathIn(bid, 'social/posts/test-mix'), { recursive: true });
    // Generate 3s black video + 200Hz quiet clip audio, and 5s 440Hz loud music track.
    execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=black:s=320x568:r=30:d=3', '-f', 'lavfi', '-i', 'sine=frequency=200:sample_rate=48000:duration=3', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ac', '2', srcPath]);
    execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=5', '-c:a', 'aac', '-ac', '2', trackPath]);

    await mixReelAudio(bid, srcRel, outRel, { trackPath, audioVolume: 80, videoVolume: 50 });
    const info = await probe(outPath);
    assert.equal(info.audio, true);
    assert.ok(info.seconds >= 2.8 && info.seconds <= 3.2);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
    rmSync(pathIn(bid, ''), { recursive: true, force: true });
  }
});

test('tweet/page-post place logo in left avatar without duplicate top-right mark, and brandMark drops white chip', async () => {
  const plan = planOf({});
  const kit = { ...kitFor('mehbooba.chat', plan, 'mehbooba', [], ''), logo: 'brand-logo.png', logoSolid: true };

  for (const id of ['tweet', 'tweet-reaction-reel', 'page-post'] as const) {
    const s = getStyle(id)!;
    const sample = id === 'tweet-reaction-reel' ? { ...s.sample, clip: 'shock/example.gif' } : s.sample;
    const html = await layout(s, sample, kit);
    assert.match(html[0], /class="av[^"]*"[\s\S]*brand-logo\.png/, `${id} uses logo in left avatar`);
    assert.doesNotMatch(html[0], /class="ff-mark"/, `${id} skips duplicate top-right mark`);
  }

  const list = getStyle('list')!;
  const listHtml = await layout(list, list.sample, kit);
  assert.match(listHtml[0], /class="ff-mark"[\s\S]*brand-logo\.png/);
  assert.doesNotMatch(listHtml[0], /class="ff-mark"[\s\S]*background:#fff/, 'top-right brandMark has no white chip');

  const { cutLightBackground } = await import('../modules/social/lib/logo.ts');
  const w = 20, h = 20, px = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const corner = (x < 2 || x >= 18) && (y < 2 || y >= 18);
    if (!corner) px.set([40, 10, 10, 255], (y * w + x) * 4);
  }
  assert.deepEqual(cutLightBackground(px, w, h), { cut: false, solid: true });
});

test('wall follows brand display font, pov uses meme stack, and slidePage includes italic & mono @font-face', async () => {
  const serifPlan = planOf({ social: { brand: { font: 'serif' } } });
  const serifKit = kitFor('Brand', serifPlan, 'brand', [], '');
  const wallHtml = await layout(getStyle('wall')!, getStyle('wall')!.sample, serifKit);
  assert.match(wallHtml[0], /--display:'Instrument Serif'/);
  assert.match(wallHtml[0], /\.t\{font-family:var\(--display\);font-weight:400/);
  assert.match(wallHtml[0], /JetBrains Mono/);

  const povHtml = await layout(getStyle('pov')!, getStyle('pov')!.sample, serifKit);
  assert.match(povHtml[0], /Impact/);

  const { slidePage } = await import('../src/media.ts');
  const page = slidePage('<div>hi</div>');
  assert.match(page, /font-family:'Instrument Serif'[^}]*font-style:italic/);
  assert.match(page, /font-family:'JetBrains Mono'/);

  const { endSlide } = await import('../modules/social/styles/kit.ts');
  const endHtml = endSlide({ ...serifKit, logo: 'brand-logo.png', logoSolid: true }, { line: 'Come say hi' }, 'card');
  assert.match(endHtml, /<img src="brand-logo\.png"[^>]*border-radius/);
  assert.doesNotMatch(endHtml, /display:inline-flex[^"]*background:#fff/);
});
