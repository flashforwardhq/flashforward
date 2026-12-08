// The page scripts debug Chrome runs to read Google, AI Mode and ChatGPT (modules/seo/lib/engines.ts) are strings
// inside a template literal, so a `\n` or `\b` written once instead of twice turns into a real newline or backspace
// and the script no longer parses. Chrome then returns nothing, which reads as "no results, no AI Overview" (SEO
// 1.2.0: that happened from 5 Dec to 6 Dec). These checks compile every script and run Google's on an empty page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { ENGINES } from '../modules/seo/lib/engines.ts';

const scripts = Object.entries(ENGINES).flatMap(([engine, def]) =>
  Object.entries(def).filter(([, v]) => typeof v === 'string' && /=>/.test(v)).map(([name, v]) => [`${engine}.${name}`, v as string]));

test('every engine page script parses', () => {
  assert.ok(scripts.length >= 3);
  for (const [name, src] of scripts) assert.doesNotThrow(() => new vm.Script(src), `${name} doesn’t parse`);
});

test('Google’s reader runs on an empty page and returns its shape', () => {
  const none = () => [];
  const document = { querySelectorAll: none, querySelector: () => null, body: { innerText: '' }, title: '' };
  const out = JSON.parse(vm.runInNewContext(ENGINES.google.read, { document, location: { href: 'https://www.google.com/search?q=x' } }));
  assert.deepEqual(out, { results: [], ai: null, paa: [] });
});
