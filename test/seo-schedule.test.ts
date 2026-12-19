import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startDb, stopDb, reset, addBusiness, addRun } from './helpers.ts';

let S: typeof import('../modules/seo/lib/store.ts');
let work: typeof import('../modules/seo/lib/work.ts');
let q: typeof import('../src/db.ts').q;
let heartbeat: typeof import('../src/heartbeat.ts');
let bid: number;
before(async () => {
  const db = await startDb();
  q = db.db.q;
  heartbeat = db.heartbeat;
  S = await import('../modules/seo/lib/store.ts');
  work = await import('../modules/seo/lib/work.ts');
});
after(stopDb);
beforeEach(async () => {
  await reset();
  bid = await addBusiness('Acme');
});
async function task(title: string, pages: string[] = []) {
  const [row] = await q(`INSERT INTO seo_tasks (business_id,title,pages,run_at)
    VALUES ($1,$2,$3,now() - interval '1 hour') RETURNING id`, [bid, title, JSON.stringify(pages)]);
  return Number(row.id);
}

for (const status of ['skipped', 'failed']) {
  test(`a ${status} job steps aside for the next task`, async () => {
    const a = await task('First');
    const b = await task('Second');
    const run = await addRun({ business: bid, tool: 'seo', step: 'work_task', input: { task: a } });
    if (status === 'skipped') await heartbeat.stopRun(run, bid);
    else {
      await S.patchTask(bid, a, { status: 'doing' });
      await q("UPDATE runs SET status='failed', ended_at=now() WHERE id=$1", [run]);
    }
    assert.equal(Number((await S.dueTask(bid))?.id), b);
    assert.ok(new Date((await S.getTask(bid, a)).run_at) > new Date());
  });
}

async function draft(id: number, simulate: (emit: (line: string) => void) => Promise<void>) {
  await S.patchSite(bid, { source: 'folder', folder: process.cwd(), url: 'https://example.test' });
  return work.runTask({
    business: bid, input: { task: id }, progress() {}, signal: new AbortController().signal,
    think: async ({ onEvent }: any) => {
      await simulate(text => onEvent({ t: 'text', text }));
      return { ok: true };
    },
  } as any);
}

for (const next of ['redo', 'later']) {
  test(`feedback during a draft survives later saves (${next})`, async () => {
    const id = await task('Update pages', ['/a', '/b']);
    await draft(id, async emit => {
      emit('NEWFILE {"page":"/a","file":"a.html","content":"A"}\nPAGE_DONE {"page":"/a"}');
      for (let i = 0; i < 100 && !(await S.getTask(bid, id)).worked.includes('/a'); i++)
        await new Promise(resolve => setTimeout(resolve, 10));
      assert.deepEqual((await S.getTask(bid, id)).worked, ['/a']);
      await work.itemFeedback(bid, { seoTask: id, page: '/a' }, { kind: 'edit', text: 'Change A', next });
      emit('NEWFILE {"page":"/b","file":"b.html","content":"B"}\nPAGE_DONE {"page":"/b"}');
    });
    const result = await S.getTask(bid, id);
    assert.deepEqual(result.worked, ['/b']);
    assert.equal(result.status, 'todo');
    assert.equal(+new Date(result.run_at) > Date.now(), next === 'later');
  });
}

test('one schedule in plan order starts when quiet hours end and skips the next quiet window', async () => {
  bid = await addBusiness('Example', { tz: 'Asia/Kolkata', quiet: { on: true, from: '07:50', to: '07:05' } });
  await q(`INSERT INTO seo_tasks (business_id, title, who, position)
    SELECT $1, 'Task', who, pos FROM unnest(ARRAY['flash','you','both','flash']) WITH ORDINALITY t(who,pos)`, [bid]);
  const now = new Date('2026-12-17T01:00:00Z');
  await S.scheduleTasks(bid, now);
  const times = async () => (await q('SELECT run_at FROM seo_tasks WHERE business_id=$1 ORDER BY position',[bid]))
    .map(r => r.run_at.toISOString().slice(0,16));
  const expected = ['2026-12-17T01:35','2026-12-17T01:50','2026-12-17T02:05','2026-12-18T01:35'];
  assert.deepEqual(await times(), expected);
  await S.scheduleTasks(bid, new Date('2026-12-18T01:35:00Z'));
  assert.deepEqual(await times(), expected);
});

test('Start now reuses the queued automatic job', async () => {
  const id = await task('Start');
  const queued = await addRun({ business: bid, tool: 'seo', step: 'work_task', input: { task: id } });
  const { seo } = await import('../modules/seo/module.ts');
  await seo.routes!.startTask(bid, { id });
  const jobs = await q("SELECT id,input FROM runs WHERE step='work_task'");
  assert.equal(jobs.length, 1);
  assert.equal(Number(jobs[0].id), Number(queued));
  assert.equal(jobs[0].input.now, true);
});

test('upgrade moves untouched slots while keeping deliberate delays, progress and overdue work', async () => {
  const { readFileSync } = await import('node:fs');
  const [up, down] = readFileSync('migrations/1797424986266_seo_task_slots.sql', 'utf8').split('-- Down Migration');
  const ids = await Promise.all(['Slot', 'Later', 'Partial', 'Overdue'].map(name => task(name)));
  const future = new Date(Date.now() + 86400000);
  await S.patchTask(bid, ids[0], { run_at: future });
  await S.patchTask(bid, ids[1], { run_at: future, note: 'Waits until next week' });
  await S.patchTask(bid, ids[2], { run_at: future, worked: ['/first'] });
  await q(down);
  await q(up);
  assert.equal((await S.getTask(bid, ids[0])).run_at, null);
  for (const id of ids.slice(1,3)) assert.deepEqual((await S.getTask(bid,id)).run_at, future);
  assert.ok((await S.getTask(bid, ids[3])).run_at < new Date());
  await q(down);
  assert.deepEqual((await S.getTask(bid, ids[0])).run_at, future);
  await q(up);
});

test('answers and requested changes take priority over overdue work in reply order', async () => {
  await task('Older');
  const a = await task('Question');
  const b = await task('Edit');
  await S.patchTask(bid, a, { status: 'you', ask: { q: 'Colour?' } });
  await work.answerTask(bid, a, 'Green');
  await work.itemFeedback(bid, { seoTask: b, page: '/b' }, { kind: 'edit', text: 'Update', next: 'redo' });
  assert.equal(Number((await S.dueTask(bid)).id), a);
  await S.patchTask(bid, a, { status: 'done' });
  assert.equal(Number((await S.dueTask(bid)).id), b);
});

test('owner-only work waits for its slot and reaches Ready once without an agent', async () => {
  const id = await task('Confirm address');
  const later = await task('Another question');
  await q("UPDATE seo_tasks SET who='you'");
  await S.patchTask(bid, later, { run_at: new Date(Date.now() + 3600000) });
  await work.handOffDue(bid);
  await work.handOffDue(bid);
  assert.equal((await S.getTask(bid, id)).status, 'you');
  assert.equal((await S.getTask(bid, later)).status, 'todo');
  assert.equal((await q('SELECT id FROM tasks')).length, 1);
  assert.equal((await q('SELECT id FROM runs')).length, 0);
});


test('a third new page in a single draft waits, even without a keyword task', async () => {
  const id = await task('Three pages', ['/one','/two','/three']);
  await draft(id, async emit => {
    for (const name of ['one','two','three']) emit('NEWFILE ' + JSON.stringify({page: '/'+name, file: name+'.html', content: name}));
  });
  assert.equal((await q("SELECT id FROM items WHERE kind='fix'")).length, 2);
  const row = await S.getTask(bid, id);
  assert.deepEqual(row.worked, ['/one','/two']);
  assert.equal(row.status, 'todo');
  assert.ok(row.run_at > new Date());
  const fix = await task('Regular work');
  assert.equal(Number((await S.dueTask(bid)).id), fix);
});

test('a revision fits even when the monthly limit is full', async () => {
  await S.patchSite(bid, { new_pages_month: 1 });
  const id = await task('Guide', ['/guide']);
  const emitPage = async (emit: (s: string) => void) => emit('NEWFILE {"page":"/guide","file":"guide.html","content":"guide"}');
  await draft(id, emitPage);
  await q("UPDATE items SET status='discarded'");
  await work.itemFeedback(bid,{seoTask:id,page:'/guide'},{kind:'edit',text:'Shorten', next:'redo'});
  await draft(id, emitPage);
  const other = await task('Contact');
  await draft(other, async emit => emit('NEWFILE {"page":"/contact","file":"contact.html","content":"contact"}'));
  assert.deepEqual((await q("SELECT payload->>'page' AS page FROM items")).map(r=>r.page), ['/guide','/guide']);
  assert.equal((await S.getTask(bid,other)).status, 'todo');
});

test('replies respect the runs saved for scheduled work', async () => {
  const { seo } = await import('../modules/seo/module.ts');
  const settings = { tz:'UTC', level:'custom', dailyLimit:1, quiet:{on:false}, tools:{social:false} };
  bid = await addBusiness('Example',settings);
  await S.patchSite(bid,{ url:'https://example.test', source:'folder', gsc_property:'example.test', gsc_via:'chrome' });
  const id = await task('Answer');
  await S.patchTask(bid,id,{ask:{q:'Where?'}});
  await work.answerTask(bid,id,'Here');
  const plan = () => seo.plan!({businesses:[{id:bid,settings}]} as any);
  assert.equal((await plan()).some(p=>p.step==='work_task'),false);
  settings.dailyLimit = 20;
  assert.equal((await plan()).some(p=>p.step==='work_task'),true);
});

test('three failed days raise one retry task, excluding usage limits and sleep retries', async () => {
  const id = await task('Retry');
  const fail = async (days: number, error: string) => {
    const job = await addRun({ tool:'seo',step:'work_task',business:bid,input:{task:id} });
    await q("UPDATE runs SET status='failed',error=$2,ended_at=now()-make_interval(days=>$3) WHERE id=$1",[job,error,days]);
  };
  await fail(4, 'Usage limit reached');
  await fail(3, 'Network error');
  await fail(2, 'Network error');
  const sleeper = await addRun({ tool:'seo',step:'work_task',business:bid,input:{task:id} });
  await S.checkFailedDays(bid);
  assert.equal((await q('SELECT id FROM tasks')).length,0);
  await heartbeat.stopRun(sleeper,bid);
  await fail(0,'Network error');
  await S.checkFailedDays(bid);
  await S.checkFailedDays(bid);
  assert.equal((await q('SELECT id FROM tasks')).length,1);
  assert.equal(await S.dueTask(bid),null);
});

test('moving one job to tomorrow leaves other overdue work available', async () => {
  const a = await task('Move this');
  const b = await task('Next');
  const run = await addRun({ business: bid, tool: 'seo', step: 'work_task', input: { task: a } });
  const tomorrow = new Date(Date.now() + 86400000);
  await heartbeat.stopRun(run, bid, tomorrow);
  assert.equal(await S.gameTaskBusy(bid), false);
  assert.equal(Number((await S.dueTask(bid))?.id), b);
  assert.deepEqual((await S.getTask(bid,a)).run_at, tomorrow);
});
