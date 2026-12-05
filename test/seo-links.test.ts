// Internal links (modules/seo/lib/crawl.ts, lib/link-rules.ts, SEO 1.5.0): links in a page's own text are told apart
// from the menu and footer, with their words; an internal-links change may only add a link. Pure: no database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parse } from '../modules/seo/lib/crawl.ts';
import { onlyAddsLinks } from '../modules/seo/lib/link-rules.ts';

const html = `<html><head><title>T</title></head><body>
<nav><a href="/pricing">Pricing</a><a href="/compare">Compare</a></nav>
<main><h1>Guide</h1><p>Read our <a href="/compare">comparison of habit apps</a> before you choose.</p><p><a href="https://other.example/x">elsewhere</a></p></main>
<footer><a href="/about">About</a></footer></body></html>`;

test('links in the page’s own text are told apart from the menu and footer', () => {
  const p = parse('https://site.example/guide', html);
  const body = p.anchors.filter((a) => a.body), menu = p.anchors.filter((a) => !a.body);
  assert.deepEqual(body, [{ to: '/compare', text: 'comparison of habit apps', body: true }]);
  assert.deepEqual(menu.map((a) => a.to).sort(), ['/about', '/pricing']);
});
test('an internal-links change keeps every word and adds a link', () => {
  assert.equal(onlyAddsLinks('Pick the app that fits your routine.', 'Pick the <a href="/best-habit-apps">habit app</a> that fits your routine.'.replace('habit app', 'app')), true);
  assert.equal(onlyAddsLinks('See our pricing.', 'See our [pricing](/pricing).'), true);
  assert.equal(onlyAddsLinks('See our pricing.', 'See our pricing. Also read <a href="/guide">the guide</a>.'), true);
  assert.equal(onlyAddsLinks('See our pricing.', 'Check the <a href="/pricing">plans</a>.'), false); // words changed
  assert.equal(onlyAddsLinks('See our pricing.', 'See our pricing!'), false); // no link added
});
