// The music for Reels (modules/social/lib/reel.ts): the owner's own tracks first, else the linked CC0 library
// (modules/social/music/index.json, built by scripts/music-index.ts), picked by the post's mood. Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { linkedMusic, moodOfWords } from '../modules/social/lib/reel.ts';

test('the linked library: CC0 tracks, each with one of the moods Flash asks for', () => {
  const all = linkedMusic();
  assert.ok(all.length >= 50, `${all.length} tracks`);
  const moods = new Set(all.map((t) => t.mood));
  assert.deepEqual([...moods].sort(), ['chill', 'epic', 'festive', 'funny', 'upbeat', 'warm']);
  assert.ok(all.every((t) => t.url.startsWith('https://raw.githubusercontent.com/swayam1998/CC0-1.0-Music/') && (t.size ?? 0) <= 12_000_000));
});

test('the words Flash writes become a mood, by whole words', () => {
  assert.equal(moodOfWords('funny'), 'funny', 'not "upbeat" because "funny" starts with "fun"');
  assert.equal(moodOfWords('Energetic'), 'upbeat');
  assert.equal(moodOfWords('calm lofi'), 'chill');
  assert.equal(moodOfWords('heartfelt'), 'warm');
  assert.equal(moodOfWords('Diwali'), 'festive');
  assert.equal(moodOfWords('something else'), '');
});
