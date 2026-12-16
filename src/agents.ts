import { execFile } from 'node:child_process';
import { accessSync, constants, statSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { promisify } from 'node:util';
import { config } from './config.ts';
import { q } from './db.ts';

export const AGENTS = {
  agy: { name: 'Antigravity', login: 'agy', install: 'https://antigravity.google/docs/cli/install/' },
  codex: { name: 'Codex', login: 'codex login', install: 'https://developers.openai.com/codex/cli/' },
  claude: { name: 'Claude Code', login: 'claude', install: 'https://code.claude.com/docs/en/quickstart' },
};
export type AgentId = keyof typeof AGENTS;
export type ModelOption = { id: string; name: string; desc: string };
export const AGENT_MODELS: Record<AgentId, ModelOption[]> = {
  claude: [
    { id: 'claude-opus-5-5', name: 'Claude Opus 5.5', desc: 'Default · deepest reasoning, writing & research' },
    { id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5', desc: 'Fast everyday balance of quality & speed' },
    { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', desc: 'Lightest & fastest for quick tasks' },
    { id: 'opus', name: 'Opus (latest alias)', desc: 'Tracks Anthropic’s latest Opus release' },
    { id: 'sonnet', name: 'Sonnet (latest alias)', desc: 'Tracks Anthropic’s latest Sonnet release' },
    { id: 'fable', name: 'Fable', desc: 'Extended long-horizon agentic tasks' },
    { id: 'opusplan', name: 'Opus Plan', desc: 'Opus for planning, Sonnet for execution' },
  ],
  codex: [
    { id: '', name: 'Codex CLI default', desc: 'Uses the model configured in your Codex CLI' },
    { id: 'gpt-6.2-astra', name: 'GPT-6.2 Astra', desc: 'Flagship deep reasoning & multi-source research' },
    { id: 'gpt-6.2-sol', name: 'GPT-6.2 Sol', desc: 'Fast, cost-efficient everyday work' },
    { id: 'gpt-6.1-sol', name: 'GPT-6.1 Sol', desc: 'Balanced agentic writing & coding' },
  ],
  agy: [
    { id: '', name: 'Antigravity CLI default', desc: 'Uses the model configured in your Antigravity CLI' },
    { id: 'gemini-4-carbon', name: 'Gemini 4 Carbon', desc: 'Heavy frontier reasoning & complex tasks' },
    { id: 'gemini-4-argon', name: 'Gemini 4 Argon', desc: 'High-end frontier reasoning' },
    { id: 'gemini-4-neon', name: 'Gemini 4 Neon', desc: 'Balanced depth, speed & efficiency' },
    { id: 'gemini-4-hydrogen', name: 'Gemini 4 Hydrogen', desc: 'Fast, low-latency everyday execution' },
  ],
};
export type AgentSetup = { id: AgentId; version: string; browser: 'pending' | 'connected' | 'skipped'; revision: string; model?: string; effort?: Effort };

/** Claude Code's `--effort` levels (Claude Code only: Codex and Antigravity don't take one). */
export const EFFORTS = [
  { id: 'low', name: 'Low', desc: 'Quickest and lightest on your plan; fine for simple steps' },
  { id: 'medium', name: 'Medium', desc: 'Default · good writing and research without using much of your plan' },
  { id: 'high', name: 'High', desc: 'Thinks longer; uses more of your plan' },
  { id: 'xhigh', name: 'Extra high', desc: 'Thinks much longer; slow and heavy on your plan' },
  { id: 'max', name: 'Max', desc: 'As much thinking as the model allows; slowest' },
] as const;
export type Effort = typeof EFFORTS[number]['id'];
export const isEffort = (e: unknown): e is Effort => EFFORTS.some((x) => x.id === e);
export const defaultEffort = (): Effort => isEffort(config.effort) ? config.effort : 'medium';
export const resolvedEffort = (setup?: Pick<AgentSetup, 'effort'> | null): Effort =>
  isEffort(setup?.effort) ? setup.effort : defaultEffort();
export const isAgent = (id: unknown): id is AgentId => typeof id === 'string' && Object.hasOwn(AGENTS, id);
export const defaultAgent = () => isAgent(config.brain) ? config.brain : 'claude';
export const defaultModelFor = (id: AgentId) =>
  id === 'claude' ? config.model : (process.env[id === 'codex' ? 'FF_CODEX_MODEL' : 'FF_AGY_MODEL'] ?? '').trim();

export const resolvedModel = (id: AgentId, setup?: Pick<AgentSetup, 'id' | 'model'> | null): string | undefined => {
  const m = setup?.id === id ? setup.model?.trim() : undefined;
  return (m || defaultModelFor(id)) || undefined;
};

export function cleanModel(raw: unknown): string | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== 'string') throw new Error('Model must be text.');
  const m = raw.trim();
  if (!m) return '';
  if (m.length > 120 || /[\s\x00-\x1f\x7f]/.test(m)) throw new Error('Model name can’t contain spaces or control characters.');
  return m;
}

/** The agent's own plan ran out (app 1.3.0): Codex "You've hit your usage limit… try again at 10:08 PM", Claude Code
 *  "You've hit your limit · resets 10pm", Antigravity "quota exceeded". Not the job's fault, so a job that sees it waits
 *  until `until` (the time the message gives; an hour when it gives none) instead of counting it as a failed try.
 *  1.15.2: also Claude Code's "You've hit your 5-hour limit · resets 3:20pm" (and weekly limits). */
export function agentLimit(error: string, now = new Date()): { until: Date } | null {
  const s = String(error ?? '');
  if (!/usage limit|hit your ([\w-]+ )?limit|limit reached|out of (usage|credits)|quota (exceeded|exhausted)|resource_exhausted|insufficient_quota/i.test(s)) return null;
  const epoch = s.match(/\|(\d{10})\b/);
  if (epoch) return { until: new Date(Number(epoch[1]) * 1000) };
  const inN = s.match(/\bin\s+(\d+)\s*(minute|min|hour|hr|day)s?\b/i);
  if (inN) return { until: new Date(now.getTime() + Number(inN[1]) * ({ m: 60e3, h: 3600e3, d: 86400e3 } as any)[inN[2][0].toLowerCase()]) };
  const at = s.match(/(?:try again|resets?)\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m\b/i);
  if (at) {
    const t = new Date(now);
    t.setHours((Number(at[1]) % 12) + (at[3].toLowerCase() === 'p' ? 12 : 0), Number(at[2] ?? 0), 0, 0);
    if (t.getTime() <= now.getTime()) t.setDate(t.getDate() + 1); // "10:08 PM" said after 10:08 PM means tomorrow's
    return { until: t };
  }
  return { until: new Date(now.getTime() + 3600e3) };
}

export async function savedAgent(): Promise<AgentSetup | null> {
  const [row] = await q("SELECT value FROM settings WHERE key = 'agent_setup'");
  if (!row) return null;
  const { codexChromeThread, ...agent } = row.value as AgentSetup & { codexChromeThread?: string };
  if (agent.id === 'codex' && agent.browser === 'connected' && codexChromeThread) return { ...agent, browser: 'pending' };
  return agent;
}

export const versionOf = async (id: AgentId) => {
  try {
    const { stdout } = await promisify(execFile)(id, ['--version'], { timeout: 12_000 });
    return stdout.trim().split('\n')[0].slice(0, 120);
  } catch { return ''; }
};

function agentExecutable(id: AgentId) {
  const bin = process.platform === 'win32' ? `${id}.exe` : id;
  return (process.env.PATH ?? '').split(delimiter).filter(Boolean).map((folder) => join(folder, bin)).find((file) => {
    try { accessSync(file, constants.X_OK); return statSync(file).isFile(); } catch { return false; }
  });
}

export function agentChoices() {
  return (Object.keys(AGENTS) as AgentId[]).map((id) => ({
    id, ...AGENTS[id], installed: !!agentExecutable(id), defaultModel: defaultModelFor(id), models: AGENT_MODELS[id],
  }));
}
