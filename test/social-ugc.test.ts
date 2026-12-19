import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getStyle, kitFor, layout, styleGuide, pickClip, clipDescription } from '../modules/social/lib/styles.ts';
import { ugcFiles, ugcList } from '../modules/social/lib/ugc.ts';
import { memeFiles } from '../modules/social/lib/memes.ts';
import { planOf } from '../modules/social/lib/plan.ts';
import { social } from '../modules/social/module.ts';

test('UGC index loads 49 R2-hosted clips without leaking into memes', () => {
  const ugc = ugcFiles();
  assert.equal(ugc.length, 49);
  assert.ok(ugc.includes('normal/01-normal-hook.mp4'));
  assert.ok(ugc.includes('walking/23-walking-hook.mp4'));
  const memes = new Set(memeFiles());
  for (const f of ugc) assert.equal(memes.has(f), false);
  const list = ugcList();
  assert.match(list, /- normal:/);
  assert.match(list, /- surprised:/);
  assert.match(list, /- walking:/);
});

test('ugc-hook-reel style supports all Reel purposes and isolates UGC guide from memes', async () => {
  const style = getStyle('ugc-hook-reel');
  assert.ok(style);
  assert.equal(style.maker, 'ugc-clip');
  assert.equal(style.kind, 'reel');
  for (const p of ['entertain', 'connect', 'teach', 'show', 'prove', 'sell'] as const) {
    assert.ok(style.purposes.includes(p), `expected ugc-hook-reel to support ${p}`);
  }
  // The guide is the contract only: the clip is picked by FlashForward and shown as frames, never listed.
  const guide = await styleGuide('ugc-hook-reel');
  assert.ok(guide.includes('"hook"') && guide.includes("Don't write `clip`"));
  assert.equal(guide.includes('walking/23-walking-hook.mp4'), false);
});

test('a clip is picked at random, skipping recent ones, with what it shows', () => {
  const all = ugcFiles();
  const avoid = all.slice(0, all.length - 1);
  assert.equal(pickClip('ugc-clip', avoid), all.at(-1), 'the only one not used lately');
  assert.ok(all.includes(pickClip('ugc-clip', all)), 'every one used lately: any of them');
  assert.ok(memeFiles().includes(pickClip('clip')));
  assert.equal(pickClip('page'), '');
  assert.ok(clipDescription('ugc-clip', 'normal/01-normal-hook.mp4').length > 10);
});

test('ugc-hook-reel renders plain white text over scrim in previews and transparent overlay for Reels', async () => {
  const style = getStyle('ugc-hook-reel')!;
  if (!style.usable) return;
  const kit = kitFor('Test Brand', planOf({}), 'testbrand', [], 'sell');
  const sample = { hook: 'Stop scrolling if you write captions manually', sub: 'Try this workflow.', clip: '', ending: { line: 'Done.', cta: 'Try it' } };
  const preview = await layout(style, sample, kit);
  assert.equal(preview.length, 2);
  assert.equal(preview[0].includes('background:transparent'), false);
  assert.equal(preview[0].includes('rgba(14,17,23'), false);
  assert.ok(preview[0].includes('text-shadow:'));

  const overlay = await layout(style, { ...sample, clip: 'normal/01-normal-hook.mp4' }, { ...kit, overlay: true });
  assert.equal(overlay.length, 2);
  assert.equal(overlay[0].includes('background:transparent'), true);
  assert.equal(overlay[0].includes('rgba(14,17,23'), false);
  assert.ok(overlay[0].includes('text-shadow:'));

  // Timed 2-beat payoff adds a second overlay screen before the ending.
  const twoBeat = await layout(style, { hook: 'Setup line', payoff: 'Twist payoff', clip: 'normal/15-normal-hook.mp4', ending: { line: 'Done.', cta: 'Try it' } }, { ...kit, overlay: true });
  assert.equal(twoBeat.length, 3);
  assert.ok(twoBeat[0].includes('Setup line'));
  assert.ok(twoBeat[1].includes('Twist payoff'));
  assert.equal(twoBeat[1].includes('background:transparent'), true);

  // Clip list rotation & exclusion avoids repeating recently used clips.
  const filtered = ugcList({ exclude: ['normal/01-normal-hook.mp4', 'surprised/01-surprised-hook.mp4'], seed: 'slot-42' });
  assert.equal(filtered.includes('normal/01-normal-hook.mp4'), false);
  assert.equal(filtered.includes('surprised/01-surprised-hook.mp4'), false);
  assert.ok(filtered.includes('throws both arms up cheering'), 'what happens in each clip');
});

test('social followUp prompt lists ugc-hook-reel and REMAKE action documents keeping style', () => {
  assert.ok(social.followUp?.actions.includes('"style"'));
  assert.ok(social.followUp?.actions.includes('keep the current style id'));
});
