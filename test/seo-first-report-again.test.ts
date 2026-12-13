// The first report written again (SEO 1.16.5, the owner's call 2026-12-12): after the first one ran on thin Google
// data, a new report from the fuller data. The first report stays; the Game plan keeps every task, its order and its
// times, and gets only tasks it doesn't have. On a throwaway database; no file is written (a stand-in writer).
// Run: npm test
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startDb, stopDb, reset, addBusiness } from './helpers.ts';

let db: typeof import('../src/db.ts');
let S: typeof import('../modules/seo/lib/store.ts');
let fr: typeof import('../modules/seo/lib/first-report.ts');
let bid = 0;

before(async () => {
  await startDb();
  db = await import('../src/db.ts');
  S = await import('../modules/seo/lib/store.ts');
  fr = await import('../modules/seo/lib/first-report.ts');
});
after(stopDb);
beforeEach(async () => { await reset(); bid = await addBusiness('Pillar'); });

const task = async (title: string, status: string, position: number, check = '') =>
  Number((await db.q(`INSERT INTO seo_tasks (business_id, title, why, status, position, check_id, run_at, found_by)
    VALUES ($1, $2, 'x', $3, $4, $5, $6, 'audit') RETURNING id`, [bid, title, status, position, check, status === 'noted' ? null : '2026-12-20T09:00:00Z']))[0].id);

function ctx(input: Record<string, unknown>, answer: (prompt: string) => string) {
  const seen: { prompt?: string } = {};
  const c: any = {
    business: bid, run: null, input, signal: new AbortController().signal, progress: () => {}, log: () => {},
    async think(o: any) { seen.prompt = o.prompt; const text = answer(o.prompt); o.onEvent?.({ t: 'text', text }); return { ok: true, text }; },
  };
  return { c, seen };
}

test('written again: a new report, the Game plan keeps its tasks and gets only new ones', async () => {
  const at = '2026-12-12T10:59:00.000Z';
  await S.patchSite(bid, { url: 'https://pillar.example', first_report_at: at });
  const fix = await task('Fix the page titles', 'todo', 0, 'audit:titles');
  const mine = await task('Connect Search Console', 'you', 1);
  const noted = await task('Answer “what is AEO” on the guide', 'noted', 0);
  const before = await db.q(`SELECT id, position, run_at FROM seo_tasks WHERE business_id = $1 AND status <> 'noted' ORDER BY id`, [bid]);
  const wrote: any[] = [];
  const { c, seen } = ctx({ again: true }, () => [
    `KEEP {"id": ${noted}, "order": 1, "why": "Google's AI answers name rivals for it"}`,
    'TASK {"order": 2, "title": "fix the page titles", "why": "dup", "who": "flash", "kind": "fix", "impact": "high"}',
    'TASK {"order": 3, "title": "Add a comparison page", "why": "Rivals rank with one", "who": "flash", "kind": "page", "impact": "medium", "pages": ["/compare"]}',
    'REPORT_START', 'With all 10 searches read, the site ranks for none of them yet.', 'REPORT_END',
    'SUMMARY {"text": "Fuller data: start with the comparison page."}',
  ].join('\n'));
  const r: any = await fr.runFirstReport(c, { write: async (_b, d) => { wrote.push(d); return 1 as any; } });

  assert.match(seen.prompt!, /Written again/);
  assert.match(seen.prompt!, /Fix the page titles/, 'the model sees the Game plan as it stands');
  assert.equal(wrote.length, 1);
  assert.match(wrote[0].title, /^The first report, written again, /);
  assert.match(wrote[0].path, /^seo\/reports\/first-report-again-/, 'its own file: the first report stays as it was');
  assert.equal(r.output.added, 2, 'the kept noted task and the comparison page');

  const now = await db.q(`SELECT id, title, status, position, run_at FROM seo_tasks WHERE business_id = $1 ORDER BY position, id`, [bid]);
  assert.equal(now.filter((t: any) => /page titles/i.test(t.title)).length, 1, 'a task already on the plan isn’t added twice');
  for (const b of before) {
    const t = now.find((x: any) => x.id === b.id);
    assert.equal(t.position, b.position, 'the plan’s tasks keep their places');
    assert.equal(new Date(t.run_at).getTime(), new Date(b.run_at).getTime(), 'and their times');
  }
  const added = now.filter((t: any) => t.id === noted || t.title === 'Add a comparison page');
  assert.ok(added.every((t: any) => t.status === 'todo' && t.position > 1 && t.run_at), 'new ones go after the plan, with times');
  assert.equal((await S.getSite(bid)).first_report_at && new Date((await S.getSite(bid)).first_report_at!).toISOString(), at, 'the first report’s date stays');
  void fix; void mine;
});

test('without "again", a written first report isn’t written twice', async () => {
  await S.patchSite(bid, { url: 'https://pillar.example', first_report_at: '2026-12-12T10:59:00.000Z' });
  let asked = false;
  const { c } = ctx({}, () => { asked = true; return ''; });
  const r: any = await fr.runFirstReport(c, { write: async () => 1 as any });
  assert.equal(r.summary, 'The first report is already written');
  assert.equal(asked, false);
});
