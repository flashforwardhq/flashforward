// Seeing a website change before approving it (1.24.0), part 1: a private copy of the site on this computer, built with
// the draft in it, and the local address that serves it. Plain code, no model. Nothing is pushed and the owner's own
// folder is only read (git archive of the version that is live, or about to be).
//
// A draft is code the owner hasn't approved yet, so the copy is built locked down by macOS (sandbox-exec): it can't read
// the home folder, write outside the copy, reach anything on this computer (FlashForward's own API, its database), or
// start other programs. It gets none of FlashForward's settings or keys, and no .env file (those aren't in git). Without
// the lock nothing is built, and the pictures come from the live page instead (preview.ts).
//
//   <tmp>/flashforward-preview-…/<business>/base/      the site as it is now, built once per version
//                                           /out/<draft>/   the site with one draft, built (or a Next app to start)
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir, userInfo } from 'node:os';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import { config, ROOT } from '../../../src/config.ts';

const run = promisify(execFile);
const git = async (cwd: string, ...args: string[]) => (await run('git', ['-C', cwd, ...args], { timeout: 120_000, maxBuffer: 16 << 20 })).stdout.trim();
const SANDBOX = '/usr/bin/sandbox-exec';
/** Can this computer build a copy safely? (Only macOS has the lock.) */
export const canBuild = () => process.platform === 'darwin' && existsSync(SANDBOX);

/** Can't make a copy of this site here: the pictures come from the live page instead. */
export class CantBuild extends Error {}
/** The site builds as it is, and doesn't with this draft. */
export class Broken extends Error {}

const DAY = 864e5;
/** Outside the home folder and outside FlashForward, so a build never picks up another project's packages or settings. */
export function workRoot(bid: number, make = true): string {
  const d = join(realpathSync(tmpdir()), `flashforward-preview-${createHash('sha1').update(`${ROOT}:${userInfo().uid}:${config.databaseUrl}`).digest('hex').slice(0, 10)}`, String(bid));
  if (make) mkdirSync(d, { recursive: true, mode: 0o700 });
  return d;
}

// ---------------------------------------------------------------- the lock
const nodeHome = () => dirname(dirname(realpathSync(process.execPath)));
const quote = (p: string) => `"${p.replace(/(["\\])/g, '\\$1')}"`;
/** What a build may do: write in its own folder, read itself and Node, use the internet (packages, fonts). */
export function lockRules(work: string): string {
  const home = realpathSync(userInfo().homedir);
  return `(version 1)
(allow default)
(deny file-write*)
(allow file-write* (subpath ${quote(work)}) (literal "/dev/null") (literal "/dev/tty") (subpath "/dev/fd"))
(deny file-read-data (subpath ${quote(home)}) (subpath "/Volumes") (subpath ${quote(realpathSync(ROOT))}))
(allow file-read-data (subpath ${quote(nodeHome())}) (subpath ${quote(work)}))
(deny network-outbound (remote ip "localhost:*"))
(deny network-outbound (remote unix-socket))
(allow network-outbound (literal "/private/var/run/mDNSResponder"))
(deny appleevent-send)
(deny process-exec*)
(allow process-exec* (subpath ${quote(nodeHome())}) (subpath ${quote(work)}) (literal "/bin/sh") (literal "/bin/bash") (literal "/usr/bin/env") (literal "/usr/bin/uname"))
`;
}
function locked(work: string, cwd: string, cmd: string[], extra: Record<string, string> = {}): ChildProcess {
  if (!canBuild()) throw new CantBuild('This computer can’t build a private copy safely.');
  const rules = join(work, 'lock.sb'), home = join(work, 'home');
  mkdirSync(home, { recursive: true });
  writeFileSync(rules, lockRules(work));
  return spawn(SANDBOX, ['-f', rules, ...cmd], { cwd, detached: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: { PATH: `${join(nodeHome(), 'bin')}:/usr/bin:/bin`, HOME: home, TMPDIR: home, CI: '1', NO_COLOR: '1', npm_config_cache: join(work, 'npm'), COREPACK_HOME: join(work, 'corepack'), COREPACK_ENABLE_DOWNLOAD_PROMPT: '0',
      ASTRO_TELEMETRY_DISABLED: '1', NEXT_TELEMETRY_DISABLED: '1', ...extra } });
}
const stopTree = (p: ChildProcess) => { try { if (p.pid) process.kill(-p.pid, 'SIGKILL'); } catch { /* already gone */ } };
const plain = (s: string) => s.replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '');
/** The lines of a failed build that say what's wrong, without this computer's folders in them. */
export function buildError(log: string, work = ''): string {
  const lines = plain(log).replaceAll(work || '\0', '').replace(/\/(out\/[\w-]+|base)\/site\//g, '').split('\n').map((l) => l.trim().replace(/^\d\d:\d\d:\d\d\s+/, '')).filter((l) => l && !/^(npm (err|error|warn|notice)|at |> |node:internal|Node\.js v|stack trace:|location:)/i.test(l));
  const i = lines.findIndex((l) => /error|failed|unexpected|cannot|can't|not found|invalid/i.test(l));
  return (i < 0 ? lines.slice(-4) : lines.slice(i, i + 5)).join('\n').slice(0, 600);
}
async function runLocked(work: string, cwd: string, cmd: string[], ms: number, signal?: AbortSignal): Promise<{ ok: boolean; log: string; timedOut: boolean }> {
  signal?.throwIfAborted();
  const p = locked(work, cwd, cmd);
  let log = '', timedOut = false;
  const add = (b: Buffer) => { log = (log + b.toString()).slice(-60_000); };
  p.stdout!.on('data', add); p.stderr!.on('data', add);
  const stop = () => stopTree(p);
  signal?.addEventListener('abort', stop, { once: true });
  const timer = setTimeout(() => { timedOut = true; stop(); }, ms);
  try {
    const code = await new Promise<number | null>((ok, bad) => { p.on('error', bad); p.on('close', ok); });
    signal?.throwIfAborted();
    return { ok: code === 0, log, timedOut };
  } finally { clearTimeout(timer); signal?.removeEventListener('abort', stop); stopTree(p); }
}

// ---------------------------------------------------------------- the copy
export type Built = { kind: 'static' | 'next'; /** Static: the folder to serve. Next: the app to start. */ dir: string };
type Base = { sha: string; at: number; ok: boolean; why?: string; src: string; app: string; script: boolean; deps: string; built?: Built };

/** The version of the site a draft lands on: what GitHub has when this copy is only behind it, else what's checked out. */
async function liveVersion(folder: string): Promise<{ top: string; sub: string; sha: string }> {
  let top = '';
  try { top = await git(folder, 'rev-parse', '--show-toplevel'); } catch { throw new CantBuild('The website’s folder isn’t a git repository.'); }
  const sub = (await git(folder, 'rev-parse', '--show-prefix')).replace(/\/$/, '');
  const ahead = await git(top, 'rev-list', '--count', '@{u}..HEAD').catch(() => '1');
  return { top, sub, sha: await git(top, 'rev-parse', ahead === '0' ? '@{u}' : 'HEAD') };
}
const json = (p: string) => { try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return null; } };
const LOCKS = ['package-lock.json', 'npm-shrinkwrap.json', 'pnpm-lock.yaml', 'yarn.lock'];

/** Where the packages go (the site's folder, or the top of a bigger repo it's part of) and how to get them. */
function packages(src: string, app: string): { dir: string; cmd: string[]; key: string } {
  let dir = app;
  for (let d = app; d.startsWith(src); d = dirname(d)) if (LOCKS.some((l) => existsSync(join(d, l)))) { dir = d; break; }
  const has = (l: string) => existsSync(join(dir, l));
  const cmd = has('pnpm-lock.yaml') ? ['corepack', 'pnpm', 'install', '--frozen-lockfile', '--ignore-scripts']
    : has('yarn.lock') ? ['corepack', 'yarn', 'install', '--ignore-scripts']
    : [...(has('package-lock.json') || has('npm-shrinkwrap.json') ? ['npm', 'ci'] : ['npm', 'install']), '--ignore-scripts', '--no-audit', '--no-fund'];
  const h = createHash('sha1').update(process.version);
  for (const l of [...LOCKS, 'package.json']) if (has(l)) h.update(readFileSync(join(dir, l)));
  return { dir, cmd, key: h.digest('hex') };
}
const OUTS = ['dist/client', 'dist', 'out', 'build/client', 'build', '_site', '.output/public', '.vercel/output/static', 'public'];
const CLEAN = ['dist', 'out', '_site', '.output', '.next', '.vercel/output'];
/** Build the copy at `app`. Returns what to serve. */
async function build(work: string, app: string, script: boolean, signal?: AbortSignal): Promise<Built> {
  if (!script) {
    if (existsSync(join(app, 'index.html'))) return { kind: 'static', dir: app };
    throw new CantBuild('The site isn’t built in a way Flash can run on this computer.');
  }
  for (const d of CLEAN) rmSync(join(app, d), { recursive: true, force: true });
  const r = await runLocked(work, app, ['npm', 'run', 'build'], 5 * 60_000, signal);
  if (!r.ok) throw Object.assign(new Error(r.timedOut ? 'Building the site took over 5 minutes.' : buildError(r.log, work) || 'The site’s build stopped without saying why.'), { timedOut: r.timedOut });
  const out = OUTS.map((o) => join(app, o)).find((d) => existsSync(join(d, 'index.html')));
  if (out) return { kind: 'static', dir: out };
  if (existsSync(join(app, '.next', 'BUILD_ID'))) return { kind: 'next', dir: app };
  throw new CantBuild('The site’s pages are made by its host, so Flash can’t run it on this computer.');
}

/** The site as it is now, built (once per version). A site that can't be built is tried again a day later, or on request. */
export async function baseCopy(bid: number, folder: string, o: { signal?: AbortSignal; again?: boolean; note?: (t: string) => void } = {}): Promise<Base & { built: Built }> {
  const root = workRoot(bid), marker = join(root, 'base.json'), dir = join(root, 'base');
  if (!canBuild()) throw new CantBuild('This computer can’t build a private copy safely.');
  const { top, sub, sha } = await liveVersion(folder);
  const was: Base | null = json(marker);
  if (was?.sha === sha && Date.now() - was.at < DAY) {
    if (was.ok && was.built && existsSync(was.built.dir) && existsSync(was.app)) return was as Base & { built: Built };
    if (!was.ok && !o.again) throw new CantBuild(was.why);
  }
  o.note?.('Making a private copy of your site');
  // The packages are kept when the site still asks for the same ones.
  const kept = join(root, 'packages');
  rmSync(kept, { recursive: true, force: true });
  if (was?.ok && was.deps && existsSync(was.src)) { const d = packages(was.src, was.app).dir; if (existsSync(join(d, 'node_modules'))) renameSync(join(d, 'node_modules'), kept); }
  closeSite(dir);
  rmSync(dir, { recursive: true, force: true });
  rmSync(marker, { force: true });
  const src = join(dir, 'site'), app = sub ? join(src, sub) : src, tar = join(dir, 'site.tar');
  mkdirSync(src, { recursive: true });
  const base: Base = { sha, at: Date.now(), ok: false, src, app, script: false, deps: '' };
  try {
    await git(top, 'archive', '--format=tar', '-o', tar, sha);
    await run('tar', ['-xf', tar, '-C', src], { timeout: 120_000 });
    rmSync(tar, { force: true });
    base.script = !!json(join(app, 'package.json'))?.scripts?.build;
    if (base.script) {
      const p = packages(src, app);
      base.deps = p.key;
      if (was?.deps === p.key && existsSync(kept)) renameSync(kept, join(p.dir, 'node_modules'));
      else {
        o.note?.('Installing what your site is built with, in the private copy');
        const r = await runLocked(root, p.dir, p.cmd, 5 * 60_000, o.signal);
        if (!r.ok) throw new Error(`Its packages couldn’t be installed: ${r.timedOut ? 'it took over 5 minutes' : buildError(r.log, root)}`);
      }
      o.note?.('Building your site as it is now');
    }
    base.built = await build(root, app, base.script, o.signal);
    base.ok = true;
  } catch (e: any) {
    if (o.signal?.aborted) throw e;
    base.why = String(e?.message ?? e).slice(0, 600);
    writeFileSync(marker, JSON.stringify(base));
    throw new CantBuild(base.why);
  } finally { rmSync(kept, { recursive: true, force: true }); rmSync(tar, { force: true }); }
  writeFileSync(marker, JSON.stringify(base));
  return base as Base & { built: Built };
}

/** The last copy of the site as it was, without making a new one. */
export function baseNow(bid: number): (Base & { built: Built }) | null {
  const b: Base | null = json(join(workRoot(bid), 'base.json'));
  return b?.ok && b.built && existsSync(b.built.dir) ? b as Base & { built: Built } : null;
}

/** Put a draft's exact changes into a copy. Throws why they don't fit, like publishing does. */
export function applyDraft(app: string, changes: any[]) {
  const root = realpathSync(app), count = (h: string, n: string) => (n ? h.split(n).length - 1 : 0);
  const edits = new Map<string, string>();
  for (const c of changes) {
    const p = resolve(root, String(c.file ?? '').replace(/^\/+/, ''));
    if (!p.startsWith(root + sep) || /[\\/]node_modules[\\/]/.test(p)) throw new Error(`${c.file} isn’t a file in the site`);
    if (c.create) { if (!realpathSync(dirname(p)).startsWith(root)) throw new Error(`${c.file} isn’t a place in the site folder`); edits.set(p, String(c.after)); continue; }
    if (!existsSync(p) || !realpathSync(p).startsWith(root + sep)) throw new Error(`${c.file} isn’t in the site any more`);
    const text = edits.get(p) ?? readFileSync(p, 'utf8'), n = count(text, String(c.before));
    if (n === 1) edits.set(p, text.replace(String(c.before), () => String(c.after)));
    else if (n > 1 || count(text, String(c.after)) < 1) throw new Error(n ? `the text to change appears ${n} times in ${c.file}` : `the text to change isn’t in ${c.file} any more (the file changed since Flash drafted this)`);
  }
  for (const [p, text] of edits) writeFileSync(p, text);
}

const outDir = (bid: number, name: string) => join(workRoot(bid), 'out', name.replace(/[^\w-]+/g, '_'));
/** The site with a draft in it, if it's still on this computer. */
export function draftCopy(bid: number, name: string): Built | null {
  const m = json(join(outDir(bid, name), 'built.json'));
  return m && existsSync(m.dir) ? m : null;
}
/** Build the site with a draft in it. */
export async function buildDraft(bid: number, base: Base & { built: Built }, name: string, changes: any[], signal?: AbortSignal): Promise<Built> {
  const root = workRoot(bid), out = outDir(bid, name), src = join(out, 'site');
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  try {
    await run('cp', ['-Rc', base.src, src], { timeout: 300_000 }).catch(() => run('cp', ['-R', base.src, src], { timeout: 300_000 })); // -c: shares the disk space until something changes
    const app = join(src, base.app.slice(base.src.length));
    applyDraft(app, changes);
    let built: Built;
    try { built = await build(root, app, base.script, signal); } catch (e: any) {
      if (signal?.aborted || e?.timedOut) throw e;
      // Once more before saying the draft breaks the site: a build that uses the internet can fail by itself.
      try { built = await build(root, app, base.script, signal); } catch (e2: any) { if (signal?.aborted || e2?.timedOut) throw e2; throw new Broken(String(e2?.message ?? e2)); }
    }
    if (built.kind === 'static' && base.script) { // keep only the finished pages
      renameSync(built.dir, join(out, 'pages'));
      rmSync(src, { recursive: true, force: true });
      built = { kind: 'static', dir: join(out, 'pages') };
    }
    writeFileSync(join(out, 'built.json'), JSON.stringify(built));
    return built;
  } catch (e) { rmSync(out, { recursive: true, force: true }); throw e; }
}
/** Keep only these drafts' copies (the newest few); the rest are closed and deleted. */
export function keepCopies(bid: number, names: string[], max = 8) {
  const dir = join(workRoot(bid, false), 'out'), keep = new Set(names.map((n) => n.replace(/[^\w-]+/g, '_')));
  if (!existsSync(dir)) return;
  const all = readdirSync(dir).map((n) => ({ n, at: statSync(join(dir, n)).mtimeMs })).sort((a, b) => b.at - a.at);
  let left = max;
  for (const { n } of all) if (!keep.has(n) || left-- <= 0) { closeSite(join(dir, n)); rmSync(join(dir, n), { recursive: true, force: true }); }
}

// ---------------------------------------------------------------- the local address
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.gif': 'image/gif', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.wasm': 'application/wasm', '.pdf': 'application/pdf' };
/** The file behind an address in a built site: /social → social, social.html or social/index.html. Null: no such page. */
export function fileAt(dir: string, path: string): string | null {
  const root = realpathSync(dir);
  let p = '';
  try { p = decodeURIComponent(path.split(/[?#]/)[0]).replace(/^\/+|\/+$/g, ''); } catch { return null; }
  if (p.split('/').some((x) => x.startsWith('.') && x !== '.well-known')) return null;
  for (const c of p ? [p, `${p}.html`, `${p}/index.html`] : ['index.html']) {
    const f = resolve(root, c);
    if (f.startsWith(root + sep) && existsSync(f) && statSync(f).isFile() && realpathSync(f).startsWith(root + sep)) return f;
  }
  return null;
}
const LOCAL = /^(localhost|127\.0\.0\.1)(:\d+)?$/;
function serveStatic(dir: string, touch: () => void): Server {
  return createServer((req, res) => {
    touch();
    if (!LOCAL.test(req.headers.host ?? '') || !['GET', 'HEAD'].includes(req.method ?? '')) { res.writeHead(403).end(); return; }
    const hit = fileAt(dir, req.url ?? '/'), f = hit ?? fileAt(dir, '/404.html');
    if (!f) { res.writeHead(404, { 'Content-Type': 'text/plain' }).end('There’s no page here in this copy of the site.'); return; }
    const size = statSync(f).size, m = hit ? /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? '')) : null;
    const start = m ? (m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]))) : 0, end = m && m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    const head = { 'Content-Type': TYPES[extname(f).toLowerCase()] ?? 'application/octet-stream', 'Cache-Control': 'no-store', 'Accept-Ranges': 'bytes' };
    if (m && (start >= size || start > end)) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end(); return; }
    res.writeHead(hit ? (m ? 206 : 200) : 404, { ...head, 'Content-Length': Math.max(0, end - start + 1), ...(m && { 'Content-Range': `bytes ${start}-${end}/${size}` }) });
    if (req.method === 'HEAD' || !size) { res.end(); return; }
    const s = createReadStream(f, { start, end });
    s.on('error', () => res.destroy()); res.on('close', () => s.destroy());
    s.pipe(res);
  });
}
const listen = (s: Server, from: number, to: number) => new Promise<number>((ok, bad) => {
  let port = from;
  s.on('error', (e: any) => { if (e.code === 'EADDRINUSE' && port < to) s.listen(++port, '127.0.0.1'); else bad(e); });
  s.listen(port, '127.0.0.1', () => ok((s.address() as any).port));
});

type Open = { port: number; used: number; stop: () => void };
const open = new Map<string, Open>();
const IDLE = 30 * 60_000;
/** Nothing asked for a page in 30 minutes: the copy stops running. */
const sweep = setInterval(() => { for (const [k, o] of open) if (Date.now() - o.used > IDLE) closeSite(k); }, 60_000);
sweep.unref();
process.on('exit', () => { for (const o of open.values()) o.stop(); });
export function closeSite(key: string) { for (const [k, o] of open) if (k === key || k.startsWith(key + sep)) { o.stop(); open.delete(k); } }
export const openCount = () => open.size;

/** Start serving a built copy on this computer only. Returns its port; started once, stops when nobody uses it. */
export async function serveSite(bid: number, built: Built): Promise<number> {
  const have = open.get(built.dir);
  if (have) { have.used = Date.now(); return have.port; }
  const o: Open = { port: 0, used: Date.now(), stop: () => {} };
  if (built.kind === 'static') {
    const s = serveStatic(built.dir, () => { o.used = Date.now(); });
    o.port = await listen(s, 0, 0);
    s.unref();
    o.stop = () => { s.close(); s.closeAllConnections(); };
  } else {
    const t = createServer(); o.port = await listen(t, 0, 0); await new Promise((ok) => t.close(ok));
    let bin = '';
    for (let d = built.dir; !bin && d.length > 1; d = dirname(d)) if (existsSync(join(d, 'node_modules/next/dist/bin/next'))) bin = join(d, 'node_modules/next/dist/bin/next');
    const p = locked(workRoot(bid), built.dir, ['node', bin, 'start', '-H', '127.0.0.1', '-p', String(o.port)], { NODE_ENV: 'production' });
    p.stdout!.on('data', () => { o.used = Date.now(); }); p.stderr!.resume(); p.on('error', () => {}); p.unref();
    o.stop = () => stopTree(p);
    const t0 = Date.now();
    while (!(await fetch(`http://127.0.0.1:${o.port}/`, { signal: AbortSignal.timeout(3000) }).then(() => true, () => false))) {
      if (Date.now() - t0 > 30_000 || p.exitCode !== null) { o.stop(); throw new CantBuild('The private copy of the site didn’t start.'); }
      await new Promise((r) => setTimeout(r, 300));
    }
  }
  open.set(built.dir, o);
  return o.port;
}

/** The page "Open the page" shows: the new version and the current one side by side, on a desktop or a phone. */
export function comparePage(path: string, before: number | null, after: number): string {
  const p = JSON.stringify(path).replace(/</g, '\\u003c');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Preview: not live yet</title><style>
*{box-sizing:border-box}body{margin:0;height:100vh;display:flex;flex-direction:column;background:#17181c;color:#eee;font:14px/1.4 -apple-system,system-ui,sans-serif}
header{display:flex;gap:10px;align-items:center;padding:10px 16px;flex-wrap:wrap}header b{font-weight:600}header span{color:#a8a9b0}.g{flex:1}
button,header a{font:inherit;color:#eee;background:#26272d;border:1px solid #3a3b43;border-radius:8px;padding:6px 12px;cursor:pointer;text-decoration:none}button[aria-pressed=true]{background:#f0f0ea;color:#17181c}
main{flex:1;min-height:0;display:flex;gap:12px;padding:0 12px 12px;justify-content:center}figure{margin:0;flex:1;min-width:0;display:flex;flex-direction:column;gap:6px}figcaption{color:#a8a9b0;font-size:13px}
iframe{flex:1;width:100%;border:0;border-radius:10px;background:#fff}.phone figure{flex:0 0 390px}.one .old{display:none}</style></head>
<body><header><b>Preview on your computer</b><span>Nothing here is live</span><span class="g"></span>
${before ? '<button id="both" aria-pressed="false">Side by side</button>' : ''}<button id="phone" aria-pressed="false">Phone size</button><a id="full" target="_blank">Open on its own</a></header>
<main class="one">${before ? '<figure class="old"><figcaption>Now</figcaption><iframe id="b" title="The page now"></iframe></figure>' : ''}<figure><figcaption>With the change</figcaption><iframe id="a" title="The page with the change"></iframe></figure></main>
<script>const p=${p},m=document.querySelector('main'),on=(id,f)=>{const e=document.getElementById(id);if(e)e.onclick=()=>e.setAttribute('aria-pressed',String(f()))};
const a='http://localhost:${after}'+p;document.getElementById('a').src=a;document.getElementById('full').href=a;${before ? `document.getElementById('b').src='http://localhost:${before}'+p;` : ''}
on('both',()=>!m.classList.toggle('one'));on('phone',()=>m.classList.toggle('phone'));</script></body></html>`;
}
/** Open the comparison at a local address like http://localhost:4600/social. */
export async function openCompare(key: string, before: number | null, after: number): Promise<number> {
  closeSite(key);
  const o: Open = { port: 0, used: Date.now(), stop: () => {} };
  const s = createServer((req, res) => {
    o.used = Date.now();
    if (!LOCAL.test(req.headers.host ?? '')) { res.writeHead(403).end(); return; }
    if (/^\/favicon/.test(req.url ?? '')) { res.writeHead(204).end(); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }).end(comparePage(req.url ?? '/', before, after));
  });
  o.port = await listen(s, 4600, 4699);
  s.unref();
  o.stop = () => { s.close(); s.closeAllConnections(); };
  open.set(key, o);
  return o.port;
}
