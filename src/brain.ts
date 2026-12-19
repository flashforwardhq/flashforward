// The brain: the agent CLI that does the thinking, run as a subprocess on your own login.
//
// The owner picks the agent CLI (src/agents.ts): Claude Code, Codex or Antigravity. Each runs isolated: no saved
// session, an empty temp folder, and only the tools a step asks for. Claude Code with --safe-mode (no CLAUDE.md, hooks,
// skills, plugins or MCP servers of the user's own); Codex and Antigravity read-only (src/other-agents.ts).
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { config } from './config.ts';
import { recordUse } from './usage.ts';
import { PERMIT_TOKEN } from './permits.ts';
import { APP_TOOLS_TOKEN } from './app-tools.ts';
import { AGENTS, defaultAgent, resolvedEffort, resolvedModel, savedAgent, type AgentId, type Effort } from './agents.ts';
import { thinkWithCli } from './other-agents.ts';
import { agentExitMessage } from './startup.ts';
import { agentChrome, agentDownloads } from './chrome.ts';
import type { ChromeInteraction } from './chrome-session.ts';

export type BrainEvent =
  | { t: 'text'; text: string }
  /** What the agent thought before acting, when its CLI shows it (app 1.16.2): the chat's live block. */
  | { t: 'thinking'; text: string }
  | { t: 'tool'; id: string; name: string; input: any }
  | { t: 'tool_done'; id: string; ok: boolean; text?: string }
  | { t: 'done'; ms: number; ok: boolean };

export type ThinkOptions = {
  prompt: string;
  /** Claude Code tool names, comma-separated (e.g. "WebFetch" or "Read"). Empty means no tools. */
  tools?: string;
  /** Claude in Chrome tools to allow (short names like "navigate"), in your own logged-in Chrome. Empty means no browser. */
  chrome?: string[];
  /** Origins and actions allowed for Chrome tasks that request interactive controls. */
  chromeInteraction?: ChromeInteraction;
  /** Temporary local page used only to verify the Chrome connection. */
  chromeProbe?: string;
  /** Files to place in the run's empty folder before it starts, by name. */
  files?: Record<string, Buffer | string>;
  /** Folders Claude may also read (e.g. the website's code), with read-only tools like Read, Grep and Glob. */
  dirs?: string[];
  model?: string;
  /** Claude Code's effort level; defaults to the owner's choice (Settings → Agent and Chrome), else medium. */
  effort?: Effort;
  /** Tools Claude Code may use without asking (e.g. "Bash(git status:*)"). Defaults to every tool in `tools`. */
  allow?: string[];
  /** Ask the owner instead of refusing: anything not in `allow` is routed to FlashForward (src/permits.ts) and shown in
   *  that scope ('chat:<id>') as an Allow / Deny card. Without it, anything not allowed is simply refused. */
  ask?: { bid: number; scope: string };
  /** How much Claude Code may do without asking (the owner picks it per chat, next to the message box):
   *  ask   every change asks the owner (Claude Code's "manual" mode)
   *  auto  Claude Code's own safety check lets safe actions run and asks the owner only for risky ones ("auto")
   *  all   nothing asks ("bypassPermissions"); still confined to `dirs` by the prompt, not by Claude Code */
  mode?: 'ask' | 'auto' | 'all';
  /** Codex and Antigravity (a working chat in "Allow everything"): folders it may access, sandboxed, with no network. */
  writeDirs?: string[];
  signal?: AbortSignal;
  /** JSON schema for the final answer: `text` is then that JSON (Claude Code --json-schema, Codex --output-schema,
   *  Antigravity --json-schema). Parse it, and check it anyway. */
  outputSchema?: Record<string, unknown>;
  onEvent?: (e: BrainEvent) => void;
  /** FlashForward's own tools for this run (src/app-tools.ts): the session they act in and their definitions. The agent
   *  CLI gets them as the MCP server "ff" (Claude Code: mcp__ff__<name>). */
  appTools?: { session: string; tools: { name: string; description: string; inputSchema: Record<string, unknown> }[] };
};

/** How an agent CLI starts the app tools' MCP helper (src/app-tools-mcp.ts) for a run. */
export function appToolsServer(t: NonNullable<ThinkOptions['appTools']>) {
  return { command: process.execPath, args: ['--disable-warning=ExperimentalWarning', join(config.root, 'src', 'app-tools-mcp.ts')],
    env: { FF_TOOLS_URL: `http://127.0.0.1:${config.port}/api/app-tool`, FF_TOOLS_TOKEN: APP_TOOLS_TOKEN, FF_TOOLS_SESSION: t.session, FF_TOOLS_DEFS: JSON.stringify(t.tools) } };
}
export type ThinkResult = { ok: boolean; text: string; ms: number; error: string; downloadDir?: string;
  /** What it used, as Claude Code reported it (also recorded for the Usage page). */
  used?: { input: number; output: number; cacheRead: number; cacheWrite: number; turns: number; usd: number };
  /** A run with Chrome (app 1.8.0): Claude Code's report of the Claude in Chrome connection at start, and the Chrome
   *  tools' own error messages. Kept so a failure can say why (src/chrome-doctor.ts), not "check the setup". */
  chrome?: { status?: string; errors: string[] } };

export async function think(o: ThinkOptions, checkAgent?: AgentId): Promise<ThinkResult> {
  const setup = checkAgent ? null : await savedAgent();
  const id = checkAgent ?? setup?.id ?? defaultAgent();
  const fail = (error: string): ThinkResult => ({ ok: false, text: '', ms: 0, error });
  if (o.signal?.aborted) return fail('Stopped.');
  if (o.chrome?.length && setup && setup.browser !== 'connected') {
    return fail('Chrome isn’t connected for Flash yet. Press Check Chrome (on this card, or in Settings → Agent and Chrome): once it passes, this works.');
  }
  const model = o.model !== undefined ? (o.model.trim() || undefined) : resolvedModel(id, setup);
  if (id === 'claude') return thinkWithClaude({ ...o, model, effort: o.effort ?? resolvedEffort(setup) });
  // Working chats (app 1.2.1): Allow / Deny cards need Claude Code. On Codex and Antigravity, "Allow everything" runs
  // without them, inside the agent's own sandbox: confined to the chat's folders, with no network (nothing is pushed or published).
  if (o.ask && !((id === 'codex' || id === 'agy') && o.mode === 'all')) {
    const name = AGENTS[id].name;
    return fail(id === 'codex' || id === 'agy'
      ? `“Ask me first” and “Auto” need Claude Code, because they show you an Allow / Deny card for each change. On ${name}, choose “Allow everything” for this chat: ${name}’s own sandbox keeps it inside your site folder with no network, so nothing is pushed or published. Or switch to Claude Code in Settings → Agent and Chrome.`
      : `Chats that work in your site folder need Claude Code, Codex or Antigravity. You can switch in Settings → Agent and Chrome.`);
  }
  if (o.ask) o = { ...o, ask: undefined, writeDirs: o.dirs ?? [] };
  if (o.chrome?.includes('computer') && !o.chromeInteraction?.anyOrigin && !o.chromeInteraction?.origins.length) return fail('This task needs a site configured for Chrome interactions.');
  if (o.chrome?.length && !checkAgent) {
    try { await agentChrome.launch(); } catch (e: any) { chromeAfter(id, { ok: false, error: e.message, launch: true }); return fail(e.message); }
  }
  const result = await thinkWithCli(id, { ...o, model });
  if (o.chrome?.length && !checkAgent) chromeAfter(id, result);
  return o.chrome?.length && !checkAgent ? { ...result, downloadDir: agentDownloads } : result;
}

/** A job's Chrome run broke or worked: the Chrome tasks (app 1.12.0, src/chrome-tasks.ts). Never holds up the run. */
function chromeAfter(id: AgentId, r: Parameters<typeof import('./chrome-tasks.ts').afterChromeRun>[1]) {
  void import('./chrome-tasks.ts').then((m) => m.afterChromeRun(id, r)).catch((e: any) => console.error(`[chrome] tasks: ${e.message}`));
}

function thinkWithClaude(o: ThinkOptions): Promise<ThinkResult> {
  const cwd = mkdtempSync(join(tmpdir(), 'flash-'));
  for (const [name, data] of Object.entries(o.files ?? {})) writeFileSync(join(cwd, name), data);
  const tools = o.tools ?? '';
  // Claude in Chrome's file_upload / upload_image only take a file this session may read: the Read tool must be on
  // and the file inside the run's folders (checked 2026-12-19: --add-dir alone, or the file in the temp folder, is
  // refused). So a run that uploads gets its upload folders as --add-dir and Read in --tools, but NOT in
  // --allowedTools: Read works inside those folders and is refused anywhere else (app 1.17.2).
  const uploads = o.chrome?.some((t) => t === 'file_upload' || t === 'upload_image') ? o.chromeInteraction?.uploadDirs ?? [] : [];
  const uploadDirs = uploads.filter((d) => !o.dirs?.includes(d));
  const toolList = uploads.length && !tools.split(',').includes('Read') ? [tools, 'Read'].filter(Boolean).join(',') : tools;
  const browser = (o.chrome ?? []).map((t) => `mcp__claude-in-chrome__${t}`);
  const app = (o.appTools?.tools ?? []).map((t) => `mcp__ff__${t.name}`);
  const allowed = (o.allow ? [...o.allow, ...browser, ...app] : [tools, ...browser, ...app]).filter(Boolean).join(',');
  const args = ['-p', o.prompt, '--strict-mcp-config', '--no-session-persistence',
    '--tools', toolList, '--allowedTools', allowed, '--output-format', 'stream-json', '--verbose', '--model', o.model ?? config.model,
    '--effort', o.effort ?? resolvedEffort(null)];
  // Safe mode for every run, Chrome ones too: Claude in Chrome still loads with --safe-mode --chrome (checked
  // 2026-12-03, Claude Code 2.1.334). Only working chats drop it, because it also turns off --mcp-config servers (our
  // permission helper); they get the same isolation from --setting-sources project --disable-slash-commands.
  // FlashForward's own tools (app 1.16.2) come the same way, so those runs drop it too.
  if (o.ask || o.appTools) args.push('--setting-sources', 'project', '--disable-slash-commands');
  else args.push('--safe-mode');
  if (!browser.length) args.push('--no-chrome');
  // Claude in Chrome receives the explicit tool list for the task.
  // browser_batch (several actions in one call) is hidden too unless asked for: it isn't in the allowed list, so a
  // batched navigate + read is refused as "requires permission" and the step fails.
  for (const d of [...(o.dirs ?? []), ...uploadDirs]) args.push('--add-dir', d);
  const servers: Record<string, unknown> = {};
  if (o.appTools) servers.ff = appToolsServer(o.appTools);
  if (o.ask) {
    // The permission prompts go to our MCP helper, which asks the owner in FlashForward (src/permit-mcp.ts).
    servers.flash = { command: process.execPath, args: ['--disable-warning=ExperimentalWarning', join(config.root, 'src', 'permit-mcp.ts')],
      env: { FF_PERMIT_URL: `http://127.0.0.1:${config.port}/api/permit`, FF_PERMIT_TOKEN: PERMIT_TOKEN, FF_PERMIT_BID: String(o.ask.bid), FF_PERMIT_SCOPE: o.ask.scope } };
  }
  if (Object.keys(servers).length) {
    writeFileSync(join(cwd, '.flash-mcp.json'), JSON.stringify({ mcpServers: servers }));
    args.push('--mcp-config', join(cwd, '.flash-mcp.json'));
  }
  if (o.ask) {
    args.push('--permission-prompt-tool', 'mcp__flash__approve', '--permission-prompts', 'host');
    args.push('--permission-mode', o.mode === 'all' ? 'bypassPermissions' : o.mode === 'auto' ? 'auto' : 'manual');
  }
  if (o.outputSchema) args.push('--json-schema', JSON.stringify(o.outputSchema));
  if (browser.length) args.push('--chrome', '--disallowedTools', ['form_input', 'javascript_tool', 'file_upload', 'upload_image', 'browser_batch'].filter((t) => !o.chrome!.includes(t)).map((t) => `mcp__claude-in-chrome__${t}`).join(','));
  const t0 = Date.now();

  return new Promise((resolve) => {
    let text = '';
    let err = '';
    let said = ''; // Claude Code's own reason, from its result line or an error message (app 1.13.0)
    let ok = false;
    let settled = false;
    let used: ThinkResult['used'];
    let model = o.model ?? config.model;
    const chrome: NonNullable<ThinkResult['chrome']> = { errors: [] };
    const toolName = new Map<string, string>();
    const done = (r: Partial<ThinkResult>) => {
      if (settled) return;
      settled = true;
      rmSync(cwd, { recursive: true, force: true });
      const ms = Date.now() - t0;
      // Recorded even when it failed or was stopped: the tokens were still used.
      if (used) void recordUse({ service: 'claude', model, ok: !!r.ok, input: used.input, output: used.output, cacheRead: used.cacheRead,
        cacheWrite: used.cacheWrite, turns: used.turns, ms, cost: used.usd, costKind: 'reported' });
      resolve({ ok, text, ms, error: '', used, ...(browser.length ? { chrome } : {}), ...r });
    };
    const child = spawn('claude', args, { cwd, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] });
    let killT: NodeJS.Timeout | null = null;
    const abort = () => {
      child.kill('SIGTERM');
      killT ??= setTimeout(() => { try { child.kill('SIGKILL'); } catch {} }, 3000);
      killT.unref();
    };
    o.signal?.addEventListener('abort', abort, { once: true });
    if (o.signal?.aborted) abort();
    child.stderr.on('data', (d) => { err += d; });
    createInterface({ input: child.stdout }).on('line', (line) => {
      let e: any;
      try { e = JSON.parse(line); } catch { return; }
      if (e.type === 'system' && e.subtype === 'init') {
        const s = (e.mcp_servers ?? []).find((x: any) => x?.name === 'claude-in-chrome');
        if (browser.length) chrome.status = s ? String(s.status ?? '') : 'missing';
      } else if (e.type === 'assistant') {
        if (e.error) said = [e.error, ...(e.message?.content ?? []).map((c: any) => c?.text ?? '')].filter(Boolean).join(': ');
        for (const c of e.message?.content ?? []) {
          if (c.type === 'text') { text += c.text; o.onEvent?.({ t: 'text', text: c.text }); }
          // Claude Code's -p usually sends the block without its text (only the terminal gets summaries): still a sign it's thinking.
          if (c.type === 'thinking') o.onEvent?.({ t: 'thinking', text: typeof c.thinking === 'string' ? c.thinking : '' });
          if (c.type === 'tool_use') { toolName.set(c.id, String(c.name ?? '')); o.onEvent?.({ t: 'tool', id: c.id, name: c.name, input: c.input }); }
        }
      } else if (e.type === 'user') {
        for (const c of e.message?.content ?? []) if (c?.type === 'tool_result') {
          const result = typeof c.content === 'string' ? c.content : Array.isArray(c.content) ? c.content.map((x: any) => x?.text ?? '').join(' ') : '';
          // A Chrome tool's own error ("extension not connected"…): the reason a Chrome run failed (app 1.8.0).
          if (c.is_error && toolName.get(c.tool_use_id)?.startsWith('mcp__claude-in-chrome__') && chrome.errors.length < 5) {
            if (result.trim()) chrome.errors.push(result.trim().slice(0, 400));
          }
          // What the tool said, for the chat's expandable steps (app 1.16.2).
          o.onEvent?.({ t: 'tool_done', id: c.tool_use_id, ok: !c.is_error, text: result.slice(0, 600) });
        }
      } else if (e.type === 'result') {
        ok = e.subtype === 'success';
        if (!ok || e.is_error) said = String(e.result || (Array.isArray(e.errors) ? e.errors.join(' · ') : '') || said || e.subtype || '');
        // With a schema, the answer is the structured output (the text around its tool call is dropped).
        if (o.outputSchema && e.structured_output !== undefined) text = JSON.stringify(e.structured_output);
        const u = e.usage ?? {};
        used = { input: u.input_tokens ?? 0, output: u.output_tokens ?? 0, cacheRead: u.cache_read_input_tokens ?? 0,
          cacheWrite: u.cache_creation_input_tokens ?? 0, turns: e.num_turns ?? 0, usd: Number(e.total_cost_usd ?? 0) || 0 };
        const models = Object.keys(e.modelUsage ?? {});
        if (models.length) model = models.join(', ');
        o.onEvent?.({ t: 'done', ms: e.duration_ms, ok });
      }
    });
    child.on('close', (code) => {
      if (killT) clearTimeout(killT);
      o.signal?.removeEventListener('abort', abort);
      const aborted = !!o.signal?.aborted;
      // Its reason in plain words, never an empty "exited with code 1" (src/startup.ts).
      const failed = !!code || (!ok && !!said);
      const error = aborted ? 'Stopped.' : failed ? agentExitMessage({ code, stderr: err, result: said, text }) : '';
      done({ ok: ok && !code && !aborted, error });
    });
    child.on('error', (e: any) => { o.signal?.removeEventListener('abort', abort); done({ ok: false, error: e?.code === 'ENOENT'
      ? 'FlashForward can’t find Claude Code (claude) on this Mac. Run claude --version in Terminal: if it works there, stop FlashForward and start it from that same Terminal; if not, install Claude Code first.'
      : `Couldn't start claude: ${e.message}. Is Claude Code installed?` }); });
  });
}
