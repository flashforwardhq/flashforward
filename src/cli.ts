// `npm run ff -- <command>`: FlashForward from the terminal, for you and for your agent (Claude Code, Codex).
// Add --json to any listing for machine-readable output.
import { connect, close, migrateDown, q } from './db.ts';
import * as store from './store.ts';
import { enqueue, tick, loopState, stopRun, futureRunDate } from './heartbeat.ts';
import { businessLoop, checkBusinessPatch, checkEnginePatch, SETTINGS } from './loop-settings.ts';
import { AGENTS, defaultAgent, resolvedModel, savedAgent, versionOf } from './agents.ts';
import { config } from './config.ts';
import { toolById, TOOLS } from './tools/index.ts';
import * as conn from './connectors.ts';
import { listDocs } from './files.ts';
import { afterMove } from './approvals.ts';
import { APP_VERSION, MODULES } from './version.ts';

/** Read a key without showing it (or from a pipe), so it never lands in the terminal's scrollback or an agent's context. */
async function secretInput(prompt: string): Promise<string> {
  const stdin = process.stdin;
  if (!stdin.isTTY) { let s = ''; for await (const d of stdin) s += d; return s.trim(); }
  process.stdout.write(prompt);
  return new Promise((resolve) => {
    let s = '';
    stdin.setRawMode(true); stdin.resume(); stdin.setEncoding('utf8');
    const on = (ch: string) => {
      for (const c of ch) {
        if (c === '\r' || c === '\n') { stdin.setRawMode(false); stdin.pause(); stdin.off('data', on); process.stdout.write('\n'); resolve(s.trim()); return; }
        if (c === '\u0003') { process.stdout.write('\n'); process.exit(130); }
        if (c === '\u007f') s = s.slice(0, -1); else s += c;
      }
    };
    stdin.on('data', on);
  });
}

const HELP = `FlashForward CLI. Commands work on the business that's open in the dashboard,
or on another with --business <id>.

  doctor [--report]         check everything on this Mac (Node, database, agent CLI, Chrome, Downloads), what failed
                            lately, and what to do; --report prints the support report (keys and emails removed)
  businesses                every business, and which one is open
  add-business "<name>" [site]   add a business and open it (its first Flash task: create the profile)
  use <id>                  open another business (the dashboard follows on its next refresh)
  remove-business <id> --yes   delete a business and everything in it

  status                    what's waiting, what ran, and whether the agent CLI works
  version                   FlashForward's version and each module's (and why one isn't loaded)
  items [ready|history]     approvals in Ready for you
  show <id>                 one approval in full
  approve <id> | discard <id> | unapprove <id> | restore <id>
  tasks                     Flash tasks in Ready for you
  done <task-id> [note]     mark a Flash task done
  facts                     Your business
  connectors                what each tool needs, and what's connected
  connect <id>              connect one: gemini | openrouter | instagram_api | imgbb (asks for the key, hidden) · instagram <handle>
  disconnect <id>           remove a connector and its key
  ideas                     Social posts ideas
  docs [module]             what Flash wrote: research, reports, lessons (data/businesses/<id>/…)
  posted <id>               you posted an approved post yourself
  competitors               the competitors Flash found and you kept or added
  activity [n]              the last n runs (default 20)
  run <tool.step> [json]    queue a run now (the server picks it up within 30 s)
  stop <run> [--at <time>]  stop a waiting or running job; with --at, run the same work again then
                            (time: 18:30 · "2026-12-24 09:00" · +2h · +30m · +1d, on this computer's clock)
  tick                      run one heartbeat here: plan, then do what's due
  loop                      this business's loop: its settings, what's running, why each job waits
  loop set <key> <value>    level light|normal|busy|custom · limit <n> (Claude runs a day; sets Custom)
                            quiet 22:00-07:00|off · tz Asia/Kolkata · paused yes|no
  loop set --app <key> <n>  every business: quick <n> · long <n> (jobs at once) · tick <seconds> · plan <minutes>
  migrate [down]            apply new migrations (also done on every start), or undo the last one
  telemetry [on|off]        usage the FlashForward team sees: whether it's on, and what's sent (TELEMETRY.md)

Add --json for machine-readable output.`;

const argv = process.argv.slice(2);
const asJson = argv.includes('--json');
const bIdx = argv.indexOf('--business');
const bArg = bIdx >= 0 ? Number(argv[bIdx + 1]) : null;
const atIdx = argv.indexOf('--at');
const atArg = atIdx >= 0 ? argv[atIdx + 1] ?? '' : null;
const args = argv.filter((a, i) => a !== '--json' && a !== '--yes' && (bIdx < 0 || (i !== bIdx && i !== bIdx + 1)) && (atIdx < 0 || (i !== atIdx && i !== atIdx + 1)));

/** `--at` for stop: 18:30 (the next one), "2026-12-24 09:00", +2h / +30m / +1d, or an ISO time with its zone. */
function parseAt(raw: string): Date {
  const t = raw.trim();
  const rel = /^\+(\d+)\s*([mhd])$/.exec(t);
  if (rel) return futureRunDate(new Date(Date.now() + Number(rel[1]) * { m: 60_000, h: 3600_000, d: 864e5 }[rel[2] as 'm' | 'h' | 'd']).toISOString());
  const hm = /^(\d{1,2}):(\d\d)$/.exec(t);
  if (hm) {
    if (Number(hm[1]) > 23 || Number(hm[2]) > 59) throw new Error(`"${t}" isn't a time of day.`);
    const d = new Date();
    d.setHours(Number(hm[1]), Number(hm[2]), 0, 0);
    if (+d <= Date.now()) d.setDate(d.getDate() + 1);
    return futureRunDate(d.toISOString());
  }
  if (/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d$/.test(t)) return futureRunDate(new Date(t.replace(' ', 'T')).toISOString());
  return futureRunDate(t);
}
const [cmd, a1, ...rest] = args;
const out = (human: () => void, data: unknown) => (asJson ? console.log(JSON.stringify(data, null, 2)) : human());
const when = (d: any) => (d ? new Date(d).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

async function main() {
  if (!cmd || cmd === 'help' || cmd === '--help') { console.log(HELP); return; }
  if (cmd === 'version' || cmd === '--version' || cmd === 'versions') {
    out(() => {
      console.log(`FlashForward ${APP_VERSION}`);
      for (const m of MODULES.filter((x) => !x.core)) console.log(`  ${m.name.padEnd(16)} ${m.version.padEnd(8)}${m.loaded ? '' : `  not loaded: ${m.why}`}`);
    }, { version: APP_VERSION, modules: MODULES });
    return;
  }
  if (cmd === 'migrate' && a1 === 'down') {
    const r = await migrateDown();
    console.log(r.length ? `Undid ${r.map((m) => m.name).join(', ')}` : 'Nothing to undo.');
    return;
  }
  await connect();

  // Business commands first; everything after them needs an open business.
  if (cmd === 'migrate') { console.log('Migrations are up to date.'); return; }
  // Usage the FlashForward team sees (app 1.18.0, src/telemetry.ts).
  if (cmd === 'telemetry') {
    const t = await import('./telemetry.ts');
    const s = a1 === 'on' || a1 === 'off' ? await t.setTelemetry(a1 === 'on') : await t.telemetryState();
    out(() => {
      console.log(`Sharing usage with the FlashForward team: ${s.on ? 'on' : 'off'}${s.envOff && s.setting ? ' (FLASHFORWARD_TELEMETRY=0 turns it off for this run)' : ''}.`);
      console.log(s.on
        ? 'Sent: your business name, website and one-line description, time zone, which tools are on, counts (posts made,\napproved, posted), versions, OS, agent CLI, setup steps and error codes. Never your posts, facts, chats, keys or emails.\nEvery field: TELEMETRY.md. Turn it off: npm run ff -- telemetry off'
        : 'Nothing is sent. Turn it on: npm run ff -- telemetry on');
    }, s);
    return;
  }
  // The safety net (app 1.9.0, src/doctor.ts): the same checks as Settings → Help, for the owner or their agent.
  if (cmd === 'doctor') {
    const { runDoctor, supportReport } = await import('./doctor.ts');
    const bid = bArg ?? (await store.current());
    if (argv.includes('--report')) { console.log(await supportReport(bid)); return; }
    const checks = await runDoctor(bid);
    const mark = { ok: '✓', warn: '!', fail: '✗', info: '·' } as const;
    out(() => {
      for (const c of checks) console.log(`${mark[c.status]} ${c.label.padEnd(28)} ${c.note}${c.fix && c.status !== 'ok' ? `\n  → ${c.fix}` : ''}`);
      const bad = checks.filter((c) => c.status === 'fail').length;
      console.log(bad ? `\n${bad} thing${bad > 1 ? 's' : ''} to fix (✗). Stuck? npm run ff -- doctor --report, and send it to whoever helps you.` : '\nNothing broken found.');
    }, { checks });
    return;
  }
  if (cmd === 'businesses') {
    const [list, cur] = await Promise.all([store.listBusinesses(), store.current()]);
    out(() => {
      if (!list.length) console.log('No businesses yet. Add one: npm run ff -- add-business "Your Shop"');
      for (const b of list) console.log(`${b.id === cur ? '*' : ' '} ${String(b.id).padEnd(4)} ${b.name.padEnd(28)} ${b.site.padEnd(28)} ${b.waiting} waiting`);
    }, { current: cur, businesses: list });
    return;
  }
  if (cmd === 'add-business') {
    const b = await store.addBusiness(a1 ?? '', rest[0] ?? '');
    out(() => console.log(`Added ${b.name} (#${b.id}) and opened it. Its first Flash task, "Create your business profile", is in Ready for you.`), b);
    return;
  }
  if (cmd === 'use') { await store.setCurrent(Number(a1)); console.log(`Opened business #${a1}.`); return; }
  if (cmd === 'remove-business') {
    const b = await store.getBusinessRow(Number(a1));
    if (!b) throw new Error(`No business ${a1}.`);
    if (!argv.includes('--yes')) { console.log(`This deletes ${b.name} (#${b.id}) with its facts, approvals, tasks, chats and runs. It can't be undone. Add --yes to do it.`); return; }
    await store.removeBusiness(b.id);
    console.log(`Removed ${b.name}.`);
    return;
  }

  const bid = bArg ?? (await store.current());
  if (!bid || !(await store.getBusinessRow(bid))) {
    if (cmd === 'tick') { const n = await tick({ forcePlan: true }); console.log(`Heartbeat done: ${n} run${n === 1 ? '' : 's'}.`); return; }
    if (cmd === 'status' && !bArg) {
      const agent = await savedAgent();
      const brain = agent ? await versionOf(agent.id) : '';
      out(() => {
        console.log('No business yet. Add one in the dashboard, or: npm run ff -- add-business "Your Shop"');
        console.log(`FlashForward ${APP_VERSION} · ${MODULES.filter((m) => !m.core).map((m) => `${m.id} ${m.version}${m.loaded ? '' : ' (not loaded)'}`).join(' · ')}`);
        console.log(`Agent CLI: ${agent ? `${AGENTS[agent.id].name} ${brain || '(unavailable)'}` : 'not chosen yet: choose one in the dashboard'}`);
        console.log(`Database: ${config.databaseUrl ? 'DATABASE_URL' : 'data/postgres'} · Dashboard: http://localhost:${config.port}`);
      }, { business: null, brain: brain || null });
      return;
    }
    throw new Error(bArg ? `No business ${bArg}.` : 'No business yet. Add one: npm run ff -- add-business "Your Shop"');
  }
  const biz = (await store.getBusinessRow(bid))!;

  switch (cmd) {
    case 'loop': {
      const app = argv.includes('--app');
      const [key, ...v] = rest.filter((x) => x !== '--app');
      const value = v.join(' ').trim();
      if (a1 === 'set') {
        if (!key || !value) throw new Error('Usage: loop set <key> <value>  (npm run ff -- help)');
        if (app) {
          const names: Record<string, keyof typeof SETTINGS.engine> = { quick: 'quick', long: 'long', tick: 'tickSeconds', plan: 'planMinutes' };
          const k = names[key];
          if (!k) throw new Error(`Engine settings: ${Object.keys(names).join(', ')}.`);
          const patch = checkEnginePatch({ [k]: Number(value) });
          await store.setSetting('engine', { ...((await store.getSettings()).engine ?? {}), ...patch });
          console.log(`${SETTINGS.engine[k].label}: ${value}, for every business. A running server uses it at its next check.`);
          break;
        }
        const cur = businessLoop(biz.settings);
        const yes = (x: string) => /^(yes|true|on|1)$/i.test(x);
        const m = /^(\d\d:\d\d)\s*[-–]\s*(\d\d:\d\d)$/.exec(value);
        const patch = key === 'level' ? { level: value }
          : key === 'limit' ? { level: 'custom', dailyLimit: Number(value) }
          : key === 'quiet' ? (/^off$/i.test(value) ? { quiet: { ...cur.quiet, on: false } } : m ? { quiet: { on: true, from: m[1], to: m[2] } } : (() => { throw new Error('Quiet hours: like 22:00-07:00, or off.'); })())
          : key === 'tz' ? { tz: value }
          : key === 'paused' ? { paused: yes(value) }
          : (() => { throw new Error('Business loop settings: level, limit, quiet, tz, paused. For every business: loop set --app …'); })();
        await store.setBizSettings(bid, checkBusinessPatch(patch));
        const l = businessLoop((await store.getBusinessRow(bid))!.settings);
        console.log(`${biz.name}: ${l.level} (${l.dailyLimit} Claude runs a day) · quiet hours ${l.quiet.on ? `${l.quiet.from}–${l.quiet.to}` : 'off'} (${l.tz})${l.paused ? ' · PAUSED' : ''}`);
        break;
      }
      const st = (await loopState(bid))!;
      out(() => {
        const l = st.settings;
        console.log(`Loop for ${st.business.name} (#${st.business.id})`);
        console.log(`  How much work: ${l.level} · Claude runs today: ${st.used} of ${l.dailyLimit}`);
        console.log(`  Quiet hours: ${l.quiet.on ? `${l.quiet.from}–${l.quiet.to}` : 'off'} (${l.tz})${st.quietNow ? ' · quiet now' : ''}${l.paused ? ' · PAUSED' : ''}`);
        console.log('Running now (every business shares the machine):');
        if (!st.running.length) console.log('  nothing');
        for (const r of st.running) console.log(`  ${String(r.lane).padEnd(6)}#${r.id} ${r.label} · ${r.business} · since ${when(r.started_at)}`);
        console.log(`Waiting for ${st.business.name}:`);
        if (!st.waiting.length) console.log('  nothing');
        for (const w of st.waiting) console.log(`  ${String(w.lane ?? '?').padEnd(6)}#${w.id} ${w.label}: ${w.reason}`);
        const e = st.engine;
        console.log(`Engine (every business): ${e.quick} quick + ${e.long} long at once · checks every ${e.tickSeconds} s · plans every ${e.planMinutes} min`);
      }, st);
      break;
    }
    case 'status': {
      const [counts] = await q(`SELECT
          (SELECT count(*)::int FROM items WHERE business_id = $1 AND status = 'ready') AS ready,
          (SELECT count(*)::int FROM tasks WHERE business_id = $1 AND status <> 'done') AS tasks,
          (SELECT count(*)::int FROM runs WHERE (business_id = $1 OR business_id IS NULL) AND status = 'queued') AS queued,
          (SELECT count(*)::int FROM runs WHERE (business_id = $1 OR business_id IS NULL) AND status = 'running') AS running,
          (SELECT count(*)::int FROM runs WHERE (business_id = $1 OR business_id IS NULL) AND status = 'failed' AND created_at > now() - interval '1 day') AS failed`, [bid]);
      const settings = biz.settings;
      const setup = await savedAgent();
      const agentId = setup?.id ?? defaultAgent();
      const brain = await versionOf(agentId);
      const model = resolvedModel(agentId, setup);
      out(() => {
        console.log(`Business: ${biz.name} (#${biz.id}, ${biz.site})`);
        console.log(`Ready for you: ${counts.ready} to approve, ${counts.tasks} Flash tasks`);
        console.log(`Runs: ${counts.queued} queued, ${counts.running} running, ${counts.failed} failed in the last day`);
        console.log(`Level: ${settings.level ?? 'normal'}${settings.paused ? ' · PAUSED' : ''}`);
        console.log(`FlashForward ${APP_VERSION} · ${MODULES.filter((m) => !m.core).map((m) => `${m.id} ${m.version}${m.loaded ? '' : ' (not loaded)'}`).join(' · ')}`);
        console.log(`Agent CLI: ${AGENTS[agentId].name} ${brain || '(unavailable)'}${model ? ` · model ${model}` : ''}`);
        console.log(`Database: ${config.databaseUrl ? 'DATABASE_URL' : 'data/postgres'} · Dashboard: http://localhost:${config.port}`);
      }, { business: biz, ...counts, settings, brain: brain || null, model: model ?? null });
      break;
    }

    case 'items': {
      const items = await store.listItems(bid, (a1 as any) || 'ready');
      out(() => {
        if (!items.length) console.log('Nothing here.');
        for (const i of items) console.log(`${i.id.padEnd(8)} ${i.status.padEnd(10)} ${String(i.label ?? i.kind).padEnd(18)} ${i.title}`);
      }, items);
      break;
    }
    case 'show': {
      const i = await store.getItem(bid, a1);
      if (!i) throw new Error(`No item ${a1}`);
      console.log(JSON.stringify(i, null, 2));
      break;
    }
    case 'approve': case 'discard': case 'unapprove': case 'restore': {
      const r = await store.moveItem(bid, a1, cmd);
      if (r.error) throw new Error(r.error);
      const item = await afterMove(bid, r.item!, cmd); // its tool learns and, on approve, schedules delivery
      out(() => console.log(`${item.title}: ${item.status}${item.status === 'scheduled' ? ' (its module delivers it at its time)' : ''}`), item);
      break;
    }

    case 'tasks': {
      const tasks = await store.listTasks(bid);
      out(() => { if (!tasks.length) console.log('No Flash tasks.'); for (const t of tasks) console.log(`${t.id.padEnd(10)} ${t.status.padEnd(6)} ${t.kind.padEnd(7)} ${String(t.tool ?? '').padEnd(9)} ${t.title}`); }, tasks);
      break;
    }
    case 'done': {
      if (!(await store.setTask(bid, a1, 'done', rest.join(' ')))) throw new Error(`No task ${a1}`);
      console.log(`Task ${a1} done.`);
      break;
    }

    case 'facts': {
      const sections = await store.getBusiness(bid);
      out(() => {
        for (const s of sections) {
          console.log(`\n${s.name}`);
          for (const f of s.facts) console.log(`  - ${f.text}${f.guess ? ' (guess)' : ''}  [${f.src}]`);
          if (!s.facts.length) console.log('  (nothing yet)');
        }
      }, sections);
      break;
    }

    case 'competitors': {
      const list = await store.listCompetitors(bid);
      const label: Record<string, string> = { found: 'to review', kept: 'kept', added: 'added by you', dropped: 'removed' };
      out(() => {
        if (!list.length) console.log('No competitors yet. Flash finds them after it reads the website (Flash task "Find your competitors").');
        for (const r of list) console.log(`${String(r.id).padEnd(5)} ${r.name.padEnd(30)} ${(r.site || '').padEnd(26)} ${label[r.status] ?? r.status}${r.why ? `\n      ${r.why}` : ''}`);
      }, list);
      break;
    }

    case 'connectors': {
      const rows = await store.listConnectors(bid);
      const defs = conn.CONNECTORS.map((d) => ({ id: d.id, name: d.name, kind: d.kind, ...(rows.find((r: any) => r.id === d.id) ?? { status: 'off', account: '' }) }));
      const needs = TOOLS.flatMap((t) => (t.needs ?? []).map((n) => ({ tool: t.name, ...n })));
      out(() => {
        for (const d of defs) console.log(`${d.id.padEnd(14)} ${String(d.status).padEnd(7)} ${d.name.padEnd(20)} ${d.account || ''}`);
        console.log('');
        for (const n of needs) console.log(`${n.tool}: ${n.task}${n.optional ? ' (optional)' : ''}, with ${n.any.join(' or ')}`);
      }, { connectors: defs, needs });
      break;
    }
    case 'connect': {
      const def = conn.connectorById(a1 ?? '');
      if (!def) throw new Error(`Unknown connector "${a1}". Connectors: ${conn.CONNECTORS.map((c) => c.id).join(', ')}`);
      if (def.check) {
        if (!rest[0]) throw new Error(`Give your handle: npm run ff -- connect ${def.id} <handle>`);
        const id = await enqueue(def.check.tool, { step: def.check.step, why: 'Connected from the CLI', key: `cli:${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, input: { handle: rest[0], now: true }, business: bid, maxAttempts: 1 });
        console.log(`Queued run #${id}: Flash checks ${def.name} for ${rest[0]} in your Chrome. See \`npm run ff -- activity\`.`);
        break;
      }
      console.log(`${def.name}: ${def.what}\n${def.steps.map((x, i) => `  ${i + 1}. ${x}`).join('\n')}${def.link ? `\n  ${def.link}` : ''}\n`);
      const key = await secretInput('Paste the key (it isn’t shown): ');
      const r = await conn.connectKey(bid, def.id, key);
      console.log(`Connected ${def.name}: ${r.account}`);
      break;
    }
    case 'disconnect': {
      if (!conn.connectorById(a1 ?? '')) throw new Error(`Unknown connector "${a1}".`);
      await conn.disconnect(bid, a1);
      await conn.ensureSetup(bid);
      console.log(`Disconnected ${a1}; its key is deleted.`);
      break;
    }
    case 'ideas': {
      const ideas = await store.listIdeas(bid);
      out(() => { if (!ideas.length) console.log('No ideas yet.'); for (const i of ideas) console.log(`${String(i.id).padEnd(5)} ${i.status.padEnd(8)} ${i.format.padEnd(9)} ${i.title}${i.why ? `\n      ${i.why}` : ''}`); }, ideas);
      break;
    }
    case 'docs': {
      const docs = await listDocs(bid, a1);
      out(() => { if (!docs.length) console.log('Nothing written yet.'); for (const d of docs) console.log(`${when(d.updated_at).padEnd(18)} ${d.module.padEnd(12)} data/businesses/${bid}/${d.path}\n      ${d.title}`); }, docs);
      break;
    }
    case 'posted': {
      const r = await store.moveItem(bid, a1, 'posted');
      if (r.error) throw new Error(r.error);
      console.log(`${r.item!.title}: posted`);
      break;
    }

    case 'activity': {
      const runs = await store.activity(bid, Number(a1) || 20);
      out(() => {
        for (const r of runs) {
          const text = r.status === 'done' ? r.summary : r.status === 'failed' ? `${r.summary || `${r.tool}.${r.step} failed`}: ${r.error}` : `${r.tool}.${r.step} (${r.why})`;
          console.log(`${when(r.ended_at ?? r.started_at ?? r.run_at).padEnd(18)} ${r.status.padEnd(8)} ${text}`);
        }
      }, runs);
      break;
    }

    case 'run': {
      const [toolId, step] = String(a1 ?? '').split('.');
      if (!toolById(toolId)?.steps[step]) {
        const all = TOOLS.flatMap((t) => Object.keys(t.steps).map((s) => `${t.id}.${s}`));
        throw new Error(`Unknown step "${a1}". Steps: ${all.join(', ') || 'none yet'}`);
      }
      const input = rest.length ? JSON.parse(rest.join(' ')) : {};
      const id = await enqueue(toolId, { step, why: 'Asked from the CLI', key: `cli:${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, input, business: bid });
      console.log(`Queued run #${id}. The server picks it up within ${config.tickSeconds} s, or run \`npm run ff -- tick\`.`);
      break;
    }
    case 'stop': {
      const id = Number(a1);
      if (!id) throw new Error('Which run? npm run ff -- stop <run id> [--at <time>] (ids: npm run ff -- loop)');
      const at = atArg === null ? undefined : parseAt(atArg);
      // A running job is stopped by the server that runs it, so ask the server first; without one, stop it here.
      let r: { ok: boolean; next?: { id: number; run_at: Date | string } } | null = null;
      try {
        const res = await fetch(`http://127.0.0.1:${config.port}/api/b/${bid}/runs/${id}/stop`, {
          method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(at ? { runAt: at.toISOString() } : {}),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error || `The server said ${res.status}`);
        r = body;
      } catch (e: any) {
        if (e?.cause?.code !== 'ECONNREFUSED') throw e;
        r = await stopRun(id, bid, at);
      }
      out(() => {
        if (!r?.ok) console.log(`Run #${id} isn't waiting or running here (it finished, or it isn't this business's).`);
        else console.log(`Stopped run #${id}.${r.next ? ` Run #${r.next.id} does the same work at ${when(r.next.run_at)}.` : ''}`);
      }, r);
      break;
    }
    case 'tick': {
      const n = await tick({ forcePlan: true });
      console.log(`Heartbeat done: ${n} run${n === 1 ? '' : 's'}. See \`npm run ff -- activity\`.`);
      break;
    }

    default: console.log(HELP); process.exitCode = 1;
  }
}

try { await main(); } catch (e: any) { console.error(`Error: ${e.message}`); process.exitCode = 1; } finally { await import('./telemetry.ts').then((t) => t.flush()); await close(); }
