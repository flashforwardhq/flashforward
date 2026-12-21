// `npm start`: the dashboard, its API and the heartbeat, in one process on http://127.0.0.1:4390.
// Local only: it listens on 127.0.0.1, refuses other Host headers (DNS rebinding) and cross-site POSTs.
import { browserWords } from './browser-app.ts';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { config, ROOT } from './config.ts';
import { connect, close, q } from './db.ts';
import * as store from './store.ts';
import * as heartbeat from './heartbeat.ts';
import { startOnline } from './online.ts';
import { capture, describeBusiness, setTelemetry, startTelemetry, telemetryState } from './telemetry.ts';
import { AGENTS, defaultAgent, resolvedModel, savedAgent, versionOf } from './agents.ts';
import { agentSetupState, browserChallenge, chooseBrowser, chromeAction, configureBrowser, connectAgent, isDownloadChallenge, setAgentEffort, setAgentModel } from './agent-setup.ts';
import { agentChrome } from './chrome.ts';
import { profileTurn } from './profile.ts';
import { APP_VERSION, MODULES } from './version.ts';
import { readFile as readUpload, chat, workChat, live } from './flash.ts';
import { withLabel, usageSummary } from './usage.ts';
import { startStep, competitorTask } from './tools/business.ts';
import { afterMove, decided, deliverNow, retryDelivery } from './approvals.ts';
import * as conn from './connectors.ts';
import { pathIn, getDoc, writeFile as writeBizFile } from './files.ts';
import { TOOLS, toolById } from './tools/index.ts';
import { startNow } from './heartbeat.ts';
import { businessLoop, checkBusinessPatch, checkEnginePatch, engineOf, SETTINGS } from './loop-settings.ts';
import { applyOffer, continueFollowUp, declineOffer, undoFollowUp } from './followup.ts';
import * as ready from './ready.ts';
import { captureLog, getProblem, noteProblem, runDoctor, supportReport } from './doctor.ts';
import { portMessage, portProblem, flashforwardAt, whoListens } from './startup.ts';
import { askOf, cleanStep, discardable, takeProposal } from '../frontend/lib/ready-kinds.ts';
import { APP_TOOLS_TOKEN, callTool } from './app-tools.ts';
import { PERMIT_TOKEN, askPermit, answerPermit, watchPermits, closeScope } from './permits.ts';

const WEB = join(ROOT, 'frontend', 'out'); // the dashboard, built by `npm run build` (Next.js static export)
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.json': 'application/json', '.map': 'application/json', '.mp4': 'video/mp4', '.txt': 'text/plain; charset=utf-8',
};
// The dashboard's own address, and Next's development server (`npm run dev`, :4391), which passes the API through.
const HOSTS = new Set([config.port, config.port + 1].flatMap((p) => [`localhost:${p}`, `127.0.0.1:${p}`]));

const json = (res: ServerResponse, code: number, body: unknown) =>
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(body));

function body(req: IncomingMessage, limit = 25e6): Promise<any> {
  return new Promise((resolve, reject) => {
    let s = '';
    req.on('data', (d) => { s += d; if (s.length > limit) { reject(new Error('too big')); req.destroy(); } });
    req.on('end', () => { try { resolve(JSON.parse(s || '{}')); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}

async function serveStatic(path: string, res: ServerResponse) {
  const rel = normalize(decodeURIComponent(path)).replace(/^(\.\.[/\\])+/, '');
  let file = join(WEB, rel === '/' ? 'index.html' : rel);
  if (!file.startsWith(WEB) || !existsSync(file)) file = join(WEB, 'index.html');
  try {
    const data = await readFile(file);
    // Next's hashed files and the logos never change; the page itself changes on every build, so it's revalidated.
    const cache = /[/\\]_next[/\\]static[/\\]/.test(file) ? 'public, max-age=31536000, immutable' : /[/\\]logos[/\\]/.test(file) ? 'public, max-age=86400' : 'no-cache';
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': cache }).end(data);
  } catch {
    res.writeHead(500).end('The dashboard isn’t built. Run `npm run build`.');
  }
}

/** Stream NDJSON events (a chat reply, a file being read). Closing the tab stops Claude. */
async function stream(req: IncomingMessage, res: ServerResponse, fn: (send: (o: any) => void, signal: AbortSignal) => Promise<void>) {
  res.writeHead(200, { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-cache' });
  const send = (o: unknown) => { if (!res.writableEnded) res.write(`${JSON.stringify(o)}\n`); };
  const ctl = new AbortController();
  res.on('close', () => ctl.abort());
  try { await fn(send, ctl.signal); } catch (e: any) { send({ t: 'error', msg: e.message }); } finally { res.end(); }
}

/** Flash's context for a chat, built here from the database (the browser only sends the conversation). */
async function chatContext(bid: number, page: string) {
  const [b, facts, ready, tasks] = await Promise.all([store.getBusinessRow(bid), store.factsText(bid), store.listItems(bid, 'ready'), store.listTasks(bid)]);
  const now = Date.now();
  const away = (x: Record<string, unknown>) => !!x.later && new Date(String(x.later)).getTime() > now;
  const activeReady = ready.filter((i) => !away(i) && store.toolOn(b, i.tool));
  const open = tasks.filter((t) => t.status !== 'done' && !away(t) && store.toolOn(b, store.taskTool(t)));
  const waiting = [...activeReady.map((i) => `${String(i.label ?? i.kind)}: "${i.title}"`), ...open.map((t) => `Flash task: "${t.title}"`)].join('; ');
  return { name: b?.name ?? '', site: b?.site ?? '', facts, waiting, page, ready: null as import('./flash.ts').ReadySubject | null, problem: null as import('./flash.ts').ProblemContext | null };
}

async function api(req: IncomingMessage, res: ServerResponse, path: string) {
  const parts = path.split('/').filter(Boolean); // ['api', ...]
  const m = req.method;

  // ---- usage, across every business (the Usage page)
  if (m === 'GET' && path === '/api/usage') {
    return json(res, 200, await usageSummary(async (bid, module) => {
      const t = toolById(module);
      const b = t?.expect ? await store.getBusinessRow(bid) : null;
      return t?.expect && b && b.settings?.tools?.[module] !== false ? await t.expect(b) : null;
    }));
  }

  // ---- Claude Code asking the owner's permission (from src/permit-mcp.ts, which Claude Code started): waits for the answer.
  if (m === 'POST' && path === '/api/permit') {
    if (req.headers['x-ff-permit'] !== PERMIT_TOKEN) return json(res, 403, { error: 'Not allowed.' });
    const b = await body(req);
    if (!(await store.getBusinessRow(Number(b.bid)))) return json(res, 404, { error: 'No such business.' });
    return json(res, 200, await askPermit(Number(b.bid), String(b.scope ?? ''), String(b.tool ?? ''), b.input ?? {}));
  }

  // ---- a chat's agent using FlashForward's own tools (from src/app-tools-mcp.ts, which the agent CLI started)
  if (m === 'POST' && path === '/api/app-tool') {
    if (req.headers['x-ff-tools'] !== APP_TOOLS_TOKEN) return json(res, 403, { error: 'Not allowed.' });
    const b = await body(req);
    return json(res, 200, await callTool(String(b.session ?? ''), String(b.name ?? ''), b.input ?? {}));
  }

  // ---- the loop's engine: what the machine can take, shared by every business (src/loop-settings.ts)
  if (path === '/api/engine') {
    if (m === 'POST') {
      try {
        const patch = checkEnginePatch(await body(req));
        await store.setSetting('engine', { ...((await store.getSettings()).engine ?? {}), ...patch });
      } catch (e: any) { return json(res, 400, { error: e.message }); }
      heartbeat.nudge();
    }
    return json(res, 200, { engine: engineOf(await store.getSettings()), defs: SETTINGS.engine });
  }

  // ---- the agent CLI and its Chrome, shared by every business (src/agent-setup.ts)
  if (path === '/api/agent') {
    if (m === 'GET') return json(res, 200, await agentSetupState());
    if (m === 'POST') {
      const b = await body(req);
      const ctl = new AbortController();
      res.once('close', () => ctl.abort());
      try {
        if (['open_chrome', 'open_extension', 'open_in_chrome', 'open_other_extensions'].includes(String(b.action))) { await chromeAction(String(b.action)); return json(res, 200, await agentSetupState()); }
        // The owner's browser, Chrome or Edge (app 1.16.0).
        if (b.action === 'browser') return json(res, 200, await chooseBrowser(b.browser));
        if (b.action === 'connect') await connectAgent(b.id, ctl.signal, b.model);
        else if (b.action === 'model') await setAgentModel(b.model, b.revision);
        else if (b.action === 'effort') await setAgentEffort(b.effort, b.revision);
        else await configureBrowser(String(b.action ?? ''), b.revision, ctl.signal);
        return json(res, 200, await agentSetupState());
      } catch (e: any) { return json(res, 400, { error: e.message }); }
    }
  }

  // ---- usage the FlashForward team sees (app 1.18.0, src/telemetry.ts): the owner's switch
  if (path === '/api/telemetry') {
    if (m === 'POST') return json(res, 200, await setTelemetry((await body(req)).on !== false));
    return json(res, 200, await telemetryState());
  }

  // ---- the safety net (app 1.9.0, src/doctor.ts): every check at once, the support report, an error the owner met
  if (path === '/api/doctor' || path === '/api/doctor/report') {
    const url = new URL(req.url ?? '/', 'http://x');
    const bid = Number(url.searchParams.get('business')) || null;
    if (path === '/api/doctor') return json(res, 200, { checks: await runDoctor(bid) });
    return json(res, 200, { text: await supportReport(bid) });
  }
  if (m === 'POST' && path === '/api/problems') {
    const b = await body(req);
    const id = await noteProblem({ bid: Number(b.business) || null, place: String(b.place ?? '').slice(0, 120), message: String(b.message ?? ''), code: String(b.code ?? '').slice(0, 40), asked: !!b.asked });
    return json(res, 200, { id });
  }

  // ---- businesses (shared)
  if (m === 'GET' && path === '/api/businesses') return json(res, 200, { current: await store.current(), businesses: await store.listBusinesses() });
  if (m === 'POST' && path === '/api/businesses') {
    const b = await body(req);
    // The dashboard's first start: the agent is chosen and Chrome connected (or put off) before the first business.
    // Checked here, not in the store, so the CLI (`ff add-business`) and the tests can add one without it.
    if (!(await store.listBusinesses()).length && !['connected', 'skipped'].includes((await savedAgent())?.browser ?? '')) {
      return json(res, 409, { error: 'Choose your agent and finish the Chrome step before adding your first business.' });
    }
    try {
      // What the owner chose while adding it (app 1.16.2): its modules and how much work it does a day.
      const s = b.settings && typeof b.settings === 'object' ? b.settings : {};
      const settings: Record<string, unknown> = checkBusinessPatch(Object.fromEntries(Object.entries(s).filter(([k]) => ['level', 'dailyLimit'].includes(k))));
      if (s.tools && typeof s.tools === 'object') {
        const tools = Object.fromEntries(TOOLS.filter((t) => t.id in s.tools && typeof s.tools[t.id] === 'boolean').map((t) => [t.id, s.tools[t.id]]));
        if (Object.keys(tools).length) settings.tools = tools;
      }
      return json(res, 200, { business: await store.addBusiness(String(b.name ?? ''), String(b.site ?? ''), settings) });
    }
    catch (e: any) { return json(res, 400, { error: e.message }); }
  }
  if (m === 'POST' && path === '/api/current') {
    const b = await body(req);
    try { await store.setCurrent(Number(b.id)); return json(res, 200, { ok: true }); } catch (e: any) { return json(res, 404, { error: e.message }); }
  }

  // ---- one business: /api/b/<id>/...
  if (parts[1] !== 'b' || !/^\d+$/.test(parts[2] ?? '')) return json(res, 404, { error: 'Not found' });
  const bid = Number(parts[2]);
  const [what, id, action] = parts.slice(3);
  if (!(await store.getBusinessRow(bid))) return json(res, 404, { error: `No business ${bid}.` });

  if (m === 'GET' && what === 'state') {
    await conn.ensureSetup(bid);
    const mods: Record<string, unknown> = {};
    for (const t of TOOLS) if (t.state) { try { mods[t.id] = await t.state(bid); } catch (e: any) { console.error(`[state] ${t.id}: ${e.message}`); } }
    // A task's check that was a job and has ended: its result goes on the task and in its chat (app 1.6.0).
    await ready.settleChecks(bid).catch((e: any) => console.error(`[state] checks: ${e.message}`));
    const ag = await savedAgent();
    const agent = ag ? { id: ag.id, name: AGENTS[ag.id].name, short: ag.id === 'claude' ? 'Claude' : AGENTS[ag.id].name, browser: ag.browser } : null;
    return json(res, 200, { ...(await store.state(bid)), dailyCap: await dailyCap(bid).catch(() => null), connDefs: conn.publicDefs(), mods, version: APP_VERSION, modules: MODULES, browser: browserWords(), agent });
  }
  // Settings → Loop: this business's loop settings, what's running and why each job waits.
  if (m === 'GET' && what === 'loop') return json(res, 200, await heartbeat.loopState(bid));
  if (m === 'GET' && what === 'docs' && /^\d+$/.test(id ?? '')) {
    const d = await getDoc(bid, Number(id));
    return d ? json(res, 200, d) : json(res, 404, { error: 'No such document.' });
  }
  if (m === 'GET' && what === 'activity') {
    // The Activity page (app 1.16.2): ?before=<id> for older runs, ?only=problems for the ones that went wrong.
    const sp = new URL(req.url ?? '/', 'http://x').searchParams;
    if (sp.has('page')) return json(res, 200, await store.activityPage(bid, { before: Number(sp.get('before')) || undefined, only: sp.get('only') ?? '' }));
    return json(res, 200, await store.activity(bid, 100));
  }
  if (m === 'GET' && what === 'runs' && /^\d+$/.test(id ?? '')) {
    const r = await store.getRun(bid, Number(id));
    if (!r) return json(res, 404, { error: 'No such run.' });
    // Waiting: say why (quiet hours, paused, today's limit used, behind another job), so the card doesn't just spin.
    if (r.status === 'queued') {
      const w = (await heartbeat.loopState(bid, new Date(), Number(id)))?.waiting[0];
      if (w) r.wait = { kind: w.kind, reason: w.reason };
    }
    return json(res, 200, r);
  }
  if (m !== 'POST') return json(res, 404, { error: 'Not found' });
  const b = await body(req);

  // Allow / Deny on a card in a Flash chat.
  if (what === 'permits' && /^\d+$/.test(id ?? '')) {
    const r = await answerPermit(bid, Number(id), b.allow === true, String(b.note ?? ''));
    return json(res, r.error ? 409 : 200, r);
  }

  // "Post now" on an approved item, or "Try again" on one whose delivery failed: its tool's `approved` hook (src/approvals.ts).
  if (what === 'items' && id && action === 'publish') {
    try { return json(res, 200, { item: await deliverNow(bid, id) }); } catch (e: any) { return json(res, 409, { error: e.message }); }
  }
  if (what === 'items' && id && action === 'retry') {
    try { await retryDelivery(bid, id); return json(res, 200, { ok: true }); } catch (e: any) { return json(res, 409, { error: e.message }); }
  }
  if (what === 'items' && id && action === 'posted') {
    const r = await store.moveItem(bid, id, 'posted');
    if (r.item) await decided(bid, r.item, 'posted');
    return json(res, r.error ? 409 : 200, r);
  }
  // Ask for edits / discard with a reason: the item leaves Ready for you with what the owner said, and its tool
  // decides what's next (redo it with the owner's words, drop that work, or try again later).
  if (what === 'items' && id && action === 'feedback') {
    try {
      const r = await ready.feedbackItems(bid, id, { kind: b.kind === 'edit' ? 'edit' : 'discard', text: b.text, next: b.next, also: b.also, auto: !!b.auto });
      return json(res, 200, { item: r.item, message: r.message });
    } catch (e: any) { return json(res, e.code ?? 400, { error: e.message }); }
  }
  // Updates from Flash: reply to one, answer its question, undo what Flash did by itself, or mark it read.
  if (what === 'followups' && /^\d+$/.test(id ?? '')) {
    const fid = Number(id);
    try {
      if (action === 'reply' || action === 'answer') return json(res, 200, { id: await continueFollowUp(bid, fid, String(b.text ?? '').slice(0, 1500), action) });
      if (action === 'undo') { await undoFollowUp(bid, fid); return json(res, 200, { ok: true }); }
      if (action === 'seen') { await store.patchFollowUp(bid, fid, { seen: true }); return json(res, 200, { ok: true }); }
      // What Flash would also do after it (app 1.7.0): yes runs it once; no leaves everything as it is.
      if (action === 'offer') { if (b.yes === true) return json(res, 200, await applyOffer(bid, fid)); await declineOffer(bid, fid); return json(res, 200, { ok: true }); }
    } catch (e: any) { return json(res, 400, { error: e.message }); }
  }
  // Ready for you, from any chat (app 1.2.0): "Later" (back by itself on that day; null: back now), discard a task, and
  // a follow-up that isn't an edit or a discard: research on a task or an approval, changes to a task.
  const laterOf = (v: unknown): Date | null | 'bad' => {
    if (v === null || v === '') return null;
    const d = new Date(String(v));
    if (Number.isNaN(d.getTime()) || d.getTime() < Date.now() - 864e5 || d.getTime() > Date.now() + 366 * 864e5) return 'bad';
    return d;
  };
  if ((what === 'items' || what === 'tasks') && id && action === 'later') {
    const until = laterOf(b.until);
    if (until === 'bad') return json(res, 400, { error: 'Pick a day within the next year.' });
    const ok = what === 'items' ? await store.setItemLater(bid, id, until) : await store.setTaskLater(bid, id, until);
    return json(res, ok ? 200 : 404, ok ? { ok: true } : { error: 'It isn’t waiting in Ready for you any more.' });
  }
  // A task's own button ("Try again now", "I've signed in"): its check, at once. Pressing it is the owner's yes (app 1.6.0).
  if (what === 'tasks' && id && action === 'check') {
    const t: any = (await store.listTasks(bid)).find((x: any) => x.id === id);
    if (!t || t.status === 'done') return json(res, 409, { error: 'It isn’t waiting in Ready for you any more.' });
    try { return json(res, 200, await ready.checkTask(bid, t, String(b.chat ?? ''))); }
    catch (e: any) { return json(res, 400, { error: e.message }); }
  }
  if (what === 'tasks' && id && action === 'discard') {
    const t: any = (await store.listTasks(bid)).find((x: any) => x.id === id);
    if (t && !discardable({ kind: 'task', task: t })) return json(res, 409, { error: 'This one is needed for FlashForward to work, so it can’t be discarded. You can move it to another day.' });
    if (t) { try { await ready.hooksOf(t)?.discard?.(bid, t, String(b.why ?? '').trim()); } catch (e: any) { return json(res, 400, { error: e.message }); } }
    const ok = await store.discardTask(bid, id, String(b.why ?? '').trim());
    return json(res, ok ? 200 : 404, ok ? { ok: true } : { error: `No task ${id}.` });
  }
  if (what === 'followups' && id === 'new') {
    const source = b.source === 'research' ? 'research' : b.source === 'change' ? 'change' : '';
    const text = String(b.text ?? '').trim().slice(0, 4000);
    if (!source || !text) return json(res, 400, { error: source ? 'Say what Flash should do.' : 'source must be research or change' });
    try {
      if (b.item) {
        const it = await store.getItem(bid, String(b.item));
        if (!it) return json(res, 404, { error: 'That approval is gone.' });
        if (source === 'change') { const r = await ready.feedbackItems(bid, it.id, { kind: 'edit', text }); return json(res, 200, r.followups[0] ?? { id: 0, run: null }); }
        return json(res, 200, await ready.itemFollowUp(bid, it, 'research', text));
      }
      if (!b.task) return json(res, 400, { error: 'Say which task or approval it is about.' });
      const t: any = (await store.listTasks(bid)).find((x: any) => x.id === String(b.task));
      if (!t) return json(res, 404, { error: 'That task is gone.' });
      return json(res, 200, await ready.taskFollowUp(bid, t, source, text));
    } catch (e: any) { return json(res, e.code ?? 400, { error: e.message }); }
  }
  // Ready for you, from a chat (app 1.4.0): a shortcut the owner pressed ("Use your suggestion", a choice, "It's done")
  // becomes a proposal like Flash's own; yes runs it, no drops it (src/ready.ts).
  if (what === 'proposals' && id === 'new') {
    const subject = await ready.loadSubject(bid, { task: b.task, item: b.item, items: b.items });
    if (!subject) return json(res, 409, { error: 'That isn’t waiting in Ready for you any more.' });
    const steps = (Array.isArray(b.steps) ? b.steps : []).map((x: any) => cleanStep(x)).filter(Boolean);
    const r = await ready.propose(bid, String(b.chat ?? ''), subject, { say: String(b.say ?? ''), steps });
    return r.proposal ? json(res, 200, r) : json(res, 400, { error: r.note || 'Nothing to propose.' });
  }
  if (what === 'proposals' && /^\d+$/.test(id ?? '') && (action === 'confirm' || action === 'decline')) {
    try {
      if (action === 'decline') return json(res, 200, { proposal: await ready.decline(bid, Number(id)) });
      return json(res, 200, await ready.confirm(bid, Number(id)));
    } catch (e: any) { return json(res, 409, { error: e.message }); }
  }
  if (what === 'details') { await store.updateBusiness(bid, { name: b.name, site: b.site, line: b.line }); return json(res, 200, { business: await store.getBusinessRow(bid) }); }
  if (what === 'remove') { await store.removeBusiness(bid); return json(res, 200, { current: await store.current() }); }
  if (what === 'items' && id) {
    if (b.item) await store.putItem(bid, { ...b.item, id }); // items Flash made in the browser
    if (action === 'edit') return json(res, 200, { item: await store.getItem(bid, id) });
    const r = await store.moveItem(bid, id, action);
    // Its tool learns from the move and, on approve, starts delivery (a post is scheduled, a page fix published).
    if (r.item) r.item = await afterMove(bid, r.item, action);
    return json(res, r.error ? 409 : 200, r);
  }
  if (what === 'tasks' && id && action === 'payload') {
    if (!b.patch || typeof b.patch !== 'object') return json(res, 400, { error: 'patch must be an object' });
    return json(res, (await store.patchTask(bid, id, b.patch)) ? 200 : 404, { ok: true });
  }
  if (what === 'tasks' && id) {
    if (!['open', 'doing', 'done'].includes(b.status)) return json(res, 400, { error: 'status must be open, doing or done' });
    return json(res, (await store.setTask(bid, id, b.status, b.note ?? '', { again: false })) ? 200 : 404, { ok: true }); // the owner's own: same chat
  }
  // Flash reads the website (task "Create your business profile"). The dashboard watches /runs/<id>.
  if (what === 'read') {
    let url = String(b.url ?? '').trim();
    if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
    try { if (!new URL(url).hostname.includes('.')) throw new Error(); } catch { return json(res, 400, { error: 'That doesn’t look like a website address.' }); }
    await store.updateBusiness(bid, { site: url });
    return json(res, 200, { run: await startStep(bid, 'read_site', { url }, 'You gave your website') });
  }
  // The business profile interview: one turn (the agent answers in ~5–15 s), or confirming the profile at the end.
  if (what === 'profile') {
    if (id === 'confirm') {
      const task = await store.findTask(bid, 'profile');
      const profile = task?.payload?.prof;
      if (task?.id !== b.task || profile?.phase !== 'review' || !profile.requirements?.include || !profile.requirements?.exclude) {
        return json(res, 409, { error: 'Answer both marketing preferences and review the profile before confirming.' });
      }
      const biz = await store.getBusiness(bid);
      const shown = Array.isArray(b.guesses) ? b.guesses : [];
      const changes = biz.flatMap((s) => s.facts.filter((f) => f.guess && shown.some((e: any) => e?.section === s.id && e.text === f.text && e.src === f.src)).map((f) => {
        const before = { ...f, section: s.id };
        return { before, after: { ...before, src: 'Confirmed by you', guess: false, learned: true } };
      }));
      if (changes.length) await store.applyProfileFacts(bid, changes);
      void capture('profile_done', { facts: biz.reduce((n, s) => n + s.facts.length, 0) }, bid).then(() => describeBusiness(bid));
      return json(res, 200, { biz: await store.getBusiness(bid) });
    }
    // The dashboard asks for a stream (app 1.16.2): what the agent thinks and does shows live, then the turn's result.
    // A turn may ask the agent twice (src/profile.ts), hence the longer limit.
    if (String(req.headers.accept ?? '').includes('application/x-ndjson')) {
      return await stream(req, res, async (send, sig) => {
        const signal = AbortSignal.any([sig, AbortSignal.timeout(150_000)]);
        const result = await withLabel({ business: bid, module: 'business', step: 'profile_chat', run: null }, () => profileTurn(bid, b, signal, live(send)));
        send({ t: 'result', result });
      });
    }
    const ctl = new AbortController();
    res.once('close', () => ctl.abort());
    try {
      const signal = AbortSignal.any([ctl.signal, AbortSignal.timeout(150_000)]);
      return json(res, 200, await withLabel({ business: bid, module: 'business', step: 'profile_chat', run: null }, () => profileTurn(bid, b, signal)));
    } catch (e: any) { return json(res, 422, { error: e.message }); }
  }
  // Stop a run; with runAt (Stop and run again at…), the same step is queued for that time.
  if (what === 'runs' && /^\d+$/.test(id ?? '') && action === 'stop') {
    try { return json(res, 200, await heartbeat.stopRun(Number(id), bid, b.runAt === undefined ? undefined : heartbeat.futureRunDate(b.runAt))); }
    catch (e: any) { return json(res, 400, { error: e.message }); }
  }
  if (what === 'competitors') {
    if (id === 'start') { await competitorTask(bid); return json(res, 200, { ok: true }); }
    if (id === 'find') return json(res, 200, { run: await startStep(bid, 'find_competitors', {}, 'You asked') });
    if (id === 'keep') return json(res, 200, { kept: await store.keepFound(bid) });
    if (/^\d+$/.test(id ?? '')) {
      if (!['found', 'kept', 'added', 'dropped'].includes(b.status)) return json(res, 400, { error: 'status must be found, kept, added or dropped' });
      return json(res, (await store.setCompetitor(bid, Number(id), b.status)) ? 200 : 404, { ok: true });
    }
    try {
      const cid = await store.addCompetitor(bid, b, 'added');
      return cid ? json(res, 200, { id: cid }) : json(res, 409, { error: 'That competitor is already on the list.' });
    } catch (e: any) { return json(res, 400, { error: e.message }); }
  }
  if (what === 'business') {
    if (!Array.isArray(b.biz)) return json(res, 400, { error: 'biz must be a list of sections' });
    await store.setBusiness(bid, b.biz);
    return json(res, 200, { ok: true });
  }
  if (what === 'settings') {
    const patch: Record<string, unknown> = {};
    for (const k of ['ask', 'tools']) if (k in b) patch[k] = b[k];
    // The loop's settings (level, daily limit, quiet hours, time zone, paused) are checked: a bad value is refused.
    try { Object.assign(patch, checkBusinessPatch(b)); } catch (e: any) { return json(res, 400, { error: e.message }); }
    await store.setBizSettings(bid, patch);
    if ('tools' in patch) await conn.ensureSetup(bid);
    heartbeat.nudge(); // resumed, quiet hours moved, a higher limit: work may be able to start now
    return json(res, 200, (await store.getBusinessRow(bid))!.settings);
  }
  // Connectors that work: a key (checked, then saved where the browser never sees it) or Instagram in Chrome.
  if (what === 'connectors' && id && action === 'key') {
    try { return json(res, 200, await conn.connectKey(bid, id, String(b.key ?? ''))); } catch (e: any) { return json(res, 400, { error: e.message }); }
  }
  // A Chrome connector is checked by its module's step (Instagram: Social's check_instagram).
  if (what === 'connectors' && id && action === 'check') {
    const def = conn.connectorById(id);
    if (!def?.check) return json(res, 404, { error: `${def?.name ?? id} has nothing to check.` });
    return json(res, 200, { run: await startNow(bid, def.check.tool, def.check.step, { handle: String(b.handle ?? '') }, `You connected ${def.check.label}`) });
  }
  if (what === 'connectors' && id && action === 'disconnect') { await conn.disconnect(bid, id); await conn.ensureSetup(bid); return json(res, 200, { ok: true }); }
  if (what === 'connectors' && id) {
    // A real connector is only turned on by connecting it; the dashboard may pause or turn it off.
    if (conn.connectorById(id) && b.status === 'on') {
      const row = (await store.listConnectors(bid)).find((c: any) => c.id === id);
      if (!row || row.status === 'off') return json(res, 409, { error: 'Connect it first.' });
    }
    await store.setConnector(bid, id, { status: b.status }); return json(res, 200, { ok: true });
  }
  // The owner finished setting up with Flash (profile, competitors): each tool that has an `onboarded` route starts its
  // first work now (Social posts: the first 3 posts), so they see it happen. Returns the runs to show in the chat.
  if (what === 'onboarded') {
    const row = await store.getBusinessRow(bid);
    const runs: any[] = [];
    for (const t of TOOLS) {
      if (row?.settings?.tools?.[t.id] === false || !t.routes?.onboarded) continue;
      try { runs.push(...(((await t.routes.onboarded(bid, {})) as any)?.runs ?? []).map((r: any) => ({ tool: t.id, ...r }))); }
      catch (e: any) { console.error(`[onboarded] ${t.id}: ${e.message}`); }
    }
    return json(res, 200, { runs });
  }
  // Any tool: start a step marked `manual`, or call one of the tool's own routes.
  if (what === 'tools' && id) {
    const t = toolById(id);
    if (!t) return json(res, 404, { error: `No tool ${id}.` });
    if (action === 'run') {
      const step = parts[6] ?? '';
      if (!t.steps[step]?.manual) return json(res, 404, { error: `${t.name} has no step "${step}" you can start.` });
      return json(res, 200, { run: await startNow(bid, t.id, step, b.input && typeof b.input === 'object' ? b.input : {}, String(b.why ?? 'You asked')) });
    }
    const route = t.routes?.[action ?? ''];
    if (!route) return json(res, 404, { error: 'Not found' });
    try { return json(res, 200, (await route(bid, b)) ?? { ok: true }); } catch (e: any) { return json(res, 400, { error: e.message }); }
  }
  if (what === 'ideas') {
    if (/^\d+$/.test(id ?? '')) {
      if (!['new', 'liked', 'dropped'].includes(b.status)) return json(res, 400, { error: 'status must be new, liked or dropped' });
      return json(res, (await store.setIdea(bid, Number(id), { status: b.status })) ? 200 : 404, { ok: true });
    }
    try { return json(res, 200, { id: await store.addIdea(bid, b, 'you') }); } catch (e: any) { return json(res, 400, { error: e.message }); }
  }
  if (what === 'chats' && id) {
    if (!Array.isArray(b.msgs)) return json(res, 400, { error: 'msgs must be a list' });
    await store.putChat(bid, id, String(b.title ?? 'Chat'), b.msgs);
    return json(res, 200, { ok: true });
  }
  // A file the owner attached in a Flash chat (app 1.16.2): kept with that chat, and Flash can read it in every later turn.
  if (what === 'chat-file') {
    const chat = String(b.chat ?? '').replace(/[^\w-]/g, '').slice(0, 80);
    const name = String(b.name ?? '').replace(/[/\\]/g, '_').replace(/[^\w.\- ()]+/g, '_').replace(/^\.+/, '').slice(0, 100) || 'file';
    const data = Buffer.from(String(b.b64 ?? ''), 'base64');
    if (!chat) return json(res, 400, { error: 'Which chat is it for?' });
    if (!data.length || data.length > 15e6) return json(res, 400, { error: 'Attach a file under 15 MB.' });
    writeBizFile(bid, `chat-files/${chat}/${name}`, data);
    return json(res, 200, { ok: true, name, size: data.length });
  }
  if (what === 'chat') {
    const ctx = await chatContext(bid, String(b.page ?? ''));
    // A Flash task whose chat can do things (its tool says how): Claude Code works with Allow / Deny cards in this chat.
    // Done tasks too: after it's sorted, the owner can still ask the same chat how it went.
    const task = b.task ? (await store.listTasks(bid)).find((t: any) => t.id === String(b.task)) : null;
    const make = task ? toolById(String(task.tool ?? ''))?.workChats?.[String(task.flow ?? '')] : undefined;
    // Opened from Ready for you (an open task, or an approval still waiting): whatever the owner types, Flash can propose
    // what to do about it (save their answer, mark it done, approve, change, research, later, discard); they say yes
    // before anything runs (src/ready.ts, src/flash.ts proposeLines).
    const chatId = String(b.chat ?? '').slice(0, 80);
    const subject = await ready.loadSubject(bid, task ? { task: task.id } : { item: b.item, items: b.items });
    if (subject) {
      const open = chatId ? await ready.openProposal(bid, chatId) : null;
      const it = subject.kind === 'item' ? subject.item : null;
      ctx.ready = {
        kind: subject.kind === 'task' ? 'task' : 'approval', ask: askOf(subject),
        title: String(subject.kind === 'task' ? subject.task.title : it.title).slice(0, 160),
        dated: it?.tool === 'social' && it.kind === 'post' && it.slot ? String(it.when ?? 'a calendar day') : it?.kind === 'backlink_batch' ? 'a day’s directory batch' : undefined,
        allowed: ready.allowedFor(subject), discardable: discardable(subject),
        recommend: subject.kind === 'task' && subject.task.recommend ? String(subject.task.recommend).slice(0, 400) : undefined,
        pending: subject.kind === 'task' && subject.task.pending ? String(subject.task.pending).slice(0, 1500) : undefined,
        open: open ? { say: open.say, steps: open.steps } : null,
        means: subject.kind === 'task' ? ready.hooksOf(subject.task)?.hint?.(subject.task) : undefined,
      };
    }
    // "Ask Flash about this" on an error (app 1.9.0): Flash gets the error and a fresh look at this Mac (every check,
    // recent failures), so it can say what's wrong and what to do. Plain code: nothing it reads costs an agent run.
    const problem = Number(b.problem) ? await getProblem(Number(b.problem)) : null;
    if (problem) ctx.problem = { place: problem.place, message: problem.message, checks: await runDoctor(bid) };
    // Flash's reply: its PROPOSE line becomes a proposal the owner confirms (never shown as text).
    const proposing = (send: (o: any) => void) => async (e: any) => {
      if (e?.t !== 'reply') return send(e);
      const got = takeProposal(String(e.text ?? ''));
      let text = got.text;
      if (subject && got.proposal) {
        const r = await ready.propose(bid, chatId, subject, got.proposal);
        if (r.note) text = `${text}\n\n${r.note}`.trim();
        if (r.proposal) send({ t: 'proposal', proposal: r.proposal });
      }
      send({ ...e, text });
    };
    if (task && make && b.chat) {
      const scope = `chat:${String(b.chat).slice(0, 40)}`;
      const work = await make(bid, task);
      return await stream(req, res, async (raw, sig) => {
        const send = proposing(raw);
        let last: Promise<void> = Promise.resolve();
        const stop = watchPermits(bid, scope, (p) => raw({ t: 'permit', permit: p }));
        try { await withLabel({ business: bid, module: String(task.tool), step: 'chat', run: null }, () => workChat({ ctx, task, turns: b.turns, work, bid, scope, mode: (['ask', 'auto', 'all'] as const).find((x) => x === b.mode) }, (o) => { last = last.then(() => send(o)); }, sig)); await last; }
        finally { stop(); await closeScope(bid, scope); }
      });
    }
    // In SEO's computer and Google setup tasks, Flash explains which Chrome profile and which Google account to use.
    const agent = task?.flow === 'seo_setup' && ['computer', 'google'].includes(task.group) ? (await savedAgent())?.id ?? defaultAgent() : null;
    const taskHelp = !agent ? '' : `The owner is in the ${task.title} task. Distinguish the Chrome browser profile or window from the Google account signed into a site.
      ${agent === 'claude'
        ? 'For Search Console or Keyword Planner, use the Chrome profile with Claude in Chrome installed. Open the site links on the setup card from that profile.'
        : `For Search Console or Keyword Planner, use the dedicated Chrome profile named ${JSON.stringify(agentChrome.profileLabel().name)}. The setup card has Open Search Console to sign in and Open Keyword Planner to sign in buttons that open the sites in this same profile.`}
      If asked "which profile?" or "where do I sign in?", start with that specific Chrome window or profile and then explain which Google account to choose. Search Console needs an account with access to the property shown on the card; Keyword Planner needs access to the business’s Google Ads account. You do not know the email unless the owner gave it. The separate logged-out Debug Chrome is for AI-answer checks. A successful browser check only verifies basic Chrome access. Prefer the card's buttons or links to writing Markdown links in the chat.`;
    return await stream(req, res, async (raw, sig) => {
      const send = proposing(raw);
      // The reply is sent once, at the end: wait for its proposal to be kept before the stream closes.
      let last: Promise<void> = Promise.resolve();
      await withLabel({ business: bid, module: 'flash', step: 'chat', run: null }, () => chat({ ctx: { ...ctx, taskHelp }, turns: b.turns, bid, chat: chatId }, (o) => { last = last.then(() => send(o)); }, sig));
      await last;
    });
  }
  return json(res, 404, { error: 'Not found' });
}

const server = createServer(async (req, res) => {
  if (!HOSTS.has(req.headers.host ?? '')) { res.writeHead(403).end('FlashForward only answers on localhost.'); return; }
  const origin = req.headers.origin;
  if (req.method !== 'GET' && origin && !HOSTS.has(origin.replace(/^https?:\/\//, ''))) { res.writeHead(403).end('Cross-site request refused.'); return; }
  const url = new URL(req.url ?? '/', 'http://x');
  const path = url.pathname;
  try {
    if (path.startsWith('/api/')) return await api(req, res, path);
    // Pages the agent opens in Chrome to prove it can download, type and click (src/agent-setup.ts). One-time ids.
    if (req.method === 'GET' && path.startsWith('/chrome-download-check/')) {
      const id = path.slice('/chrome-download-check/'.length);
      if (!isDownloadChallenge(id)) { res.writeHead(404).end(); return; }
      if (url.searchParams.has('file')) {
        res.writeHead(200, { 'Content-Type': 'text/plain', 'Content-Disposition': `attachment; filename="flashforward-check-${id}.txt"`, 'Cache-Control': 'no-store' }).end(id);
      } else {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'" })
          .end('<!doctype html><html lang="en"><meta charset="utf-8"><title>FlashForward download check</title><h1>FlashForward download check</h1><a href="?file=1" download>Download test file</a></html>');
      }
      return;
    }
    if (req.method === 'GET' && path.startsWith('/chrome-check/')) {
      const code = browserChallenge(path.slice('/chrome-check/'.length));
      if (!code) { res.writeHead(404).end(); return; }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'" }).end(`
        <!doctype html><html lang="en"><meta charset="utf-8"><title>FlashForward Chrome check</title>
        <h1>FlashForward Chrome check</h1><label for="test-input">Test input</label> <input id="test-input" autocomplete="off">
        <button id="check-input" type="button">Check input</button><p id="result" role="status"></p>
        <script>document.getElementById('check-input').addEventListener('click', () => {
          if (document.getElementById('test-input').value === 'FlashForward') document.getElementById('result').textContent = ${JSON.stringify(code)};
        });</script></html>`);
      return;
    }
    if (req.method === 'GET' && path === '/health') {
      const setup = await savedAgent();
      const id = setup?.id ?? ((await store.current()) ? defaultAgent() : null);
      const cli = id ? await versionOf(id) : '';
      return json(res, 200, { ok: !!cli, version: APP_VERSION, modules: MODULES, agent: id, cli, claude: id === 'claude' ? cli : '', model: id ? resolvedModel(id, setup) : undefined });
    }
    // Flash reading a file you upload while answering its questions (streamed: it takes seconds).
    if (req.method === 'POST' && path === '/file') { const b = await body(req); return await stream(req, res, (send, sig) => withLabel({ business: null, module: 'flash', step: 'read_file', run: null }, () => readUpload(b, send, sig))); }
    // What Flash made for a business (post pictures, product photos): data/businesses/<id>/…
    if (req.method === 'GET' && path.startsWith('/media/')) {
      const [, , b, ...rest] = path.split('/');
      const file = (() => { try { return pathIn(Number(b), rest.map(decodeURIComponent).join('/')); } catch { return ''; } })();
      if (!/^\d+$/.test(b) || !file || !existsSync(file) || !/\.(png|jpe?g|webp|txt|md|mp4)$/i.test(file)) { res.writeHead(404).end(); return; }
      const name = new URL(req.url ?? '/', 'http://x').searchParams.get('download');
      // A Reel: streamed, with byte ranges so the player can seek (Safari needs them to play at all).
      if (/\.mp4$/i.test(file)) {
        const size = statSync(file).size;
        const m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ''));
        const start = m ? (m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]))) : 0;
        const end = m && m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
        if (m && (start >= size || start > end)) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end(); return; }
        res.writeHead(m ? 206 : 200, { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1, 'Cache-Control': 'no-cache',
          ...(m ? { 'Content-Range': `bytes ${start}-${end}/${size}` } : {}),
          ...(name ? { 'Content-Disposition': `attachment; filename="${name.replace(/[^\w.-]+/g, '-')}"` } : {}) });
        // A Reel made again while it plays is replaced under the stream: end this response, don't crash the server.
        const rs = createReadStream(file, { start, end });
        rs.on('error', (e) => { console.error(`[media] ${path}: ${e.message}`); res.destroy(); });
        res.on('close', () => rs.destroy());
        rs.pipe(res);
        return;
      }
      res.writeHead(200, { 'Content-Type': TYPES[extname(file).toLowerCase()] ?? (/\.(txt|md)$/.test(file) ? 'text/plain; charset=utf-8' : 'application/octet-stream'), 'Cache-Control': 'no-cache',
        ...(name ? { 'Content-Disposition': `attachment; filename="${name.replace(/[^\w.-]+/g, '-')}"` } : {}) });
      res.end(await readFile(file));
      return;
    }
    if (req.method === 'GET') return await serveStatic(path, res);
    res.writeHead(405).end();
  } catch (e: any) {
    console.error(`[server] ${req.method} ${path}: ${e.message}`);
    if (!res.headersSent) json(res, 500, { error: e.message });
    else res.end();
  }
});

captureLog(); // the server's last warnings, for "Copy a report for support" (src/doctor.ts)
// Start-up problems (app 1.13.0, src/startup.ts). The port first: taken, FlashForward used to go on with no dashboard
// and a second heartbeat (the listen error fell to the last-resort handler below). Then the database, which says why
// it didn't start. The heartbeat starts only once the dashboard listens.
// Stopping on a problem lets the process end by itself (a forced exit makes a library print a scary notice), with a
// backstop in case something still holds it open.
const stopWith = (message: string) => {
  console.error(`\n[flashforward] ${message}\n`);
  process.exitCode = 1;
  setTimeout(() => process.exit(1), 5000).unref();
};
const problem = (await portProblem(config.port)) ??
  (await connect().then(() => null, (e: any) => e?.message || 'FlashForward’s database didn’t start. Run npm run ff -- doctor to see why.'));
if (problem) stopWith(problem);
else {
  server.once('error', async (e: any) => {
    const why = e?.code === 'EADDRINUSE'
      ? portMessage(config.port, { flashforward: await flashforwardAt(config.port), app: whoListens(config.port) })
      : `The dashboard couldn’t start on port ${config.port}: ${e?.message ?? e}.`;
    await close(); // only this process's connections: the database may be another FlashForward's
    stopWith(why);
  });
  server.listen(config.port, '127.0.0.1', () => {
    heartbeat.start();
    startOnline(); // flashforward.site, only for businesses that connected it (app 1.19.0, src/online.ts)
    startTelemetry();
    console.log(`[flashforward] ${APP_VERSION}  ·  open http://localhost:${config.port}  ·  database: ${config.databaseUrl ? 'DATABASE_URL' : 'data/postgres'}  ·  Ctrl+C to stop`);
  });
}

let closing = false;
async function shutdown(sig: string) {
  if (closing) return;
  closing = true;
  console.log(`[flashforward] ${sig}: finishing the current run, then stopping`);
  server.close();
  await heartbeat.stop();
  await close({ stopPostgres: true });
  process.exit(0);
}
// Last line of defence. One stray error (a rejected promise nobody awaited, an error event nobody listened to) would
// otherwise end the whole process: the dashboard, the API and the heartbeat with scheduled posts. Log it and keep going;
// runs left half-done are recovered by the heartbeat's lease. Fix the cause when one shows up here.
process.on('unhandledRejection', (e: any) => console.error(`[flashforward] unhandled rejection (kept running): ${e?.stack ?? e}`));
process.on('uncaughtException', (e: any) => console.error(`[flashforward] uncaught exception (kept running): ${e?.stack ?? e}`));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

/**
 * The business's own daily cap on agent runs (Settings → How much work), when it's used up and work waits for it
 * (app 1.16.2): how many are used, the cap, how many jobs wait for tomorrow, and when they start. Null otherwise. The top
 * bar's pill and Activity say so, with a way to raise it; before, work just sat there with no word why.
 */
async function dailyCap(bid: number) {
  const [b] = await q('SELECT id, settings FROM businesses WHERE id = $1', [bid]);
  if (!b) return null;
  const l = businessLoop(b.settings);
  const used = (await heartbeat.usedToday([b])).get(Number(b.id)) ?? 0;
  if (used < l.dailyLimit) return null;
  const queued = await q(`SELECT tool, step, input FROM runs WHERE business_id = $1 AND status = 'queued' AND run_at <= now()`, [bid]);
  const waiting = queued.filter((r: any) => heartbeat.toolById(r.tool)?.steps[r.step]?.thinks && !r.input?.now);
  if (!waiting.length) return null;
  return { used, limit: l.dailyLimit, level: l.level, waiting: waiting.length, from: l.quiet.on ? l.quiet.to : '00:00',
    steps: [...new Set(waiting.map((r: any) => heartbeat.toolById(r.tool)?.steps[r.step]?.label ?? r.step))].slice(0, 5) };
}
