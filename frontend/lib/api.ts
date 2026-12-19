// The dashboard's link to the FlashForward server (same origin, so no CORS and no ports to configure).
//
// Approvals move through explicit calls (approve, discard, …) because the server checks the move.
// Everything else the dashboard changes in memory (Your business, Flash tasks, settings, connectors, chats)
// is synced after each render: sync() compares with what the server last confirmed and sends only the differences.
// Every call is for one business; `use(id)` switches which.
/* eslint-disable @typescript-eslint/no-explicit-any */

type Toast = (msg: string, icon?: string) => void;
let toast: Toast = (m) => console.warn(m);
export const onError = (fn: Toast) => { toast = fn; };

async function call(path: string, body?: unknown): Promise<any> {
  const res = await fetch(path, body === undefined ? undefined : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `The server answered ${res.status}.`);
  return data;
}
const quiet = (p: Promise<unknown>) => p.catch((e) => toast(`Couldn’t save: ${e.message}`, 'alert'));

let bid = 0;
const b = (path: string) => `/api/b/${bid}${path}`;
/** The business every call below is for. */
export const use = (id: number) => { bid = id; last = null; };
export const businessId = () => bid;

// The agent CLI and its Chrome, for every business (src/agent-setup.ts).
export type ModelOption = { id: string; name: string; desc: string };
export type AgentChoice = { id: 'agy' | 'codex' | 'claude'; name: string; login: string; install: string; installed: boolean; defaultModel: string; models: ModelOption[] };
export type AgentSetup = { id: AgentChoice['id']; version: string; browser: 'pending' | 'connected' | 'skipped'; revision: string; model?: string; effort?: Effort };
export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';
export type EffortOption = { id: Effort; name: string; desc: string };
export type ChainLink = { id: string; label: string; ok: boolean | null; say: string; fix: string; action?: 'download_chrome' | 'open_chrome' | 'open_extension' | 'open_other_extensions' | 'copy_link_command' | 'update_claude' | 'check' };
/** The owner's browser (app 1.16.0): Chrome or Edge; `chosen` is null until they pick (then it's whichever is here). */
export type BrowserInfo = { id: 'chrome' | 'edge'; name: string; short: string; chosen: 'chrome' | 'edge' | null; installed: ('chrome' | 'edge')[]; download: string };
export type AgentState = { agent: AgentSetup | null; choices: AgentChoice[]; efforts?: EffortOption[]; defaultEffort?: Effort; chromeProfile?: { name: string; named: boolean }; chrome?: boolean; chain?: ChainLink[] | null; browser?: BrowserInfo };
/** The Chrome chain's buttons (app 1.10.0): FlashForward opens Chrome, Claude in Chrome's page, or itself in Chrome. */
export const chromeAction = (action: 'open_chrome' | 'open_extension' | 'open_in_chrome' | 'open_other_extensions'): Promise<AgentState> => call('/api/agent', { action });
/** Chrome or Edge for everything (app 1.16.0). */
export const chooseBrowser = (browser: 'chrome' | 'edge'): Promise<AgentState> => call('/api/agent', { action: 'browser', browser });
export const agents = (): Promise<AgentState> => call('/api/agent');
export const connectAgent = (id: AgentChoice['id'], model?: string): Promise<AgentState> => call('/api/agent', { action: 'connect', id, model });
export const setAgentModel = (model: string, revision: string): Promise<AgentState> => call('/api/agent', { action: 'model', model, revision });
export const setAgentEffort = (effort: Effort, revision: string): Promise<AgentState> => call('/api/agent', { action: 'effort', effort, revision });
export const configureChrome = (action: 'check' | 'skip' | 'open', revision: string): Promise<AgentState> => call('/api/agent', { action, revision });
// The safety net (app 1.9.0, src/doctor.ts): every check of this Mac, the support report, an error the owner met.
export type DoctorCheck = { id: string; label: string; status: 'ok' | 'warn' | 'fail' | 'info'; note: string; fix?: string };
/** Usage the FlashForward team sees (app 1.18.0, src/telemetry.ts): on unless the owner turns it off. */
export type Telemetry = { on: boolean; setting: boolean; envOff: boolean };
export const telemetry = (): Promise<Telemetry> => call('/api/telemetry');
export const setTelemetry = (on: boolean): Promise<Telemetry> => call('/api/telemetry', { on });
export const doctor = (): Promise<{ checks: DoctorCheck[] }> => call(`/api/doctor${bid ? `?business=${bid}` : ''}`);
export const supportReport = (): Promise<{ text: string }> => call(`/api/doctor/report${bid ? `?business=${bid}` : ''}`);
export const noteProblem = (p: { place: string; message: string; code?: string; asked?: boolean }): Promise<{ id: number }> => call('/api/problems', { ...p, business: bid || null });

export const businesses = () => call('/api/businesses');
/** A new business; `settings` (app 1.16.2): the modules it starts with (`tools`), `level` and `dailyLimit`. */
export const addBusiness = (name: string, site = '', settings: Record<string, unknown> = {}) => call('/api/businesses', { name, site, settings });
export const setCurrent = (id: number) => call('/api/current', { id });
export const loadState = () => call(b('/state'));
/** The Activity page (app 1.16.2): runs 50 at a time, newest first, or only the ones that went wrong; problems met elsewhere. */
export const activityPage = (before?: number, only = ''): Promise<{ runs: any[]; problems: any[]; more: boolean; limit: AgentLimit | null }> =>
  call(b(`/activity?page=1${before ? `&before=${before}` : ''}${only ? `&only=${only}` : ''}`));
/** The business's daily cap on agent runs, when it's used and work waits for it (app 1.16.2). */
export type DailyCap = { used: number; limit: number; level: string; waiting: number; from: string; steps: string[] };
/** The agent CLI's usage limit while it's on (app 1.16.2). */
export type AgentLimit = { until: string; at: string; agent: string; said: string; jobs: number };
/** Settings → Loop: this business's loop, what's running and why each job waits. */
export const loadLoop = () => call(b('/loop'));
/** Engine settings, for every business: jobs at once per lane, how often to check and plan. */
export const saveEngine = (patch: Record<string, number>) => call('/api/engine', patch);
export const saveDetails = (d: { name?: string; site?: string; line?: string }) => quiet(call(b('/details'), d));
export const removeBusiness = () => call(b('/remove'), {});
export const moveItem = (id: string, action: 'approve' | 'discard' | 'unapprove' | 'restore' | 'edit', item?: any) =>
  quiet(call(b(`/items/${encodeURIComponent(id)}/${action}`), { item }));
/** Ask for edits, or discard with a reason and what Flash should do next (redo | skip | later). */
export const itemFeedback = (id: string, body: { kind: 'edit' | 'discard'; text: string; next?: string; also?: string[]; auto?: boolean }) =>
  call(b(`/items/${encodeURIComponent(id)}/feedback`), body);
/** Allow / Deny on a card where Claude Code asked to run something (src/permits.ts). */
export const permit = (id: number, allow: boolean, note = '') => call(b(`/permits/${id}`), { allow, note });
/** Updates from Flash: reply to one, answer its question, undo what Flash did by itself, or mark it read. */
/** A task's own button ("Try again now", "I've signed in"): its check, at once (app 1.6.0). */
export const checkTask = (id: string, chat: string): Promise<{ receipts: string[]; text: string; closed: boolean; run?: number }> => call(b(`/tasks/${encodeURIComponent(id)}/check`), { chat });
export const followUp = (id: number, action: 'reply' | 'answer' | 'undo' | 'seen', text = '') => call(b(`/followups/${id}/${action}`), { text });
/** What Flash would also do after a follow-up (app 1.7.0): yes runs it, no drops it. */
export const followUpOffer = (id: number, yes: boolean) => call(b(`/followups/${id}/offer`), { yes });
/** Ready for you, from any chat: "Later" (null: back now), discard a task, and research or changes as a follow-up. */
export const later = (what: 'tasks' | 'items', id: string, until: string | null) => call(b(`/${what}/${encodeURIComponent(id)}/later`), { until });
export const reopenTask = (id: string) => call(b(`/tasks/${encodeURIComponent(id)}`), { status: 'open', note: '' });
export const discardTask = (id: string, why = '') => call(b(`/tasks/${encodeURIComponent(id)}/discard`), { why });
export const newFollowUp = (body: { source: 'research' | 'change'; text: string; task?: string; item?: string }): Promise<{ id: number; run: number | null }> => call(b('/followups/new'), body);
/** Ready for you, from a chat (app 1.4.0): a shortcut becomes a proposal; the owner's yes runs it, no drops it. */
export const newProposal = (body: { chat: string; task?: string; item?: string; items?: string[]; say: string; steps: unknown[] }) => call(b('/proposals/new'), body);
export const confirmProposal = (id: number) => call(b(`/proposals/${id}/confirm`), {});
export const declineProposal = (id: number) => call(b(`/proposals/${id}/decline`), {});
/** Where Flash's replies stream from (NDJSON). */
export const chatPath = () => b('/chat');

// Flash's work on the server: start it, watch it (one run), stop it.
export const read = (url: string): Promise<{ run: number }> => call(b('/read'), { url });
export const run = (id: number) => call(b(`/runs/${id}`));
/** The owner finished setting up with Flash: each tool starts its first work (Social posts: the first 3 posts). */
export const onboarded = (): Promise<{ runs: { run: number; title: string; tool: string }[] }> => call(b('/onboarded'), {});
export const stopRun = (id: number) => quiet(call(b(`/runs/${id}/stop`), {}));
/** Stop a job (waiting or running) and queue the same work again at `runAt` (an ISO time, in the future). */
export const moveRun = (id: number, runAt: string): Promise<{ ok: boolean; next?: { id: number; run_at: string } }> => call(b(`/runs/${id}/stop`), { runAt });
// The business profile interview (src/profile.ts): one turn, and confirming the profile at the end.
export type ProfileAction = 'start' | 'answer' | 'skip' | 'later' | 'after-read' | 'after-file';
export type ProfileTurn = { reply: string; website: string; ready: boolean; resolved: boolean; applied: number; receipts?: string[]; biz?: any[];
  question: { section: string; q: string; type: 'website' | 'text' | 'file'; why: string; done: string; options?: string[] } | null };
export const profileTurn = (turn: { task: string; phase: string; action: ProfileAction; message: string; question?: string;
  deferred?: string[]; history?: { from: string; text: string }[] }): Promise<ProfileTurn> => call(b('/profile'), turn);
/** The same turn, streamed (app 1.16.2): `onEvent` gets what the agent thinks and does, then the turn's result. */
export async function profileTurnLive(turn: Parameters<typeof profileTurn>[0], onEvent: (e: any) => void, signal?: AbortSignal): Promise<ProfileTurn> {
  const res = await fetch(b('/profile'), { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson' }, body: JSON.stringify(turn), signal });
  if (!res.ok || !res.body) { const d = await res.json().catch(() => ({})); throw new Error(d.error || `The server answered ${res.status}.`); }
  const rd = res.body.getReader(), dec = new TextDecoder();
  let buf = '', result: ProfileTurn | null = null, error = '';
  const line = (l: string) => {
    if (!l.trim()) return;
    let e: any; try { e = JSON.parse(l); } catch { return; }
    if (e.t === 'result') result = e.result; else if (e.t === 'error') error = e.msg; else onEvent(e);
  };
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split('\n'); buf = lines.pop() ?? '';
    lines.forEach(line);
  }
  line(buf);
  if (!result) throw new Error(error || 'Your agent didn’t answer. Try again.');
  return result;
}
/** A file attached in a Flash chat (app 1.16.2): kept with the chat for Flash to read. */
export const chatFile = (chat: string, name: string, b64: string): Promise<{ name: string; size: number }> => call(b('/chat-file'), { chat, name, b64 });
export const confirmProfile = (task: string, guesses: { section: string; text: string; src: string }[]): Promise<{ biz: any[] }> =>
  call(b('/profile/confirm'), { task, guesses });
/** Merge into a Flash task's saved state (where the task is). */
export const patchTask = (id: string, patch: Record<string, unknown>) => quiet(call(b(`/tasks/${encodeURIComponent(id)}/payload`), { patch }));

// Competitors
export const startCompetitors = () => call(b('/competitors/start'), {});
export const findCompetitors = (): Promise<{ run: number }> => call(b('/competitors/find'), {});
export const keepFound = () => call(b('/competitors/keep'), {});
export const addCompetitor = (r: { name: string; site?: string; instagram?: string }): Promise<{ id: number }> => call(b('/competitors'), r);
export const setCompetitor = (id: number, status: string) => quiet(call(b(`/competitors/${id}`), { status }));

// Connectors that work: a key is sent once and never comes back; Instagram is checked in your Chrome (a run).
export const connectKey = (id: string, key: string): Promise<{ account: string }> => call(b(`/connectors/${encodeURIComponent(id)}/key`), { key });
export const checkInstagram = (handle: string): Promise<{ run: number }> => call(b('/connectors/instagram/check'), { handle });
export const disconnect = (id: string) => call(b(`/connectors/${encodeURIComponent(id)}/disconnect`), {});

// Social posts
export const addIdea = (i: { title: string; angle?: string; format?: string }): Promise<{ id: number }> => call(b('/ideas'), i);
export const setIdea = (id: number, status: string) => quiet(call(b(`/ideas/${id}`), { status }));
/** Approve, and get the item back (a post may be scheduled to go up on Instagram). */
export const approve = (id: string, item?: any) => call(b(`/items/${encodeURIComponent(id)}/approve`), { item });
export const publishPost = (id: string) => call(b(`/items/${encodeURIComponent(id)}/publish`), {});
export const retryPost = (id: string) => call(b(`/items/${encodeURIComponent(id)}/retry`), {});
export const posted = (id: string) => call(b(`/items/${encodeURIComponent(id)}/posted`), {});
/** One document Flash wrote (research, a report, lessons), with its markdown. */
export const doc = (id: number) => call(b(`/docs/${id}`));

// Any tool (see lib/modules/): start one of its manual steps, or call one of its own routes.
export const runStep = (tool: string, step: string, input: Record<string, unknown> = {}): Promise<{ run: number }> =>
  call(b(`/tools/${encodeURIComponent(tool)}/run/${encodeURIComponent(step)}`), { input });
export const toolCall = (tool: string, name: string, body: unknown = {}) => call(b(`/tools/${encodeURIComponent(tool)}/${encodeURIComponent(name)}`), body);

// ---------------------------------------------------------------- sync of everything else
const keyOf = (x: unknown) => JSON.stringify(x);
const facts = (biz: any[]) => biz.map((s) => ({ id: s.id, facts: s.facts.filter((f: any) => f.text?.trim()).map((f: any) => ({ text: f.text, src: f.src ?? '', guess: !!f.guess, learned: !!f.learned })) }));
const settings = (S: any) => ({ level: S.level, dailyLimit: S.dailyLimit, quiet: S.quiet, tz: S.tz, ask: S.ask, paused: S.paused, tools: Object.fromEntries(S.tools.map((t: any) => [t.id, !!t.on])) });
const tasks = (S: any) => Object.fromEntries(S.tasks.map((t: any) => [t.id, `${t.status}|${t.note ?? ''}`]));
const conns = (S: any) => Object.fromEntries(S.conns.map((c: any) => [c.id, c.on ? (c.paused ? 'paused' : 'on') : 'off']));
// Chats are saved without what only lives in this tab (live run cards, the typing state).
const chats = (S: any) => Object.fromEntries(S.chats.map((c: any) => [c.id, keyOf([c.title, c.msgs.length, c.msgs.at(-1)])]));

let last: { biz: string; settings: string; tasks: Record<string, string>; conns: Record<string, string>; chats: Record<string, string> } | null = null;
let timer = 0;

/** Your business was just reloaded from the server: that's what it has now. */
export function rebase(S: any) { if (last) last.biz = keyOf(facts(S.biz)); }

/** Save settings right away (e.g. toggling a module) and update the sync baseline so sync() doesn't double-send. */
export function saveSettings(S: any) {
  const s = settings(S);
  if (last) last.settings = keyOf(s);
  return call(b('/settings'), s);
}

/** Remember the server's view, right after loading. */
export function baseline(S: any) {
  last = { biz: keyOf(facts(S.biz)), settings: keyOf(settings(S)), tasks: tasks(S), conns: conns(S), chats: chats(S) };
}

export function sync(S: any) {
  if (!last) return;
  clearTimeout(timer);
  const forBid = bid;
  timer = window.setTimeout(() => {
    if (!last || forBid !== bid) return;
    const bz = facts(S.biz);
    if (keyOf(bz) !== last.biz) { last.biz = keyOf(bz); quiet(call(b('/business'), { biz: bz })); }
    const s = settings(S);
    if (keyOf(s) !== last.settings) { last.settings = keyOf(s); quiet(call(b('/settings'), s)); }
    const t = tasks(S);
    for (const [id, v] of Object.entries(t)) {
      if (last.tasks[id] === v) continue;
      const [status, ...note] = v.split('|');
      quiet(call(b(`/tasks/${encodeURIComponent(id)}`), { status, note: note.join('|') }));
    }
    last.tasks = t;
    const c = conns(S);
    for (const [id, v] of Object.entries(c)) if (last.conns[id] !== v) quiet(call(b(`/connectors/${encodeURIComponent(id)}`), { status: v }));
    last.conns = c;
    const ch = chats(S);
    for (const [id, v] of Object.entries(ch)) {
      if (last.chats[id] === v) continue;
      const chat = S.chats.find((x: any) => x.id === id);
      if (chat) quiet(call(b(`/chats/${encodeURIComponent(id)}`), { title: chat.title, msgs: chat.msgs }));
    }
    last.chats = ch;
  }, 300);
}
