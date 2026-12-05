import { existsSync, realpathSync, writeFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { agentChrome, cdp, sleep } from './chrome.ts';

/** A task's browser permissions. Origins are exact HTTP(S) origins unless anyOrigin is set. `full` (src/browser.ts):
 *  any site, typing, and clicking table rows and plain text too (click_text), with long pages read in parts
 *  (read_text). Password fields are never typed into, in any mode. */
export type ChromeInteraction = { origins: string[]; anyOrigin?: boolean; type?: boolean; clickLabels?: string[]; typeLabelPrefix?: string; uploadDirs?: string[]; full?: boolean };

const URL_INPUT = { type: 'string', description: 'An absolute HTTP or HTTPS URL.' };
const ELEMENT_INPUT = { type: 'string', description: 'An element ID from the latest page snapshot.' };
const KEYS = { Enter: 13, Escape: 27, Tab: 9, ArrowUp: 38, ArrowDown: 40, Backspace: 8 };

export function chromeTools(interaction?: ChromeInteraction) {
  const tool = (name: string, description: string, properties: Record<string, unknown>, required: string[] = [], readOnlyHint = false) => ({
    name, description, inputSchema: { type: 'object' as const, properties, required, additionalProperties: false }, annotations: { readOnlyHint },
  });
  if (!interaction) return [tool('read_page', 'Open a URL in Chrome, read its title and visible text, and close the tab.', { url: URL_INPUT }, ['url'], true)];
  return [
    tool('navigate', 'Open a URL in the task’s Chrome tab and return its page snapshot.', { url: URL_INPUT }, ['url']),
    tool('inspect_page', 'Read the current Chrome page and its actionable elements. Use wait_ms (up to 5000) for a page or download that is still loading.',
      { wait_ms: { type: 'integer', minimum: 0, maximum: 5000 } }, [], true),
    tool('click', 'Click the specified element and return an updated snapshot.', { element: ELEMENT_INPUT }, ['element']),
    tool('scroll', 'Scroll the page, then inspect newly loaded elements. To scroll a box of its own (a pop-up, a list, an embedded form), give x, y: a point inside it in the latest screenshot.',
      { direction: { type: 'string', enum: ['up', 'down'] }, x: { type: 'number', minimum: 0 }, y: { type: 'number', minimum: 0 } }, ['direction']),
    ...(interaction.type ? [
      tool('type_text', 'Enter text in the specified field. Existing text is replaced unless append is true.',
        { element: ELEMENT_INPUT, text: { type: 'string', maxLength: 12000 }, append: { type: 'boolean' } }, ['element', 'text']),
      ...(!interaction.typeLabelPrefix ? [tool('select_option', 'Choose an option in a <select> dropdown by option text or value.',
        { element: ELEMENT_INPUT, value: { type: 'string', maxLength: 500 } }, ['element', 'value'])] : []),
      tool('press_key', 'Send a key to the focused element and return an updated snapshot.',
        { key: { type: 'string', enum: Object.keys(KEYS) } }, ['key']),
    ] : []),
    ...(interaction.full ? [
      tool('click_text', 'Click the visible element whose text matches (e.g. a table row, a tab or a menu entry that has no element ID), then return an updated snapshot. Use nth for the 2nd, 3rd… match.',
        { text: { type: 'string', minLength: 1, maxLength: 200 }, nth: { type: 'integer', minimum: 1, maximum: 50 } }, ['text']),
      tool('read_text', 'Read the page’s visible text from a character offset (20,000 characters at a time), for pages longer than the snapshot.',
        { offset: { type: 'integer', minimum: 0 } }, [], true),
      tool('screenshot', 'See the page as a person does: a picture of what is on screen now, and where that is on the page (pages scroll: the result says what is above and below). Use it whenever the snapshot and the page seem to disagree (a control you expect isn’t listed, a click fails, nothing seems to happen). scroll_to top / bottom, or a y in page pixels, first moves there. Points in the picture are what click_at takes.',
        { scroll_to: { type: 'string', enum: ['top', 'bottom'] }, y: { type: 'number', minimum: 0 } }, [], true),
      tool('click_at', 'Click at a point of the latest screenshot (x, y in its pixels), for anything the snapshot doesn’t list or can’t click. Returns an updated snapshot.',
        { x: { type: 'number', minimum: 0 }, y: { type: 'number', minimum: 0 } }, ['x', 'y']),
      ...(interaction.type ? [tool('type_here', 'Type into whatever has the focus now (after click_at on a field, or Tab). Existing text is replaced unless append is true. Never types into a password field.',
        { text: { type: 'string', maxLength: 12000 }, append: { type: 'boolean' } }, ['text'])] : []),
    ] : []),
    ...(interaction.uploadDirs?.length ? [
      tool('upload_file', 'Attach a local file from the business folder to a file field (role "file" in the snapshot, listed even when the page hides it), or to the upload button that stands for one.',
        { element: ELEMENT_INPUT, path: { type: 'string', maxLength: 1000 } }, ['element', 'path']),
    ] : []),
  ];
}

export function chromeUrl(raw: unknown, probe?: string): URL {
  let url: URL;
  try { url = new URL(String(raw ?? '')); } catch { throw new Error('Give an absolute HTTP or HTTPS URL.'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('Give an HTTP or HTTPS URL.');
  if (probe && url.href !== probe) throw new Error('Open the Chrome check URL provided by FlashForward.');
  return url;
}

type AxNode = { role?: { value: string }; name?: { value: string }; ignored?: boolean; backendDOMNodeId?: number; properties?: { name: string; value: { value: unknown } }[] };
const ACTIONABLE = new Set(['button', 'link', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'combobox', 'listbox', 'option',
  'textbox', 'searchbox', 'spinbutton', 'checkbox', 'radio', 'switch', 'tab', 'treeitem', 'DisclosureTriangle']);
const TYPEABLE = new Set(['textbox', 'searchbox', 'combobox', 'spinbutton']);
// Full browser tasks may also click rows and cells (Search Console's report tables, Gmail's message list).
const ACTIONABLE_FULL = new Set([...ACTIONABLE, 'row', 'gridcell', 'cell', 'listitem', 'article']);
const normalizeLabel = (label: string) => label.trim().replace(/\s+/g, ' ').toLowerCase();

/** Width and height of a JPEG, from its frame header. */
function jpegSize(b: Buffer): { w: number; h: number } | null {
  for (let i = 2; i + 9 < b.length;) {
    if (b[i] !== 0xff) return null;
    const m = b[i + 1], len = b.readUInt16BE(i + 2);
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
    i += 2 + len;
  }
  return null;
}

/** One CLI run owns one tab. Elements come from the accessibility tree and are refreshed after page actions. In a full
 *  task, embedded pages (iframes: a Jotform or Tally form, an upload widget) are read and worked too, also when they
 *  come from another site and Chrome runs them as their own target. */
export function chromeSession(scope: ChromeInteraction, probe?: string, tabFile?: string) {
  type Client = Awaited<ReturnType<typeof cdp>>;
  /** An embedded page: the client that reaches it, its frame, and the frame it sits in (none: the page itself). */
  type Frame = { key: string; client: Client; frameId: string; host: string; parent?: Frame };
  let tab: Awaited<ReturnType<typeof agentChrome.openTab>> | undefined;
  const elements = new Map<string, { node: number; frame?: Frame }>();
  const targets = new Map<string, Client>(); // embedded pages Chrome runs as their own target, by target id
  const allowedLabels = scope.clickLabels && new Set(scope.clickLabels.map(normalizeLabel));
  const typePrefix = scope.typeLabelPrefix && normalizeLabel(scope.typeLabelPrefix);
  const mayType = (role: string, label: string) => scope.type && TYPEABLE.has(role) && (!typePrefix || normalizeLabel(label).startsWith(typePrefix));
  let typedElement: number | undefined;
  let sequence = 0;
  // A click that opens the computer's file picker ("Add logo"): the picker is caught (it never opens on the owner's
  // screen) and the field it was for is offered in the next snapshot, to upload_file.
  let picker: Client | undefined;
  let chooser: number | undefined;
  let shot: { w: number; h: number; cssW: number; cssH: number; sx: number; sy: number } | undefined; // the latest screenshot, for click_at
  let listed: { element: string; role: string; label: string; frame?: string }[] = []; // the latest snapshot, for hints
  let lastFail = '', fails = 0; // the same failure again and again: say so, and what else to try

  const client = () => {
    if (!tab) throw new Error('Open a page with navigate first.');
    return tab.client;
  };
  const checkUrl = (raw: unknown) => {
    const url = chromeUrl(raw, probe);
    if (!scope.anyOrigin && !scope.origins.includes(url.origin)) throw new Error(`This browser task can interact only on ${scope.origins.join(', ')}. Open FlashForward Chrome to sign in if needed.`);
    return url;
  };
  const checkedFrame = async () => {
    const { result } = await client().send('Page.getFrameTree');
    const frame = result.frameTree.frame;
    if (frame.unreachableUrl) throw new Error('Chrome couldn’t load the page.');
    const url = checkUrl(frame.url + (frame.urlFragment ?? '')).href;
    return { id: frame.id as string, url };
  };
  const dropTargets = () => { for (const c of targets.values()) c.close(); targets.clear(); };
  const close = async () => { const current = tab; tab = undefined; elements.clear(); dropTargets(); picker?.close(); picker = undefined; await current?.close(); };
  const hostOf = (u: string) => { try { return new URL(u).host; } catch { return ''; } };

  /** The tab's embedded pages (full tasks only), up to 8, nested up to 3 deep. */
  async function framesOf(): Promise<Frame[]> {
    if (!scope.full || !tab) return [];
    const list = await fetch(`${agentChrome.base}/json/list`, { signal: AbortSignal.timeout(5000) }).then((r) => r.json()).catch(() => []) as any[];
    const own = new Map(list.filter((t) => t.type === 'iframe' && t.webSocketDebuggerUrl).map((t) => [String(t.id), t]));
    for (const [id, c] of targets) if (!own.has(id) || !c.isOpen()) { c.close(); targets.delete(id); }
    const out: Frame[] = [];
    const clientFor = async (id: string) => {
      let c = targets.get(id);
      if (!c) { c = await cdp(own.get(id).webSocketDebuggerUrl); targets.set(id, c); }
      return c;
    };
    const visit = async (tree: any, parent: Frame | undefined, c: Client, depth: number) => {
      for (const ch of tree.childFrames ?? []) {
        if (out.length >= 8 || depth > 3) return;
        const id = String(ch.frame.id);
        if (out.some((f) => f.key === id)) continue;
        if (own.has(id)) await addTarget(id, parent, depth);
        else if (/^https?:/.test(ch.frame.url)) {
          const f: Frame = { key: id, client: c, frameId: id, host: hostOf(ch.frame.url), parent };
          out.push(f);
          await visit(ch, f, c, depth + 1);
        }
      }
    };
    const addTarget = async (id: string, parent: Frame | undefined, depth: number) => {
      const c = await clientFor(id).catch(() => null);
      if (!c) return;
      const tree = (await c.send('Page.getFrameTree').catch(() => null))?.result?.frameTree;
      if (!tree || !/^https?:/.test(tree.frame.url)) return;
      const f: Frame = { key: id, client: c, frameId: String(tree.frame.id), host: hostOf(tree.frame.url), parent };
      out.push(f);
      await visit(tree, f, c, depth + 1);
    };
    const main = (await client().send('Page.getFrameTree')).result.frameTree;
    await visit(main, undefined, client(), 1);
    // Embedded pages from another site that the page's own tree doesn't list: their target names its parent.
    for (let more = true; more && out.length < 8;) {
      more = false;
      for (const [id, t] of own) {
        if (out.some((f) => f.key === id)) continue;
        const parentId = String(t.parentId ?? '');
        const parent = parentId === tab.id ? undefined : out.find((f) => f.key === parentId);
        if (parentId !== tab.id && !parent) continue;
        await addTarget(id, parent, parent ? 2 : 1);
        more = true;
        if (out.length >= 8) break;
      }
    }
    return out;
  }

  /** Run an expression in an embedded page. */
  async function evalIn(f: Frame, expression: string) {
    const world = await f.client.send('Page.createIsolatedWorld', { frameId: f.frameId, worldName: 'FlashForward' });
    const r = await f.client.send('Runtime.evaluate', { expression, contextId: world.result.executionContextId, returnByValue: true });
    return r.result?.result?.value;
  }

  /** Where an embedded page's top-left corner is in the tab's viewport. */
  async function offsetOf(f?: Frame): Promise<{ x: number; y: number }> {
    if (!f) return { x: 0, y: 0 };
    const parentClient = f.parent?.client ?? client();
    const owner = await parentClient.send('DOM.getFrameOwner', { frameId: f.frameId });
    const box = await parentClient.send('DOM.getBoxModel', { backendNodeId: owner.result.backendNodeId });
    const q = box.result.model.content as number[];
    const up = await offsetOf(f.parent);
    return { x: up.x + q[0], y: up.y + q[1] };
  }

  /** The file fields of a page or an embedded page, hidden ones too (an "Add logo" area usually hides its own): each
   *  with the words near it, so the agent can upload without finding a button that stands for it. */
  async function fileFields(c: Client, frameId?: string): Promise<{ node: number; label: string }[]> {
    if (!scope.uploadDirs?.length) return [];
    const contextId = frameId ? (await c.send('Page.createIsolatedWorld', { frameId, worldName: 'FlashForward' })).result.executionContextId : undefined;
    const list = await c.send('Runtime.evaluate', { expression: `[...document.querySelectorAll('input[type=file]')].filter((f) => !f.disabled).slice(0, 10)`, ...(contextId && { contextId }), objectGroup: 'flash-files' });
    try {
      const props = await c.send('Runtime.getProperties', { objectId: list.result.result.objectId, ownProperties: true });
      const out: { node: number; label: string }[] = [];
      for (const p of props.result.result as any[]) {
        if (!/^\d+$/.test(p.name) || !p.value?.objectId) continue;
        const d = await c.send('DOM.describeNode', { objectId: p.value.objectId });
        const words = await c.send('Runtime.callFunctionOn', { objectId: p.value.objectId, returnByValue: true, functionDeclaration: `function () {
          const own = [...(this.labels ?? [])].map((l) => l.innerText).join(' ') || this.getAttribute('aria-label') || this.name || '';
          // The words a person sees by it: the element just before it ("Add logo"), else its box, nearest first.
          let near = '';
          for (let el = this, i = 0; el && i < 4 && !near.trim(); el = el.parentElement, i++) {
            for (let prev = el.previousElementSibling, j = 0; prev && j < 2 && !near.trim(); prev = prev.previousElementSibling, j++) near = prev.innerText || '';
            if (!near.trim() && el.parentElement && (el.parentElement.innerText || '').length < 300) near = el.parentElement.innerText || '';
          }
          return ('File upload: ' + (own || near).trim().replace(/\\s+/g, ' ').slice(0, 80) + (this.accept ? ' (accepts ' + this.accept + ')' : '')).trim();
        }` });
        out.push({ node: d.result.node.backendNodeId, label: String(words.result.result.value ?? 'File upload') });
      }
      return out;
    } finally { await c.send('Runtime.releaseObjectGroup', { objectGroup: 'flash-files' }).catch(() => {}); }
  }

  async function snapshot(wait = 0) {
    if (wait) await sleep(wait);
    await checkedFrame();
    const c = client();
    const { result } = await c.send('Accessibility.getFullAXTree', { depth: 40 });
    const page = await c.evaluate(`({ title: document.title, text: document.body?.innerText.slice(0, 7000) ?? '' })`);
    const frames = await framesOf().catch(() => [] as Frame[]);
    const { url } = await checkedFrame();
    elements.clear();
    const controls: { element: string; role: string; label: string; frame?: string }[] = [];
    const cap = scope.full ? 450 : 160;
    const add = (nodes: AxNode[], frame?: Frame) => {
      const seen = new Set<number>();
      for (const node of nodes) {
        if (controls.length >= cap) return;
        // A rich-text editor (contenteditable: TipTap, ProseMirror, Quill…) is often "generic" in the tree: its focusable
        // root is listed as a textbox, so it can be typed into like one.
        const rich = scope.type && node.properties?.some((p) => p.name === 'editable' && p.value.value === 'richtext')
          && node.properties?.some((p) => p.name === 'focusable' && p.value.value === true);
        const role = rich && !TYPEABLE.has(node.role?.value ?? '') ? 'textbox' : node.role?.value ?? '';
        const id = node.backendDOMNodeId;
        if (!id || seen.has(id) || node.ignored || !(scope.full ? ACTIONABLE_FULL : ACTIONABLE).has(role) || node.properties?.some((p) => p.name === 'disabled' && p.value.value === true)) continue;
        const label = ((node.name?.value ?? '').trim() || (rich ? 'Rich text editor' : '')).slice(0, 180);
        // Only the named controls are listed for clicking, but text fields stay listed when the task may type (the click
        // itself is still checked against clickLabels below, so a listed field can be typed into, never clicked).
        if (allowedLabels && !allowedLabels.has(normalizeLabel(label)) && !mayType(role, label)) continue;
        const element = `e${++sequence}`;
        elements.set(element, { node: id, frame });
        seen.add(id);
        controls.push({ element, role, label, ...(frame && { frame: frame.host }) });
      }
    };
    add(result.nodes as AxNode[]);
    const addFiles = (files: { node: number; label: string }[], frame?: Frame) => {
      for (const f of files) {
        if (controls.length >= cap || [...elements.values()].some((e) => e.node === f.node && e.frame === frame)) continue;
        const element = `e${++sequence}`;
        elements.set(element, { node: f.node, frame });
        controls.push({ element, role: 'file', label: f.label, ...(frame && { frame: frame.host }) });
      }
    };
    addFiles(await fileFields(c).catch(() => []));
    let picked = '';
    if (chooser) {
      const known = [...elements.entries()].find(([, e]) => e.node === chooser && !e.frame)?.[0];
      if (known) picked = known;
      else { picked = `e${++sequence}`; elements.set(picked, { node: chooser }); controls.push({ element: picked, role: 'file', label: 'File upload: the file picker your last click opened' }); }
      chooser = undefined;
    }
    const embedded: { url: string; host: string; text: string }[] = [];
    for (const f of frames) {
      const ax = await f.client.send('Accessibility.getFullAXTree', { depth: 40, frameId: f.frameId }).catch(() => null);
      const before = controls.length;
      if (ax) add(ax.result.nodes as AxNode[], f);
      addFiles(await fileFields(f.client, f.frameId).catch(() => []), f);
      if (controls.length === before) continue; // a pixel, an ad slot, a hidden captcha frame: nothing to work
      const info = await evalIn(f, `({ url: location.href, text: document.body?.innerText.slice(0, 1500) ?? '' })`).catch(() => null);
      embedded.push({ url: String(info?.url ?? '').slice(0, 600), host: f.host, text: String(info?.text ?? '') });
    }
    listed = controls;
    return { url, ...page, elements: controls,
      ...(picked && { picker: `Your click opened a file picker: upload the file with upload_file on ${picked}.` }),
      ...(embedded.length && { embedded, note: 'Elements with a frame are inside a page embedded in this one (a form, an upload widget): use them like the others. Don’t navigate to an embedded page after typing into this one: what you typed would be lost.' }) };
  }

  async function onElement(raw: unknown, fn: string, args: unknown[] = []) {
    const el = elements.get(String(raw));
    if (!el) throw new Error('Use an element ID from the latest snapshot.');
    const c = el.frame?.client ?? client();
    const frameId = el.frame?.frameId ?? (await checkedFrame()).id;
    const world = await c.send('Page.createIsolatedWorld', { frameId, worldName: 'FlashForward' });
    const executionContextId = world.result.executionContextId;
    const resolved = await c.send('DOM.resolveNode', { backendNodeId: el.node, executionContextId, objectGroup: 'flash' });
    try {
      const { result } = await c.send('Runtime.callFunctionOn', { objectId: resolved.result.object.objectId,
        functionDeclaration: fn, arguments: args.map((value) => ({ value })), returnByValue: true, awaitPromise: true });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description?.split('\n')[0] || 'The element changed. Inspect the page again.');
      return result.result.value;
    } finally { await c.send('Runtime.releaseObjectGroup', { objectGroup: 'flash' }).catch(() => {}); }
  }

  /** Click an element with the mouse, where it is on screen (inside an embedded page too). */
  async function clickElement(raw: unknown) {
    const el = elements.get(String(raw));
    if (!el) throw new Error('Use an element ID from the latest snapshot.');
    // Measured after the page has painted the scroll: a click sent sooner lands where the element used to be.
    const where = `async function () {
      if (!this.isConnected) throw new Error('This element is gone. Inspect the page again.');
      const settle = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      this.scrollIntoView({ block: 'center', inline: 'center' });
      await settle();
      // A styled checkbox or radio is often hidden under (or replaced by) its own label: clicking the label is the same.
      const labels = [...(this.labels ?? [])];
      const own = (hit) => hit && (this.contains(hit) || labels.some((l) => l.contains(hit)));
      const at = (el) => {
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) return null;
        const x = (Math.max(0, r.left) + Math.min(r.right, innerWidth)) / 2;
        const y = (Math.max(0, r.top) + Math.min(r.bottom, innerHeight)) / 2;
        return own(this.getRootNode().elementFromPoint(x, y)) ? { x, y } : null;
      };
      let p = at(this);
      for (const l of labels) { if (p) break; l.scrollIntoView({ block: 'center', inline: 'center' }); await settle(); p = at(l); }
      if (!p) {
        const r = this.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) throw new Error('This element is hidden (it has no size on screen): the page shows something else in its place. Take a screenshot, then click_at what a person would click.');
        const cover = this.getRootNode().elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
        const what = cover ? (cover.getAttribute('aria-label') || cover.innerText || cover.getAttribute('alt') || '').trim().replace(/\\s+/g, ' ').slice(0, 60) : '';
        throw new Error(cover ? 'This element is covered by <' + cover.tagName.toLowerCase() + '>' + (what ? ' "' + what + '"' : '') + ' (a pop-up, a cookie banner, a styled label or overlay). Close or click that first, or take a screenshot and click_at the spot a person would click.' : 'This element is out of view. Scroll, then inspect the page again.');
      }
      return p;
    }`;
    const inner = await onElement(raw, where);
    let point = inner;
    if (el.frame) {
      // Inside an embedded page: its position in the tab, scrolled into the tab's view first if needed.
      let off = await offsetOf(el.frame);
      const view = await client().evaluate('({ w: innerWidth, h: innerHeight })');
      const y = off.y + inner.y;
      if (y < 0 || y > view.h) { await client().evaluate(`window.scrollBy(0, ${Math.round(y - view.h / 2)})`); await sleep(250); off = await offsetOf(el.frame); }
      point = { x: off.x + inner.x, y: off.y + inner.y };
      if (point.y < 0 || point.y > view.h || point.x < 0 || point.x > view.w) throw new Error('This element is out of view. Scroll and inspect the page again.');
    }
    await client().send('Input.dispatchMouseEvent', { ...point, type: 'mousePressed', button: 'left', clickCount: 1 });
    await client().send('Input.dispatchMouseEvent', { ...point, type: 'mouseReleased', button: 'left', clickCount: 1 });
  }

  async function call(name: string, args: Record<string, unknown>) {
    if (name === 'navigate') {
      const url = checkUrl(args.url);
      typedElement = undefined;
      if (!tab) {
        tab = await agentChrome.openTab();
        if (tabFile) writeFileSync(tabFile, tab.id);
      }
      if (!picker && scope.uploadDirs?.length) {
        const ws = (await agentChrome.listTabs().catch(() => [])).find((t) => t.id === tab!.id)?.webSocketDebuggerUrl;
        if (ws) {
          picker = await cdp(ws, (e) => { if (e.method === 'Page.fileChooserOpened' && e.params?.backendNodeId) chooser = e.params.backendNodeId; }).catch(() => undefined);
          await picker?.send('Page.enable').catch(() => {});
          await picker?.send('Page.setInterceptFileChooserDialog', { enabled: true }).catch(() => {});
        }
      }
      dropTargets();
      const { result } = await client().send('Page.navigate', { url: url.href });
      if (result.errorText) throw new Error(`Chrome couldn’t open the page (${result.errorText}).`);
      return snapshot(900);
    }
    if (name === 'inspect_page') return snapshot(Math.max(0, Math.min(5000, Number(args.wait_ms) || 0)));
    const c = client();
    const liveNode = async (raw: unknown) => {
      const el = elements.get(String(raw));
      if (!el) throw new Error('Use an element ID from the latest snapshot.');
      if (!el.frame) await checkedFrame();
      const { result } = await (el.frame?.client ?? c).send('Accessibility.getPartialAXTree', { backendNodeId: el.node, fetchRelatives: false });
      return (result.nodes as AxNode[])[0];
    };
    if (name === 'click') {
      if (!elements.has(String(args.element))) throw new Error('Use an element ID from the latest snapshot.');
      if (allowedLabels) {
        const liveLabel = (await liveNode(args.element))?.name?.value ?? '';
        if (!allowedLabels.has(normalizeLabel(liveLabel))) throw new Error(`This task can click only these controls: ${scope.clickLabels!.join(', ')}.`);
      }
      await clickElement(args.element);
    } else if (name === 'click_text' && scope.full) {
      await checkedFrame();
      const want = String(args.text ?? '').trim();
      if (!want) throw new Error('Give the text to click.');
      if (allowedLabels && !allowedLabels.has(normalizeLabel(want))) throw new Error('This task can click only the named controls in its scope.');
      const nth = Math.max(1, Math.min(50, Number(args.nth) || 1));
      // The smallest visible elements whose text matches (exactly first, then containing it), in page order.
      const point = await c.evaluate(`(async () => {
        const want = ${JSON.stringify(want.toLowerCase().replace(/\s+/g, ' '))};
        const norm = (s) => String(s || '').trim().replace(/\\s+/g, ' ').toLowerCase();
        const visible = (el) => { const r = el.getBoundingClientRect(); const st = getComputedStyle(el); return r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && st.display !== 'none'; };
        const all = [...document.querySelectorAll('body *')].filter((el) => !['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(el.tagName));
        const pick = (test) => all.filter((el) => test(norm(el.innerText)) && visible(el) && ![...el.children].some((ch) => test(norm(ch.innerText)) && visible(ch)));
        let hits = pick((t) => t === want);
        if (!hits.length && ${!allowedLabels}) hits = pick((t) => t.includes(want));
        const el = hits[${nth - 1}];
        if (!el) return { error: hits.length ? 'Only ' + hits.length + ' matches on the page.' : 'No visible element with that text. Inspect the page again.' };
        el.scrollIntoView({ block: 'center', inline: 'center' });
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const r = el.getBoundingClientRect();
        const x = (Math.max(0, r.left) + Math.min(r.right, innerWidth)) / 2;
        const y = (Math.max(0, r.top) + Math.min(r.bottom, innerHeight)) / 2;
        const hit = el.getRootNode().elementFromPoint(x, y);
        if (!hit || !el.contains(hit)) return { error: 'This text is covered or out of view. Inspect the page again.' };
        return { x, y };
      })()`);
      if (!point || point.error) throw new Error(point?.error || 'Couldn’t find that text (it may be inside an embedded page: use its element ID).');
      await c.send('Input.dispatchMouseEvent', { x: point.x, y: point.y, type: 'mousePressed', button: 'left', clickCount: 1 });
      await c.send('Input.dispatchMouseEvent', { x: point.x, y: point.y, type: 'mouseReleased', button: 'left', clickCount: 1 });
    } else if (name === 'read_text' && scope.full) {
      await checkedFrame();
      const offset = Math.max(0, Number(args.offset) || 0);
      return c.evaluate(`(() => { const t = document.body ? document.body.innerText : ''; return { url: location.href, total: t.length, offset: ${offset}, text: t.slice(${offset}, ${offset} + 20000) }; })()`);
    } else if (name === 'type_text' && scope.type) {
      const text = args.text;
      if (typeof text !== 'string' || !text.length || text.length > 12000) throw new Error('Give 1 to 12,000 characters of text.');
      const el = elements.get(String(args.element));
      if (typePrefix && el) {
        const current = await liveNode(args.element);
        if (!mayType(current?.role?.value ?? '', current?.name?.value ?? '')) throw new Error('Choose the input field named for this task.');
      }
      const focus = `function (append) {
        const field = this instanceof HTMLTextAreaElement || this instanceof HTMLInputElement && ['text', 'search', 'url', 'tel', 'email', 'number'].includes(this.type);
        if (!this.isConnected || !(field || this.isContentEditable) || this.disabled || this.readOnly) throw new Error('Choose an editable text field.');
        this.scrollIntoView({ block: 'center', inline: 'center' });
        this.focus();
        if (this.getRootNode().activeElement !== this) throw new Error('Couldn’t focus this field. Inspect the page again.');
        if (field) {
          if (!append) this.select();
          else if (this.selectionStart != null) this.setSelectionRange(this.value.length, this.value.length);
        } else {
          const range = document.createRange();
          range.selectNodeContents(this);
          if (append) range.collapse(false);
          const selection = getSelection();
          selection.removeAllRanges();
          selection.addRange(range);
        }
      }`;
      // In an embedded page, a real click first: a page from another site only takes focus from the user's own input.
      if (el?.frame) {
        await onElement(args.element, `function () { const f = this instanceof HTMLTextAreaElement || this instanceof HTMLInputElement && ['text', 'search', 'url', 'tel', 'email', 'number'].includes(this.type); if (!(f || this.isContentEditable)) throw new Error('Choose an editable text field.'); }`);
        await clickElement(args.element);
      }
      await onElement(args.element, focus, [args.append === true]);
      await c.send('Input.insertText', { text });
      typedElement = el?.node;
    } else if (name === 'select_option' && scope.type && !typePrefix) {
      const val = String(args.value ?? '');
      await onElement(args.element, `function (want) {
        if (!(this instanceof HTMLSelectElement) || this.disabled) throw new Error('Choose an enabled <select> element.');
        const norm = (s) => String(s ?? '').trim().toLowerCase();
        const opts = [...this.options];
        const match = opts.find((o) => o.value === want || o.text.trim() === want)
          || opts.find((o) => norm(o.value) === norm(want) || norm(o.text) === norm(want))
          || opts.find((o) => norm(o.text).includes(norm(want)));
        if (!match) throw new Error('No matching option found in this dropdown.');
        this.value = match.value;
        this.dispatchEvent(new Event('input', { bubbles: true }));
        this.dispatchEvent(new Event('change', { bubbles: true }));
      }`, [val]);
    } else if (name === 'upload_file' && scope.uploadDirs?.length) {
      const el = elements.get(String(args.element));
      if (!el) throw new Error('Use an element ID from the latest snapshot.');
      const rawPath = String(args.path ?? '');
      if (!rawPath || !existsSync(rawPath)) throw new Error('File not found for upload.');
      const real = realpathSync(rawPath);
      const okDir = scope.uploadDirs.some((d) => { try { const rd = realpathSync(d); return real.startsWith(rd + sep) || real === rd; } catch { return false; } });
      if (!okDir) throw new Error('That file is outside the allowed business media folder.');
      if (!el.frame) await checkedFrame();
      // The element named, or the file field an upload button stands for (widgets hide theirs): the nearest one.
      const fc = el.frame?.client ?? c;
      const world = await fc.send('Page.createIsolatedWorld', { frameId: el.frame?.frameId ?? (await checkedFrame()).id, worldName: 'FlashForward' });
      const resolved = await fc.send('DOM.resolveNode', { backendNodeId: el.node, executionContextId: world.result.executionContextId, objectGroup: 'flash' });
      try {
        const { result } = await fc.send('Runtime.callFunctionOn', { objectId: resolved.result.object.objectId, returnByValue: false, functionDeclaration: `function () {
          const file = (n) => n instanceof HTMLInputElement && n.type === 'file' && !n.disabled;
          if (file(this)) return this;
          for (let up = this; up; up = up.parentElement) { const f = [...up.querySelectorAll('input[type=file]')].find(file); if (f) return f; }
          const all = [...document.querySelectorAll('input[type=file]')].filter(file);
          if (all.length === 1) return all[0];
          throw new Error(all.length ? 'Several file fields here: choose the one for this upload.' : 'No file field here.');
        }` });
        if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description?.split('\n')[0] || 'No file field here.');
        await fc.send('DOM.setFileInputFiles', { files: [resolve(real)], objectId: result.result.objectId });
      } finally { await fc.send('Runtime.releaseObjectGroup', { objectGroup: 'flash' }).catch(() => {}); }
    } else if (name === 'press_key' && scope.type && typeof args.key === 'string' && Object.hasOwn(KEYS, args.key)) {
      await checkedFrame();
      const key = args.key as keyof typeof KEYS;
      if (typePrefix) {
        const { result } = await c.send('Accessibility.getFullAXTree', { depth: 40 });
        const active = (result.nodes as AxNode[]).find((n) => n.backendDOMNodeId === typedElement && n.properties?.some((p) => p.name === 'focused' && p.value.value === true));
        if (key !== 'Enter' || !active || !mayType(active.role?.value ?? '', active.name?.value ?? '')) throw new Error('Enter can only submit the input field named for this task.');
      }
      const input = { key, code: key, windowsVirtualKeyCode: KEYS[key], ...(key === 'Enter' ? { text: '\r' } : {}) };
      await c.send('Input.dispatchKeyEvent', { ...input, type: 'keyDown' });
      await c.send('Input.dispatchKeyEvent', { ...input, type: 'keyUp' });
    } else if (name === 'scroll' && (args.direction === 'up' || args.direction === 'down')) {
      await checkedFrame();
      // At a point of the latest screenshot (a box with its own scrollbar), else the middle of the page.
      const mid = await c.evaluate('({ x: innerWidth / 2, y: innerHeight / 2 })');
      const at = shot && args.x !== undefined && args.y !== undefined ? { x: Number(args.x) * shot.cssW / shot.w, y: Number(args.y) * shot.cssH / shot.h } : mid;
      await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y });
      await c.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: at.x, y: at.y, deltaX: 0, deltaY: args.direction === 'down' ? 640 : -640 });
    } else if (name === 'screenshot' && scope.full) {
      await checkedFrame();
      const to = args.scroll_to === 'top' ? '0' : args.scroll_to === 'bottom' ? 'document.documentElement.scrollHeight' : Number.isFinite(Number(args.y)) && args.y !== undefined ? String(Math.max(0, Number(args.y))) : '';
      if (to) { await c.evaluate(`window.scrollTo(0, ${to})`); await sleep(350); }
      const view = await c.evaluate('({ w: innerWidth, h: innerHeight, sx: scrollX, sy: scrollY, page: Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight ?? 0) })');
      const { result } = await c.send('Page.captureScreenshot', { format: 'jpeg', quality: 60 });
      const data = String(result.data);
      const size = jpegSize(Buffer.from(data, 'base64')) ?? { w: view.w, h: view.h };
      shot = { w: size.w, h: size.h, cssW: view.w, cssH: view.h, sx: view.sx, sy: view.sy };
      const top = Math.round(view.sy), bottom = Math.round(view.sy + view.h), total = Math.round(view.page);
      const where = total <= view.h + 2 ? 'The whole page fits on screen.'
        : `Showing ${top}–${Math.min(bottom, total)} of ${total} page pixels${top > 2 ? ' (more above)' : ''}${bottom < total - 2 ? ' (more below: scroll down, or screenshot with a larger y)' : ''}.`;
      return { __image: { data, mimeType: 'image/jpeg' }, url: (await checkedFrame()).url, width: size.w, height: size.h, scroll: { top, bottom: Math.min(bottom, total), page: total },
        note: `${where} click_at takes points of this picture (0,0 is its top left). A box with its own scrollbar (a pop-up, a list) scrolls with scroll and a point inside it.` };
    } else if (name === 'click_at' && scope.full) {
      await checkedFrame();
      if (!shot) throw new Error('Take a screenshot first: click_at takes a point of the latest screenshot.');
      const x = Number(args.x), y = Number(args.y);
      if (!(x >= 0 && y >= 0 && x <= shot.w && y <= shot.h)) throw new Error(`Give a point inside the screenshot (0–${shot.w}, 0–${shot.h}).`);
      // The page scrolled since the picture: back to where it was taken, so the point is the one that was seen.
      const now = await c.evaluate('({ sx: scrollX, sy: scrollY })');
      if (Math.abs(now.sy - shot.sy) > 2 || Math.abs(now.sx - shot.sx) > 2) { await c.evaluate(`window.scrollTo(${shot.sx}, ${shot.sy})`); await sleep(250); }
      const point = { x: x * shot.cssW / shot.w, y: y * shot.cssH / shot.h };
      await c.send('Input.dispatchMouseEvent', { ...point, type: 'mouseMoved' });
      await c.send('Input.dispatchMouseEvent', { ...point, type: 'mousePressed', button: 'left', clickCount: 1 });
      await c.send('Input.dispatchMouseEvent', { ...point, type: 'mouseReleased', button: 'left', clickCount: 1 });
    } else if (name === 'type_here' && scope.full && scope.type) {
      const text = args.text;
      if (typeof text !== 'string' || !text.length || text.length > 12000) throw new Error('Give 1 to 12,000 characters of text.');
      await checkedFrame();
      // What has the focus, down through embedded pages (another site's page answers for itself).
      const probe = `(() => { let d = document, a = d.activeElement; while (a && a.tagName === 'IFRAME') { try { d = a.contentDocument; a = d && d.activeElement; } catch { return 'frame'; } if (!d) return 'frame'; }
        if (!a || a === d.body) return 'none'; if (a.type === 'password') return 'password';
        return a.isContentEditable || a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && ['text', 'search', 'url', 'tel', 'email', 'number', ''].includes(a.type)) ? 'ok' : 'none'; })()`;
      let focus = await c.evaluate(probe);
      if (focus === 'frame') {
        focus = 'none';
        for (const f of await framesOf().catch(() => [] as Frame[])) {
          const r = await evalIn(f, `document.hasFocus() ? ${probe} : ''`).catch(() => '');
          if (r && r !== 'frame') { focus = r; break; }
        }
      }
      if (focus === 'password') throw new Error('That’s a password field: never type a password. Leave sign-in to the owner.');
      if (focus !== 'ok') throw new Error('No text field has the focus: click_at the field first (or use type_text with its element).');
      if (args.append !== true) {
        const mod = process.platform === 'darwin' ? 4 : 2; // Meta on a Mac, Control elsewhere: select what's there
        await c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, modifiers: mod });
        await c.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, modifiers: mod });
      }
      await c.send('Input.insertText', { text });
    } else throw new Error('This browser action is unavailable for the task.');
    return snapshot(450);
  }

  /** Errors that say what to do next, and a nudge when the same thing fails again (agents tend to repeat it). */
  async function guarded(name: string, args: Record<string, unknown>) {
    try {
      const out = await call(name, args);
      lastFail = ''; fails = 0;
      return out;
    } catch (e: any) {
      let msg = String(e?.message ?? e);
      if (/^Use an element ID from the latest snapshot/.test(msg)) msg = `${String(args.element ?? '')} isn’t in the latest snapshot: element IDs change after every action. Use one from your last result.`;
      if (/Choose an editable text field/.test(msg)) {
        const fields = listed.filter((x) => ['textbox', 'searchbox', 'combobox', 'spinbutton'].includes(x.role)).slice(0, 8).map((x) => `${x.element} "${x.label.slice(0, 40)}"`);
        msg = `That element isn’t a text field. ${fields.length ? `Text fields on the page: ${fields.join(', ')}.` : ''} If the field you see isn’t listed, take a screenshot, click_at it, then type_here.`;
      }
      const sig = `${name}:${msg.slice(0, 80)}`;
      fails = sig === lastFail ? fails + 1 : 1;
      lastFail = sig;
      if (fails >= 2) msg += ` This failed ${fails} times the same way: don’t repeat it. Take a screenshot to see the page, then try another way (click_at, click_text, another element, close what covers it).`;
      throw new Error(msg);
    }
  }

  return { call: guarded, close };
}
