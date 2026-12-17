// The agent CLI choice (src/agents.ts, src/brain.ts): what's saved, what think() refuses before starting anything,
// and that usage can record an agent that reports no cost.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { startDb, stopDb, reset } from './helpers.ts';

let q: typeof import('../src/db.ts').q;

before(async () => { ({ db: { q } } = await startDb()); });
after(stopDb);
beforeEach(reset);

const saveAgent = (value: Record<string, unknown>) =>
  q(`INSERT INTO settings (key, value) VALUES ('agent_setup', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [JSON.stringify(value)]);

test('no agent chosen: none saved, Claude Code is the default', async () => {
  const { savedAgent, defaultAgent } = await import('../src/agents.ts');
  assert.equal(await savedAgent(), null);
  assert.equal(defaultAgent(), 'claude');
});

test('the saved agent is read back', async () => {
  const { savedAgent } = await import('../src/agents.ts');
  await saveAgent({ id: 'codex', version: 'codex 1.0', browser: 'skipped', revision: 'r1' });
  assert.deepEqual(await savedAgent(), { id: 'codex', version: 'codex 1.0', browser: 'skipped', revision: 'r1' });
});

test('a Chrome step without Chrome connected fails at once, pointing at Settings', async () => {
  const { think } = await import('../src/brain.ts');
  await saveAgent({ id: 'claude', version: 'x', browser: 'skipped', revision: 'r1' });
  const r = await think({ prompt: 'read a page', chrome: ['navigate', 'get_page_text'] });
  assert.equal(r.ok, false);
  assert.match(r.error, /Settings → Agent and Chrome/);
});

test('working chats: Ask and Auto need Claude Code; Codex and Antigravity require Allow everything', async () => {
  const { think } = await import('../src/brain.ts');
  for (const [id, label] of [['codex', 'Codex'], ['agy', 'Antigravity']] as const) {
    await saveAgent({ id, version: 'x', browser: 'connected', revision: 'r1' });
    for (const mode of ['ask', 'auto'] as const) {
      const r = await think({ prompt: 'fix it', ask: { bid: 1, scope: 'chat:x' }, mode });
      assert.equal(r.ok, false);
      assert.match(r.error, /need Claude Code/);
      assert.match(r.error, /Allow everything/);
      assert.match(r.error, new RegExp(label));
    }
  }
});

test('agyToolEvent normalizes Antigravity stream-json tool calls to FlashForward shapes', async () => {
  const { agyToolEvent } = await import('../src/other-agents.ts');
  assert.deepEqual(agyToolEvent({ tool_info: { name: 'run_command', parameters: { CommandLine: 'git status' } } }), { name: 'Bash', input: { command: 'git status' } });
  assert.deepEqual(agyToolEvent({ tool_info: { name: 'read_file', parameters: { Path: '/repo/a.ts' } } }), { name: 'Read', input: { file_path: '/repo/a.ts' } });
  assert.deepEqual(agyToolEvent({ tool_info: { name: 'write_to_file', parameters: { TargetFile: '/repo/b.ts' } } }), { name: 'Edit', input: { file_path: '/repo/b.ts' } });
  assert.deepEqual(agyToolEvent({ tool_info: { name: 'grep_search', parameters: { Query: 'foo' } } }), { name: 'Grep', input: { pattern: 'foo' } });
  assert.deepEqual(agyToolEvent({ tool_info: { name: 'list_dir', parameters: { DirectoryPath: '/repo' } } }), { name: 'Glob', input: { pattern: '/repo' } });
});

test('usage records an agent call whose cost isn’t reported', async () => {
  const { recordUse } = await import('../src/usage.ts');
  await recordUse({ service: 'codex', model: 'gpt', input: 10, output: 5, costKind: 'unreported' });
  const [r] = await q(`SELECT service, cost_kind FROM usage ORDER BY id DESC LIMIT 1`);
  assert.deepEqual({ ...r }, { service: 'codex', cost_kind: 'unreported' });
});

test('Claude defaults to Opus 5.5 and agent choices include model lists', async () => {
  const { AGENT_MODELS, agentChoices, cleanModel, defaultModelFor, resolvedModel } = await import('../src/agents.ts');
  assert.equal(defaultModelFor('claude'), 'claude-opus-5-5');
  assert.equal(resolvedModel('claude', null), 'claude-opus-5-5');
  assert.equal(resolvedModel('claude', { id: 'claude', model: 'claude-sonnet-5-5' }), 'claude-sonnet-5-5');
  assert.equal(resolvedModel('codex', { id: 'codex', model: 'gpt-6.2-astra' }), 'gpt-6.2-astra');
  assert.equal(resolvedModel('agy', { id: 'agy' }), undefined);
  assert.equal(cleanModel('  claude-opus-5-5  '), 'claude-opus-5-5');
  assert.equal(cleanModel('   '), '');
  assert.throws(() => cleanModel('bad model'), /spaces/);
  const choices = agentChoices();
  assert.deepEqual(choices.map((c) => c.id), ['agy', 'codex', 'claude']);
  for (const c of choices) assert.deepEqual(c.models, AGENT_MODELS[c.id]);
});

test('setAgentModel updates or clears the saved agent model', async () => {
  const { savedAgent } = await import('../src/agents.ts');
  const { setAgentModel } = await import('../src/agent-setup.ts');
  await assert.rejects(() => setAgentModel('claude-sonnet-5-5'), /Connect an agent CLI first/);
  await saveAgent({ id: 'claude', version: '2.1', browser: 'connected', revision: 'r1' });
  const updated = await setAgentModel('claude-sonnet-5-5', 'r1');
  assert.equal(updated.model, 'claude-sonnet-5-5');
  assert.notEqual(updated.revision, 'r1');
  assert.equal((await savedAgent())?.model, 'claude-sonnet-5-5');
  const cleared = await setAgentModel('', updated.revision);
  assert.equal(cleared.model, undefined);
  assert.equal((await savedAgent())?.model, undefined);
});

test('effort: medium by default, the saved choice wins, Claude Code only', async () => {
  const { savedAgent, resolvedEffort } = await import('../src/agents.ts');
  const { setAgentEffort } = await import('../src/agent-setup.ts');
  assert.equal(resolvedEffort(null), process.env.FF_EFFORT || 'medium');
  assert.equal(resolvedEffort({ effort: 'high' }), 'high');
  await assert.rejects(() => setAgentEffort('high'), /Connect an agent CLI first/);
  await saveAgent({ id: 'claude', version: '2.1', browser: 'connected', revision: 'r1' });
  await assert.rejects(() => setAgentEffort('extreme', 'r1'), /Choose one of/);
  const updated = await setAgentEffort('high', 'r1');
  assert.equal(updated.effort, 'high');
  assert.equal(resolvedEffort(await savedAgent()), 'high');
  await assert.rejects(() => setAgentEffort('low', 'r1'), /agent changed/);
  await saveAgent({ id: 'codex', version: '1', browser: 'connected', revision: 'r2' });
  await assert.rejects(() => setAgentEffort('low', 'r2'), /Claude Code only/);
});

test('agyResponseText prefers structured_output over concatenated response lines when a schema is set', async () => {
  const { agyResponseText } = await import('../src/other-agents.ts');
  const envelope = {
    response: '{"question":"old"}\n{"question":null,"reply":"Hi"}\n',
    structured_output: { question: null, reply: 'Hi', ready: false, resolved: false, website: null },
  };
  assert.deepEqual(JSON.parse(agyResponseText(envelope, true)), envelope.structured_output);
  assert.equal(agyResponseText({ response: 'Plain answer' }, false), 'Plain answer');
  assert.equal(agyResponseText({ response: '{"ok":true}', structured_output: null }, true), '{"ok":true}');
});
