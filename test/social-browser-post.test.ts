import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTargets, resolvePublishPlan } from '../modules/social/lib/browser-post.ts';

test('normalizeTargets keeps valid unique destinations in canonical order', () => {
  assert.deepEqual(normalizeTargets(['x', 'instagram', 'x', 'linkedin', 123]), ['instagram', 'x']);
  assert.deepEqual(normalizeTargets(null), []);
  assert.deepEqual(normalizeTargets([]), []);
});

test('resolvePublishPlan prefers browser for Instagram when selected, else falls back to Instagram API', () => {
  const igSelected = resolvePublishPlan({ targets: ['instagram'] }, true);
  assert.equal(igSelected.useBrowserInstagram, true);
  assert.equal(igSelected.apiNeeded, false);
  assert.deepEqual(igSelected.browserTargets, ['instagram']);

  const bothSelected = resolvePublishPlan({ targets: ['instagram', 'x'] }, true);
  assert.equal(bothSelected.useBrowserInstagram, true);
  assert.equal(bothSelected.apiNeeded, false);
  assert.deepEqual(bothSelected.browserTargets, ['instagram', 'x']);

  const xOnlyWithApi = resolvePublishPlan({ targets: ['x'] }, true);
  assert.equal(xOnlyWithApi.useBrowserInstagram, false);
  assert.equal(xOnlyWithApi.apiNeeded, true);
  assert.deepEqual(xOnlyWithApi.browserTargets, ['x']);

  const noTargetsWithApi = resolvePublishPlan({ targets: [] }, true);
  assert.equal(noTargetsWithApi.useBrowserInstagram, false);
  assert.equal(noTargetsWithApi.apiNeeded, true);
  assert.deepEqual(noTargetsWithApi.browserTargets, []);
});

test('resolvePublishPlan skips already-posted destinations on retry', () => {
  const partialBrowser = resolvePublishPlan(
    { targets: ['instagram', 'x'], postedTargets: { instagram: { ok: true, method: 'browser' } } },
    true,
  );
  assert.equal(partialBrowser.apiNeeded, false);
  assert.deepEqual(partialBrowser.browserTargets, ['x']);

  const partialApiPlusX = resolvePublishPlan(
    { targets: ['x'], ig: { media: 'ig-123' }, postedTargets: { instagram: { ok: true, method: 'api' } } },
    true,
  );
  assert.equal(partialApiPlusX.apiNeeded, false);
  assert.deepEqual(partialApiPlusX.browserTargets, ['x']);
});
