// Local Chrome profiles controlled through the DevTools protocol.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { config, ROOT } from './config.ts';

export const chromePath = () => process.env.FF_CHROME || [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  ...['LOCALAPPDATA', 'PROGRAMFILES', 'PROGRAMFILES(X86)'].flatMap((key) => process.env[key] ? [join(process.env[key], 'Google', 'Chrome', 'Application', 'chrome.exe')] : []),
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
].find((p) => existsSync(p)) || '';

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Talk to one tab over the DevTools protocol. */
export async function cdp(wsUrl: string, onEvent?: (event: { method: string; params: any }) => void) {
  const ws = new WebSocket(wsUrl);
  await new Promise<void>((res, rej) => {
    const fail = () => { clearTimeout(timer); ws.close(); rej(new Error('Couldn’t talk to Chrome.')); };
    const timer = setTimeout(fail, 5000);
    ws.onopen = () => { clearTimeout(timer); res(); };
    ws.onerror = fail;
  });
  let n = 0;
  const waiting = new Map<number, (r: any) => void>();
  ws.onmessage = (m) => {
    const message = JSON.parse(String(m.data));
    if (message.method) onEvent?.(message);
    else waiting.get(message.id)?.(message);
  };
  const send = (method: string, params: Record<string, unknown> = {}) => new Promise<any>((res, rej) => {
    if (ws.readyState !== WebSocket.OPEN) { rej(new Error('Chrome disconnected.')); return; }
    const id = ++n;
    const timer = setTimeout(() => { waiting.delete(id); rej(new Error('Chrome stopped responding.')); }, 5000);
    waiting.set(id, (result) => {
      clearTimeout(timer);
      waiting.delete(id);
      if (result.error) rej(new Error(result.error.message));
      else res(result);
    });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression: string) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }))?.result?.result?.value;
  return { send, evaluate, isOpen: () => ws.readyState === WebSocket.OPEN, close: () => ws.close() };
}

export type PageRead = { url: string; title: string; text: string; ms: number };
export type ChromeTab = { id: string; type: string; title: string; url: string; webSocketDebuggerUrl?: string };

export function chromeProfile(port: number, directory: string, downloadDir?: string, profileName?: string) {
  const profile = join(ROOT, 'data', directory);
  const BASE = `http://127.0.0.1:${port}`;
  let downloadSession: { url: string; client: Awaited<ReturnType<typeof cdp>> } | undefined;
  let launching: Promise<string> | undefined;
  let namingAttempt = '';

  function profileLabel() {
    const name = profileName ?? '';
    if (!name) return { name, named: false };
    try {
      const { profile: prefs } = JSON.parse(readFileSync(join(profile, 'Local State'), 'utf8'));
      const entry = prefs?.info_cache?.[prefs.last_used || 'Default'];
      if (entry?.is_using_default_name === false && typeof entry.name === 'string' && entry.name.trim()) {
        return { name: entry.name, named: true };
      }
    } catch { /* A new browser has not saved its profile yet. */ }
    return { name, named: false };
  }

  async function nameProfile() {
    const browser = downloadSession?.url;
    if (!profileName || !browser || namingAttempt === browser || profileLabel().named) return;
    namingAttempt = browser;
    const settingsPage = 'chrome://settings/manageProfile';
    const tab = await openTab(settingsPage);
    try {
      // Use Chrome's own rename action so the current profile and its sign-ins stay in place.
      for (let attempt = 0; attempt < 10; attempt++) {
        if (await tab.client.evaluate(`(() => {
          if (location.href !== ${JSON.stringify(settingsPage)} || typeof chrome?.send !== 'function') return false;
          chrome.send('setProfileName', [${JSON.stringify(profileName)}]);
          return true;
        })()`)) return;
        await sleep(250);
      }
    } finally {
      await tab.close();
    }
  }

  /** Chrome's version line if debug Chrome is running, else ''. */
  async function alive(): Promise<string> {
    try {
      const r = await fetch(`${BASE}/json/version`, { signal: AbortSignal.timeout(1500) });
      return r.ok ? String((await r.json() as any).Browser ?? 'Chrome') : '';
    } catch { return ''; }
  }

  async function setDownloadFolder() {
    if (!downloadDir) return;
    const response = await fetch(`${BASE}/json/version`, { signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error('Couldn’t configure downloads for FlashForward Chrome.');
    const { webSocketDebuggerUrl } = await response.json() as { webSocketDebuggerUrl: string };
    if (downloadSession?.url === webSocketDebuggerUrl && downloadSession.client.isOpen()) {
      // Set it again each time: another DevTools client closing (a second FlashForward process, a debugging script)
      // makes Chrome restore its default downloads for everyone, while this connection stays open.
      try {
        await downloadSession.client.send('Browser.setDownloadBehavior', { behavior: 'allowAndName', downloadPath: downloadDir, eventsEnabled: true });
        return;
      } catch { /* fall through and reconnect */ }
    }
    downloadSession?.client.close();
    downloadSession = undefined;
    mkdirSync(downloadDir, { recursive: true, mode: 0o700 });
    const pending = new Map<string, string>();
    const client = await cdp(webSocketDebuggerUrl, ({ method, params }) => {
      const guid = params?.guid;
      if (typeof guid !== 'string' || !/^[\da-f-]+$/i.test(guid)) return;
      if (method === 'Browser.downloadWillBegin' && typeof params.suggestedFilename === 'string') {
        const filename = basename(params.suggestedFilename);
        if (filename && filename !== '.' && filename !== '..') pending.set(guid, filename);
      }
      if (method !== 'Browser.downloadProgress' || params.state === 'inProgress') return;
      const filename = pending.get(guid);
      pending.delete(guid);
      if (!filename || params.state !== 'completed') return;
      const ext = extname(filename);
      const dest = join(downloadDir, filename);
      try {
        renameSync(join(downloadDir, guid), existsSync(dest) ? join(downloadDir, `${basename(filename, ext)} (${guid})${ext}`) : dest);
      } catch (error) {
        console.warn('[chrome] Couldn’t finish saving a FlashForward download:', (error as NodeJS.ErrnoException).code ?? 'unknown error');
      }
    });
    try {
      // Search Console gives different reports the same filename. Save under Chrome's unique ID first.
      await client.send('Browser.setDownloadBehavior', { behavior: 'allowAndName', downloadPath: downloadDir, eventsEnabled: true });
      // Chrome restores its default download behavior when this DevTools connection closes.
      downloadSession = { url: webSocketDebuggerUrl, client };
    } catch (error) {
      client.close();
      throw error;
    }
  }

  /** Start Chrome if it isn't running. It stays open until you close it. */
  async function start(): Promise<string> {
    const v = await alive();
    if (v) return v;
    const bin = chromePath();
    if (!bin) throw new Error('Google Chrome isn’t installed. Install it from google.com/chrome, then try again.');
    mkdirSync(profile, { recursive: true });
    const child = spawn(bin, [`--remote-debugging-port=${port}`, '--remote-debugging-address=127.0.0.1', `--user-data-dir=${profile}`,
      ...(profileName ? [`--window-name=${profileLabel().name}`] : []),
      '--no-first-run', '--no-default-browser-check', '--window-size=1280,900', 'about:blank'], { detached: true, stdio: 'ignore' });
    let launchError: Error | undefined;
    child.once('error', (error) => { launchError = error; });
    child.unref();
    for (let i = 0; i < 40; i++) {
      await sleep(500);
      if (launchError) throw launchError;
      const ok = await alive();
      if (ok) return ok;
    }
    throw new Error('Chrome started but didn’t open its debugging port. Close the FlashForward Chrome window and try again.');
  }

  function launch() {
    launching ??= (async () => {
      const version = await start();
      // On macOS Chrome can stay running after its last window closes. A tab restores its browser context.
      if (profileName && !(await firstPage())) (await openTab()).client.close();
      await setDownloadFolder();
      await nameProfile().catch(() => { /* The window title still identifies the dedicated browser. */ });
      return version;
    })().finally(() => { launching = undefined; });
    return launching;
  }

  async function closeTab(id: string) {
    if (/^[\da-f-]+$/i.test(id)) await fetch(`${BASE}/json/close/${id}`, { signal: AbortSignal.timeout(3000) }).catch(() => {});
  }

  async function openTab(url = 'about:blank') {
    const res = await fetch(`${BASE}/json/new?${encodeURI(url)}`, { method: 'PUT', signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(`Chrome couldn’t open a tab (${res.status}).`);
    const tab = await res.json() as { id: string; webSocketDebuggerUrl: string };
    try {
      const client = await cdp(tab.webSocketDebuggerUrl);
      return { id: tab.id, client, close: async () => { client.close(); await closeTab(tab.id); } };
    } catch (error) {
      await closeTab(tab.id);
      throw error;
    }
  }

  async function listTabs(): Promise<ChromeTab[]> {
    const response = await fetch(`${BASE}/json/list`, { signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error('Couldn’t open the FlashForward Chrome window.');
    return (await response.json() as ChromeTab[]).filter((tab) => tab.type === 'page' && tab.webSocketDebuggerUrl);
  }

  async function firstPage() {
    return (await listTabs())[0];
  }

  async function show() {
    const page = await firstPage();
    const client = page?.webSocketDebuggerUrl ? await cdp(page.webSocketDebuggerUrl) : (await openTab()).client;
    try { await client.send('Page.bringToFront'); } finally { client.close(); }
  }

  /** Open a page, wait for it to settle, read its title and text, and close the tab. */
  async function readPage(url: string, { settleMs = 2500, timeoutMs = 25_000 } = {}): Promise<PageRead> {
    const t0 = Date.now();
    const tab = await openTab(url);
    const c = tab.client;
    try {
      while (Date.now() - t0 < timeoutMs) {
        if ((await c.evaluate('document.readyState')) === 'complete') break;
        await sleep(400);
      }
      await sleep(settleMs);
      const v = await c.evaluate(`JSON.stringify({ url: location.href, title: document.title, text: (document.body ? document.body.innerText : '').slice(0, 4000) })`);
      const r = JSON.parse(v ?? '{}');
      return { url: r.url ?? url, title: r.title ?? '', text: r.text ?? '', ms: Date.now() - t0 };
    } finally {
      await tab.close();
    }
  }

  return { base: BASE, alive, launch, openTab, closeTab, readPage, profileLabel, show, listTabs };
}

export const agentDownloads = join(ROOT, 'data', 'agent-downloads');
const agentProfileName = config.port === 4390 ? 'FlashForward' : `FlashForward (${config.port})`;
export const agentChrome = chromeProfile(Number(process.env.FF_AGENT_CHROME_PORT || 9334), 'agent-chrome', agentDownloads, agentProfileName);
