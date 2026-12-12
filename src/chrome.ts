// Local Chrome profiles controlled through the DevTools protocol.
import { execFile, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readlinkSync, realpathSync, renameSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { homedir } from 'node:os';
import { config, ROOT } from './config.ts';
import { browserApp } from './browser-app.ts';

/** The program of the owner's browser, Chrome or Edge (app 1.16.0: src/browser-app.ts). '' when it isn't here. */
export const chromePath = () => process.env.FF_CHROME || [
  ...browserApp().bins, // /Applications, or ~/Applications when installed just for this user (app 1.8.0)
  ...(browserApp().id === 'chrome' ? ['/Applications/Chromium.app/Contents/MacOS/Chromium'] : []),
  ...['LOCALAPPDATA', 'PROGRAMFILES', 'PROGRAMFILES(X86)'].flatMap((key) => process.env[key] ? [join(process.env[key], 'Google', 'Chrome', 'Application', 'chrome.exe')] : []),
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
].find((p) => existsSync(p)) || '';

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const sh = (cmd: string, args: string[]) => new Promise<string>((ok) => execFile(cmd, args, { timeout: 5000 }, (e, out) => ok(e ? '' : String(out))));
const real = (p: string) => { try { return realpathSync(p); } catch { return p; } };

/**
 * Whose Chrome answers on this port (app 1.10.0)? FlashForward only ever uses its own: one it started, with its own
 * profile folder, with windows. Anything else on the port (a hidden "headless" Chrome a script left running, another
 * FlashForward copy's Chrome) is a stranger: pages opened there are never seen, and Google takes it for a robot.
 * Returns '' when it's ours (or nothing answers, or it can't tell), else what it is, in plain words, with how to fix it.
 * Exported for tests; `userAgent` and `commandLine` are what Chrome and macOS say about it.
 */
export function strangerChrome(port: number, profile: string, userAgent: string, commandLine: string, pid?: string) {
  const close = pid ? ` Quit it, then try again: in Terminal, run kill ${pid} (it only closes that Chrome; your own Chrome and FlashForward's data aren't touched).` : ' Quit it (or restart this Mac), then try again.';
  if (/HeadlessChrome/.test(userAgent)) return `Port ${port} is taken by a hidden Chrome with no window (“headless”) that another program started, not FlashForward. Pages opened there are never shown, so you’d never see them.${close}`;
  let dir = commandLine.match(/--user-data-dir=(.+?)(?= --|$)/)?.[1]?.trim();
  // A folder may have spaces and the last flag may be followed by a page ("… .prof about:blank"): drop trailing words
  // until it's a folder that exists.
  for (let d = dir; d && !existsSync(d) && d.includes(' ');) { d = d.slice(0, d.lastIndexOf(' ')); if (existsSync(d)) dir = d; }
  if (!dir || real(dir) === real(profile) || dir === profile) return '';
  const other = dir.match(/^(.*)\/data\/[^/]+$/)?.[1];
  return other && existsSync(join(other, 'package.json'))
    ? `Port ${port} is taken by the Chrome of another FlashForward copy (in ${other}), so this one can’t open its own. Quit that copy’s Chrome, or give this copy its own port in its .env file (${/[/\\]agent-(chrome|edge)$/.test(profile) ? `FF_AGENT_CHROME_PORT=${port + 100}` : `FF_DEBUG_CHROME_PORT=${port + 100}`}), then restart it.`
    : `Port ${port} is taken by a Chrome another program started (its profile is ${dir}), not FlashForward’s.${close}`;
}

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

/** FlashForward's Chrome open as a normal window (1.14.0, after the owner signed in to Google there). */
export const PLAIN_OPEN = 'FlashForward’s Chrome is open as a normal window (after signing in to Google there), so Flash ' +
  'can’t connect to it. Bring that window to the front, choose Chrome → Quit Google Chrome, then try again.';
/** The same, in the owner's browser's words (app 1.16.0: Edge → Quit Microsoft Edge). */
export const plainOpenMessage = () => browserApp().id === 'chrome' ? PLAIN_OPEN : PLAIN_OPEN.replace('Chrome → Quit Google Chrome', `${browserApp().short} → Quit ${browserApp().name}`).replace('FlashForward’s Chrome', `FlashForward’s ${browserApp().short}`);

export function chromeProfile(port: number, directory: string, downloadDir?: string, profileName?: string) {
  // Each browser its own folder (app 1.16.1): Chrome and Edge lock saved sign-ins with different Keychain keys, and the
  // newer one upgrades a profile the older can't open again. Chrome keeps the folder it always had (agent-chrome,
  // debug-chrome); Edge gets its own (agent-edge, debug-edge), so switching back and forth keeps each one's sign-ins.
  const profileDir = () => join(ROOT, 'data', browserApp().id === 'edge' ? directory.replace(/chrome/, 'edge') : directory);
  const BASE = `http://127.0.0.1:${port}`;
  let downloadSession: { url: string; client: Awaited<ReturnType<typeof cdp>> } | undefined;
  let launching: Promise<string> | undefined;
  let namingAttempt = '';

  function profileLabel() {
    const name = profileName ?? '';
    if (!name) return { name, named: false };
    try {
      const { profile: prefs } = JSON.parse(readFileSync(join(profileDir(), 'Local State'), 'utf8'));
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
    const settingsPage = `${browserApp().scheme}://settings/manageProfile`;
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

  let owned: { ws: string; why: string } | undefined;
  /** '' if the Chrome on this port is FlashForward's own (or none answers), else why it isn't (app 1.10.0). Asked once
   *  per Chrome that answers (its DevTools address changes when it restarts). */
  async function stranger(v?: any): Promise<string> {
    v ??= await fetch(`${BASE}/json/version`, { signal: AbortSignal.timeout(1500) }).then((r) => r.ok ? r.json() : null).catch(() => null);
    if (!v?.webSocketDebuggerUrl) return '';
    if (owned && owned.ws === v.webSocketDebuggerUrl) return owned.why;
    let pid = '', cmd = '';
    if (process.platform !== 'win32') {
      pid = (await sh('lsof', ['-t', '-nP', `-iTCP:${port}`, '-sTCP:LISTEN'])).trim().split('\n')[0] ?? '';
      if (/^\d+$/.test(pid)) cmd = (await sh('ps', ['-ww', '-o', 'command=', '-p', pid])).trim(); else pid = '';
    }
    owned = { ws: v.webSocketDebuggerUrl, why: strangerChrome(port, profileDir(), String(v['User-Agent'] ?? ''), cmd, pid) };
    return owned.why;
  }

  /** Chrome's version line if FlashForward's own Chrome is running on this port, else '' (a stranger there too). */
  async function alive(): Promise<string> {
    try {
      const r = await fetch(`${BASE}/json/version`, { signal: AbortSignal.timeout(1500) });
      if (!r.ok) return '';
      const v = await r.json() as any;
      return (await stranger(v)) ? '' : String(v.Browser ?? 'Chrome');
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

  /**
   * The owner switched browser (app 1.16.1): FlashForward's own window of the other one may still hold the port, on our
   * own folder for that browser. It's ours, so it's closed and the chosen browser opens in its place. Never anything
   * else on the port: that's a stranger, said as before.
   */
  async function retireSwitched() {
    if (process.platform === 'win32') return;
    const listening = async () => (await sh('lsof', ['-t', '-nP', `-iTCP:${port}`, '-sTCP:LISTEN'])).trim().split('\n')[0] ?? '';
    const pid = await listening();
    if (!/^\d+$/.test(pid)) return;
    const cmd = (await sh('ps', ['-ww', '-o', 'command=', '-p', pid])).trim();
    const old = [directory, directory.replace(/chrome/, 'edge')].map((d) => join(ROOT, 'data', d)).filter((d) => d !== profileDir());
    if (!old.some((d) => new RegExp(`--user-data-dir=${d.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}( |$)`).test(cmd))) return;
    try { process.kill(Number(pid)); } catch { return; }
    for (let i = 0; i < 20 && /^\d+$/.test(await listening()); i++) await sleep(250);
    owned = undefined;
  }

  /** Start Chrome if it isn't running. It stays open until you close it. */
  async function start(): Promise<string> {
    const v = await alive();
    if (v) return v;
    await retireSwitched();
    // Something else holds the port: starting ours would fail to open it. Say what, and how to free it.
    const other = await stranger();
    if (other) throw new Error(other);
    // The profile is open as a normal Chrome (the owner signed in to Google there, 1.14.0): Chrome would hand our
    // start to it and never open the port. Say so at once instead of after 20 seconds.
    if (openPlain()) {
      // Ours may only be slow to answer: give it a few seconds before saying it's a normal window.
      for (let i = 0; i < 10; i++) { await sleep(500); const late = await alive(); if (late) return late; if (!openPlain()) break; }
      if (openPlain()) throw new Error(plainOpenMessage());
    }
    const bin = chromePath();
    if (!bin) throw new Error(`${browserApp().name} isn’t installed. Install it from ${browserApp().download}, then try again.`);
    mkdirSync(profileDir(), { recursive: true });
    // On macOS, start it with `open -g` (and no window, below) so it never jumps in front of what you're using.
    const app = process.platform === 'darwin' ? bin.match(/^(.*?\.app)\/Contents\/MacOS\//)?.[1] : undefined;
    const args = [`--remote-debugging-port=${port}`, '--remote-debugging-address=127.0.0.1', `--user-data-dir=${profileDir()}`,
      ...(profileName ? [`--window-name=${profileLabel().name}`] : []),
      '--no-first-run', '--no-default-browser-check', '--window-size=1280,900',
      // Jobs work in background tabs: keep those running at full speed, not slowed down like a tab you aren't looking at.
      '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
      // No window at start (app 1.10.0): a Chrome that opens with a window comes in front of what the owner is doing,
      // even started with `open -g`. Jobs open their own window behind; a page the owner must act on comes forward.
      '--no-startup-window'];
    const child = app ? spawn('open', ['-g', '-n', '-a', app, '--args', ...args], { detached: true, stdio: 'ignore' })
      : spawn(bin, args, { detached: true, stdio: 'ignore' });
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

  /** Is this profile open in a Chrome without FlashForward's connection? Its lock names a live process. */
  function openPlain(): boolean {
    try {
      const pid = Number(readlinkSync(join(profileDir(), 'SingletonLock')).split('-').pop());
      if (!Number.isInteger(pid) || pid <= 0) return false;
      process.kill(pid, 0);
      return true;
    } catch (e: any) { return e?.code === 'EPERM'; }
  }

  /**
   * Google won't sign in to a Chrome a program controls ("This browser or app may not be secure", 1.14.0). The owner
   * signs in to the same profile opened as a normal Chrome: FlashForward's Chrome closes, reopens without its
   * connection on Google's sign-in page, in front. Once the owner quits that window, Flash's next run reopens it as
   * before, signed in. Only Google's own sign-in addresses.
   */
  async function plainSignIn(url: string) {
    if (!/^https:\/\/(accounts\.google\.com|ads\.google\.com|search\.google\.com)\//.test(url)) throw new Error('Only Google’s sign-in opens this way.');
    const bin = chromePath();
    if (!bin) throw new Error(`${browserApp().name} isn’t installed. Install it from ${browserApp().download}, then try again.`);
    const v = await fetch(`${BASE}/json/version`, { signal: AbortSignal.timeout(1500) }).then((r) => r.ok ? r.json() : null).catch(() => null) as any;
    if (v?.webSocketDebuggerUrl && !(await stranger(v))) {
      const c = await cdp(v.webSocketDebuggerUrl);
      try { await c.send('Browser.close'); } catch { /* it closes as it answers */ } finally { c.close(); }
      for (let i = 0; i < 20 && (await alive() || openPlain()); i++) await sleep(500);
    }
    if (!openPlain()) {
      const app = process.platform === 'darwin' ? bin.match(/^(.*?\.app)\/Contents\/MacOS\//)?.[1] : undefined;
      const args = [`--user-data-dir=${profileDir()}`, '--no-first-run', '--no-default-browser-check', url];
      const child = app ? spawn('open', ['-n', '-a', app, '--args', ...args], { detached: true, stdio: 'ignore' }) : spawn(bin, args, { detached: true, stdio: 'ignore' });
      child.unref();
    }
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

  /** Open a tab. A job's tab opens in a window of its own, behind whatever the owner is using (app 1.3.0): it never
   *  comes forward or switches their tab, yet it's a shown page, so clicks, drawing and screenshots work (a hidden tab
   *  in another window doesn't take clicks: Chrome delivers them with a drawn frame). `front` only for a tab the owner
   *  asked to see (a sign-in they're about to do): it opens in the existing window, in front. */
  async function openTab(url = 'about:blank', { front = false } = {}) {
    const version = await fetch(`${BASE}/json/version`, { signal: AbortSignal.timeout(5000) }).then((r) => r.json()).catch(() => null) as { webSocketDebuggerUrl?: string } | null;
    if (!version?.webSocketDebuggerUrl) throw new Error('Chrome couldn’t open a tab (it isn’t answering).');
    const other = await stranger(version); // never a tab in a Chrome that isn't FlashForward's (app 1.10.0)
    if (other) throw new Error(other);
    const browser = await cdp(version.webSocketDebuggerUrl);
    let id: string;
    try {
      const make = (newWindow: boolean) => browser.send('Target.createTarget', { url, background: !front, newWindow });
      // In front: the existing window, or a new one when Chrome (on macOS, running with no window) has none.
      id = (await (front ? make(false).catch((e: Error) => { if (/no browser is open/i.test(e.message)) return make(true); throw e; }) : make(true))).result.targetId;
      // A minimised window is restored first (app 1.10.0): brought forward while minimised, macOS restores it but leaves
      // it behind the app the owner is in. Restored first, it comes to the front like any other window.
      if (front) {
        const win = (await browser.send('Browser.getWindowForTarget', { targetId: id }).catch(() => null))?.result;
        if (win?.bounds?.windowState === 'minimized') {
          await browser.send('Browser.setWindowBounds', { windowId: win.windowId, bounds: { windowState: 'normal' } }).catch(() => {});
          await sleep(400);
        }
      }
    } finally { browser.close(); }
    const tab = { id, webSocketDebuggerUrl: `ws://127.0.0.1:${port}/devtools/page/${id}` };
    try {
      const client = await cdp(tab.webSocketDebuggerUrl);
      if (front) await client.send('Page.bringToFront').catch(() => {});
      return { id: tab.id, client, close: async () => { client.close(); await closeOpenedBy(tab.id); await closeTab(tab.id); } };
    } catch (error) {
      await closeTab(tab.id);
      throw error;
    }
  }

  /** Close the tabs and pop-ups a job's page opened (a link with target=_blank, a "Sign in with Google" window), and
   *  theirs: they belong to the job, so they go when it ends instead of piling up in the window (app 1.3.0). */
  async function closeOpenedBy(id: string) {
    const version = await fetch(`${BASE}/json/version`, { signal: AbortSignal.timeout(3000) }).then((r) => r.json()).catch(() => null) as { webSocketDebuggerUrl?: string } | null;
    if (!version?.webSocketDebuggerUrl) return;
    const browser = await cdp(version.webSocketDebuggerUrl).catch(() => null);
    if (!browser) return;
    try {
      const { result } = await browser.send('Target.getTargets');
      const pages = (result?.targetInfos ?? []).filter((t: any) => t.type === 'page');
      const family = new Set([id]);
      for (let grew = true; grew;) {
        grew = false;
        for (const t of pages) if (t.openerId && family.has(t.openerId) && !family.has(t.targetId)) { family.add(t.targetId); grew = true; }
      }
      family.delete(id);
      for (const child of family) await closeTab(child);
    } catch { /* the job's own tab still closes */ } finally { browser.close(); }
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

  return { base: BASE, dir: profileDir, alive, stranger, launch, openTab, closeTab, closeOpenedBy, readPage, profileLabel, show, listTabs, plainSignIn, openPlain };
}

export const agentDownloads = join(ROOT, 'data', 'agent-downloads');
const agentProfileName = config.port === 4390 ? 'FlashForward' : `FlashForward (${config.port})`;
export const agentChrome = chromeProfile(Number(process.env.FF_AGENT_CHROME_PORT || 9334), 'agent-chrome', agentDownloads, agentProfileName);
