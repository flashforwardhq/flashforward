import { randomBytes, randomUUID } from 'node:crypto';
import { AGENTS, EFFORTS, agentChoices, cleanModel, defaultEffort, isAgent, isEffort, resolvedModel, savedAgent, versionOf, type AgentSetup } from './agents.ts';
import { think } from './brain.ts';
import { agentChrome } from './chrome.ts';
import { config } from './config.ts';
import { q } from './db.ts';
import { chainState, chromeChain, chromeMessage, claudeExtension, claudeExtensionOff, CLAUDE_EXTENSION_ID, explainChrome, type ChromeOutcome } from './chrome-doctor.ts';
import { chromePath } from './chrome.ts';
import { browserApp, otherBrowser, installedBrowsers, chosenBrowser, setBrowserApp, BROWSERS, type BrowserId } from './browser-app.ts';
import { extensionInOther } from './chrome-doctor.ts';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { noteProblem } from './doctor.ts';

const browserChecks = new Map<string, string>();
export const browserChallenge = (id: string) => browserChecks.get(id);
const downloadChecks = new Set<string>();
export const isDownloadChallenge = (id: string) => downloadChecks.has(id);

export async function withDownloadChallenge<T>(check: (probe: { url: string; id: string; filename: string }) => Promise<T>) {
  const id = randomUUID();
  downloadChecks.add(id);
  try {
    return await check({ id, url: `http://127.0.0.1:${config.port}/chrome-download-check/${id}`, filename: `flashforward-check-${id}.txt` });
  } finally {
    downloadChecks.delete(id);
  }
}

export async function agentSetupState() {
  const agent = await savedAgent();
  // The Chrome chain (app 1.10.0): what Flash needs to work in Chrome, link by link, and the first one to fix.
  const chain = agent ? chromeChain(agent.id, await chainState(agent.browser === 'connected')) : null;
  const b = browserApp();
  // The owner's browser (app 1.16.0): which one, whether they chose it, and which are on this Mac.
  const browser = { id: b.id, name: b.name, short: b.short, chosen: chosenBrowser(), installed: installedBrowsers(), download: b.download };
  return { agent, choices: agentChoices(), efforts: EFFORTS, defaultEffort: defaultEffort(), chromeProfile: agentChrome.profileLabel(), chrome: !!chromePath(), chain, browser };
}

/**
 * The owner picks Chrome or Edge (app 1.16.0). Everything moves to it at once; Claude in Chrome's check is done again
 * there (another browser, another extension), and FlashForward's own browser windows open in it from the next job.
 */
export async function chooseBrowser(id: unknown) {
  if (id !== 'chrome' && id !== 'edge') throw new Error('Choose Google Chrome or Microsoft Edge.');
  const before = browserApp().id;
  await setBrowserApp(id as BrowserId);
  const agent = await savedAgent();
  // Checked in the other browser: check again in this one (the Chrome tasks follow: "Connect …" until it's checked).
  if (agent && before !== id && agent.browser === 'connected') {
    await q(`UPDATE settings SET value = jsonb_set(value, '{browser}', '"pending"'), updated_at = now() WHERE key = 'agent_setup'`);
    await import('./chrome-tasks.ts').then((m) => m.syncChromeTasks()).catch(() => {});
  }
  return agentSetupState();
}

/**
 * What the chain's buttons do for the owner (app 1.10.0, Mac): open Google Chrome, open Claude in Chrome's page in
 * Chrome, or open FlashForward itself in Chrome (from Edge). Only these fixed pages: never an address the page sent.
 */
export async function chromeAction(action: string) {
  const b = browserApp();
  // The other browser's extensions page (1.16.0), to switch Claude in Chrome off there.
  if (action === 'open_other_extensions') {
    const o = otherBrowser();
    await promisify(execFile)('open', ['-na', o.name, '--args', ...(extensionInOther()[0] ? [`--profile-directory=${extensionInOther()[0]}`] : []), `${o.scheme}://extensions/?id=${CLAUDE_EXTENSION_ID}`], { timeout: 10_000 });
    return { ok: true };
  }
  if (!chromePath()) throw new Error(`${b.name} isn’t on this Mac. Download it from ${b.download}, open it once, then try again.`);
  // Edge (1.16.0): the Chrome Web Store page itself (claude.com/chrome sends Chrome users there; Edge needs "Allow
  // extensions from other stores" first, which the chain says).
  const url = action === 'open_extension' ? (b.id === 'edge' ? `https://chromewebstore.google.com/detail/${CLAUDE_EXTENSION_ID}` : 'https://claude.com/chrome')
    : action === 'open_in_chrome' ? `http://localhost:${config.port}/`
    : action === 'open_chrome' ? '' : null;
  if (url === null) throw new Error('Unknown action.');
  // Open Chrome in the profile with Claude in Chrome (1.14.0): Chrome alone opens the last one used, which may not
  // have it. Switched off there: its extensions page, to switch it on. The profile comes from this Mac, never the page.
  if (action === 'open_chrome') {
    const on = claudeExtension(), off = claudeExtensionOff();
    const dir = on[0] ?? off[0];
    if (dir) {
      await promisify(execFile)('open', ['-na', b.name, '--args', `--profile-directory=${dir}`, ...(on.length ? [] : [`${b.scheme}://extensions/?id=${CLAUDE_EXTENSION_ID}`])], { timeout: 10_000 });
      return { ok: true };
    }
  }
  await promisify(execFile)('open', ['-a', b.name, ...(url ? [url] : [])], { timeout: 10_000 });
  return { ok: true };
}

export async function connectAgent(id: unknown, signal: AbortSignal, rawModel?: unknown) {
  if (!isAgent(id)) throw new Error('Choose Antigravity, Codex or Claude Code.');
  const existing = await savedAgent();
  const parsedModel = cleanModel(rawModel);
  const model = parsedModel === undefined ? (existing?.id === id ? existing.model : undefined) : (parsedModel || undefined);
  const version = await versionOf(id);
  const agent = AGENTS[id];
  if (!version) throw new Error(`${agent.name} didn’t start. Install it and make sure ${id} is on the PATH FlashForward uses.`);
  const probe = `FLASH-${randomBytes(4).toString('hex')}`;
  const result = await think({
    prompt: `Reply with exactly this text and no other words: ${probe}`,
    model: model ?? (resolvedModel(id) || undefined),
    signal: AbortSignal.any([signal, AbortSignal.timeout(90_000)]),
  }, id);
  if (signal.aborted) throw new Error('The check was cancelled.');
  if (!result.ok || !result.text.includes(probe)) {
    throw new Error(`${agent.name} couldn’t answer. Sign in with ${agent.login} and try again. ${result.error}`.trim());
  }
  const next: AgentSetup = { id, version, browser: 'pending', revision: randomUUID(), ...(model ? { model } : {}) };
  await q(`INSERT INTO settings (key, value) VALUES ('agent_setup', $1)
    ON CONFLICT (key) DO UPDATE SET value = CASE WHEN settings.value->>'id' = EXCLUDED.value->>'id'
      AND NOT (EXCLUDED.value->>'id' = 'codex' AND settings.value ? 'codexChromeThread')
      THEN jsonb_set(EXCLUDED.value, '{browser}', settings.value->'browser') ELSE EXCLUDED.value END, updated_at = now()`,
  [JSON.stringify(next)]);
  void import('./telemetry.ts').then((t) => t.capture('agent_chosen', { agent: id, agent_version: version, model: model ?? '' }));
  // Another agent: Chrome isn't checked for it yet, so "Connect Chrome…" shows (app 1.12.0). The same one: no change.
  await import('./chrome-tasks.ts').then((m) => m.syncChromeTasks()).catch((e: any) => console.error(`[chrome] tasks: ${e.message}`));
}

export async function setAgentModel(rawModel: unknown, revision?: unknown) {
  const agent = await savedAgent();
  if (!agent) throw new Error('Connect an agent CLI first before choosing a model.');
  if (revision !== undefined && agent.revision !== revision) throw new Error('The selected agent changed. Reload this page and try again.');
  const model = cleanModel(rawModel) || undefined;
  const next: AgentSetup = { ...agent, revision: randomUUID() };
  if (model) next.model = model;
  else delete next.model;
  const [row] = await q(
    `UPDATE settings SET value = $2, updated_at = now() WHERE key = 'agent_setup' AND value->>'revision' = $1 RETURNING value`,
    [agent.revision, JSON.stringify(next)],
  );
  if (row) return row.value as AgentSetup;
  throw new Error('The selected agent changed. Reload this page and try again.');
}

/** Claude Code's effort level for every run (Settings → Agent and Chrome). Saved with the agent, like its model. */
export async function setAgentEffort(raw: unknown, revision?: unknown) {
  const agent = await savedAgent();
  if (!agent) throw new Error('Connect an agent CLI first before choosing an effort level.');
  if (agent.id !== 'claude') throw new Error('Effort levels are for Claude Code only.');
  if (!isEffort(raw)) throw new Error(`Choose one of: ${EFFORTS.map((e) => e.id).join(', ')}.`);
  if (revision !== undefined && agent.revision !== revision) throw new Error('The selected agent changed. Reload this page and try again.');
  const next: AgentSetup = { ...agent, effort: raw, revision: randomUUID() };
  const [row] = await q(
    `UPDATE settings SET value = $2, updated_at = now() WHERE key = 'agent_setup' AND value->>'revision' = $1 RETURNING value`,
    [agent.revision, JSON.stringify(next)],
  );
  if (row) return row.value as AgentSetup;
  throw new Error('The selected agent changed. Reload this page and try again.');
}

export async function configureBrowser(action: string, revision: unknown, signal: AbortSignal) {
  const agent = await savedAgent();
  if (!agent || agent.revision !== revision) throw new Error('The selected agent changed. Reload this page and try again.');
  if (action === 'open') {
    if (agent.id === 'claude') throw new Error('Open Chrome in the profile where Claude in Chrome is installed.');
    await agentChrome.launch();
    await agentChrome.show();
    return agent;
  }
  if (action === 'check') {
    await liveChromeCheck(agent, signal);
  } else if (action !== 'skip') {
    throw new Error('Choose Check Chrome or Set up later.');
  } else if (agent.browser === 'connected') {
    return agent;
  }
  return saveBrowser(agent, revision, action === 'check' ? 'connected' : 'skipped');
}

/**
 * The Chrome check, from anywhere (app 1.8.0): Settings, SEO's "Get your computer ready", the Keyword Planner check.
 * Chrome put off ("Set up later") is only "not yet": a check that passes marks it connected for every job, so nobody
 * gets stuck behind "skipped" again. Throws a plain reason with what to do (src/chrome-doctor.ts) when it fails.
 */
export async function checkChromeNow(signal: AbortSignal, again = false) {
  const agent = await savedAgent();
  if (!agent) throw new Error('Choose your agent first: Settings → Agent and Chrome.');
  if (agent.browser === 'connected' && !again) return agent;
  await liveChromeCheck(agent, signal);
  const saved = await saveBrowser(agent, agent.revision, 'connected');
  // "again" (app 1.12.0): connected, but a job's Chrome run broke since. The check passing is the proof it works.
  if (again) await import('./chrome-tasks.ts').then((m) => m.chromeWorks()).catch(() => {});
  return saved;
}

/** Open a local test page in Chrome, type and click: the proof Flash can use it. Throws why, never an empty error. */
async function liveChromeCheck(agent: AgentSetup, signal: AbortSignal) {
  if (agent.id !== 'claude') {
    try { await agentChrome.launch(); } catch (e: any) { throw new Error(await chromeFailed({ error: e.message }, agent.id)); }
  }
  const key = randomUUID();
  const code = `FLASH-${randomBytes(8).toString('hex')}`;
  const url = `http://127.0.0.1:${config.port}/chrome-check/${key}`;
  browserChecks.set(key, code);
  try {
    const prompt = agent.id === 'claude'
      ? `Open a new Chrome tab and navigate to ${url}. Type FlashForward into the field labeled Test input, then click Check input. Read the code that appears, close your tab, and reply with that code only.`
      : `Call the flash_chrome navigate tool with ${url}. Call type_text on the Test input element with the text FlashForward. Use the element IDs returned by type_text to click Check input. Reply with the code shown in the resulting page text.`;
    const result = await think({
      prompt,
      model: resolvedModel(agent.id, agent),
      chrome: ['tabs_context_mcp', 'tabs_create_mcp', 'navigate', 'get_page_text', 'read_page', 'find', 'computer', 'form_input', 'tabs_close_mcp'],
      chromeInteraction: { origins: [new URL(url).origin], type: true, clickLabels: ['Check input'] }, chromeProbe: url,
      signal: AbortSignal.any([signal, AbortSignal.timeout(120_000)]),
    }, agent.id);
    if (signal.aborted) throw new Error('The check was cancelled.');
    if (!result.ok || !result.text.includes(code)) {
      const timedOut = result.error === 'Stopped.' && !signal.aborted;
      throw new Error(await chromeFailed(timedOut ? { ...result, error: 'No answer from Chrome in 2 minutes' } : result, agent.id));
    }
  } finally { browserChecks.delete(key); }
}

/** The plain reason for a failed Chrome check, kept for the support report (app 1.9.0, src/doctor.ts). */
export async function chromeFailed(r: ChromeOutcome, agent: AgentSetup['id'], place = 'Chrome check', bid?: number | null) {
  const why = explainChrome(r, agent);
  const message = chromeMessage(why);
  await noteProblem({ bid, place, message, code: why.code }).catch(() => {});
  return message;
}

async function saveBrowser(agent: AgentSetup, revision: unknown, browser: 'connected' | 'skipped') {
  const [row] = await q(`UPDATE settings SET value = jsonb_set(value - 'codexChromeThread', '{browser}', to_jsonb($2::text)), updated_at = now()
    WHERE key = 'agent_setup' AND value->>'revision' = $1
      AND ($2::text <> 'skipped' OR value->>'browser' <> 'connected' OR
        (value->>'id' = 'codex' AND value ? 'codexChromeThread')) RETURNING value`, [agent.revision, browser]);
  if (row) {
    void import('./telemetry.ts').then((t) => t.capture('chrome_setup', { agent: agent.id, result: browser }));
    // The Chrome tasks follow at once (app 1.12.0): "Set up later" raises "Connect Chrome…", a check that passes closes it.
    await import('./chrome-tasks.ts').then((m) => m.syncChromeTasks()).catch((e: any) => console.error(`[chrome] tasks: ${e.message}`));
    return row.value as AgentSetup;
  }
  const latest = await savedAgent();
  if (latest && latest.revision === revision && latest.browser === 'connected') return latest;
  throw new Error('The selected agent changed. Reload this page and try again.');
}
