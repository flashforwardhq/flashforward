// The site's stage (modules/seo/lib/stage.ts, SEO 1.5.0): a new site builds pages, an established one improves what it
// has; the owner's new-pages setting wins over the stage's. Pure: no database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { siteStage, stageAdvice } from '../modules/seo/lib/stage.ts';

test('few pages or little Search Console data: starting, 10 new pages a month', () => {
  const a = siteStage({ pages: 4, impressions28: null, ownerNewPages: null });
  assert.equal(a.stage, 'starting'); assert.equal(a.newPages, 10); assert.equal(a.newTargets, 10); assert.equal(a.activeCap, 40); assert.equal(a.newPagesFrom, 'stage');
  assert.equal(siteStage({ pages: 40, impressions28: 300, ownerNewPages: null }).stage, 'starting');
  assert.match(stageAdvice(a), /never a rule/);
});
test('in between: growing, 6 new pages, 8 new targets', () => {
  const g = siteStage({ pages: 30, impressions28: 4000, ownerNewPages: null });
  assert.equal(g.stage, 'growing'); assert.equal(g.newPages, 6); assert.equal(g.newTargets, 8);
});
test('many pages and steady searches: established, 6 new pages, mostly improving', () => {
  const e = siteStage({ pages: 130, impressions28: 28302, ownerNewPages: null });
  assert.equal(e.stage, 'established'); assert.equal(e.newPages, 6); assert.equal(e.activeCap, 50);
  assert.match(stageAdvice(e), /real gap/);
});
test('new targets a month are never fewer than new pages (each new page is for one search)', () => {
  for (const pages of [4, 30, 130]) { const x = siteStage({ pages, impressions28: 28000, ownerNewPages: null }); assert.ok(x.newTargets >= x.newPages); }
});
test('the owner’s setting wins', () => {
  const e = siteStage({ pages: 130, impressions28: 28302, ownerNewPages: 3 });
  assert.equal(e.newPages, 3); assert.equal(e.newPagesFrom, 'owner');
  assert.equal(siteStage({ pages: 3, impressions28: 0, ownerNewPages: 0 }).newPages, 0);
});
