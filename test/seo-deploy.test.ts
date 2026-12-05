// Did the site deploy? (modules/seo/lib/deploy.ts, publish.ts; SEO 1.6.0) Pure: no database, no GitHub.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { siteChecks, type HostCheck } from '../modules/seo/lib/deploy.ts';
import { wantsOf } from '../modules/seo/lib/publish.ts';

const checks: HostCheck[] = [
  { context: 'Vercel – mehbooba', state: 'failure', description: 'Deployment was blocked', url: 'https://vercel.com/team/mehbooba/x' },
  { context: 'Pillar - pillar-backend', state: 'success', description: 'Success - api.pillarapp.site', url: 'https://railway.com/x' },
  { context: 'Vercel – pillar', state: 'success', description: 'Deployment has completed', url: 'https://vercel.com/team/pillar/y' },
];

test('a www site is judged by its own project, not another project on the same repo', () => {
  for (const url of ['https://www.pillarapp.site', 'https://pillarapp.site/', 'https://www.pillarapp.site/blog']) {
    assert.deepEqual(siteChecks(checks, url).map((c) => c.context), ['Vercel – pillar'], url);
  }
});
test('no project named like the site: every hosting verdict counts (the backend never does)', () => {
  assert.deepEqual(siteChecks(checks, 'https://example.com').map((c) => c.context), ['Vercel – mehbooba', 'Vercel – pillar']);
});

test('a change with words is checked by its new words', () => {
  assert.deepEqual(wantsOf({ before: '<p>Old text here</p>', after: '<p>Pillar helps you practise real conversations every day</p>' }), ['Pillar helps you practise real conversations every']);
});
test('a badge (a link and an image, no words) is checked by its new addresses', () => {
  const before = '<a href="https://newtool.site/item/x"><img src="https://newtool.site/badge.svg" alt="Featured on NewTool" /></a>\n</div>';
  const after = before.replace('\n</div>', '\n<a href="https://www.toolpilot.ai/" rel="noopener"><img src="https://www.toolpilot.ai/b.png?v=1&amp;w=2" alt="Featured on ToolPilot.ai" /></a>\n</div>');
  assert.deepEqual(wantsOf({ before, after }), ['https://www.toolpilot.ai/', 'https://www.toolpilot.ai/b.png?v=1&w=2']);
});
