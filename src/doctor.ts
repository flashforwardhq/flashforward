// The safety net (app 1.9.0, onboarding phase 2, owner's call 2026-12-10): when something goes wrong that nobody
// recognises, the owner is never stuck.
//   runDoctor()       every check of this Mac at once, plain code, free and instant: the Settings → Help card,
//                     `npm run ff -- doctor`, and what Flash reads when the owner asks it about an error
//   supportReport()   "Copy a report for support": versions, the checks, recent failures, recent errors and the
//                     server's last warnings, with keys, tokens, emails and the home folder removed; kept on this
//                     computer, sent by nobody but the owner
//   noteProblem()     an error the owner met that FlashForward couldn't explain, or asked Flash about: kept so the next
//                     release can explain it (the `problems` table)
// Mac only.
import { browserApp, chosenBrowser } from './browser-app.ts';
import { execFile } from 'node:child_process';
import { access, readdir } from 'node:fs/promises';
import { constants } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { q } from './db.ts';
import { config } from './config.ts';
import { APP_VERSION, MODULES } from './version.ts';
import { AGENTS, savedAgent, versionOf, defaultAgent } from './agents.ts';
import { chromePath, agentChrome, chromeProfile } from './chrome.ts';
import { chromeRunning, claudeExtension, claudeExtensionOff, claudeLinked, claudeProfiles, downloadPrefs, openProfiles, profileNames, saveAsMessage } from './chrome-doctor.ts';

// ---------------------------------------------------------------- the server's last warnings
const TAIL: string[] = [];
let capturing = false;
/** Keep the server's last 80 warnings and errors in memory, for the support report (src/server.ts calls this). */
export function captureLog() {
  if (capturing) return;
  capturing = true;
  for (const level of ['warn', 'error'] as const) {
    const real = console[level].bind(console);
    console[level] = (...args: unknown[]) => {
      try { TAIL.push(`${new Date().toISOString().slice(11, 19)} ${level} ${args.map((a) => a instanceof Error ? a.message : typeof a === 'string' ? a : JSON.stringify(a)).join(' ')}`.slice(0, 400)); if (TAIL.length > 80) TAIL.shift(); } catch { /* never break logging */ }
      real(...args);
    };
  }
}
export const logTail = () => [...TAIL];

// ---------------------------------------------------------------- keeping secrets out
/** Remove what must never leave this computer: keys, tokens, passwords in URLs, emails, the home folder's path. */
export function redact(text: string) {
  return String(text ?? '')
    .replaceAll(homedir(), '~')
    .replace(/\b(sk-(?:ant-|or-|proj-)?[\w-]{12,}|AIza[\w-]{20,}|gh[pousr]_[\w]{20,}|github_pat_[\w]{20,}|xox[abpr]-[\w-]{10,}|ya29\.[\w.-]{20,}|EAA[\w]{20,}|IGQ[\w-]{20,})/g, '[key removed]')
    .replace(/\b(Bearer)\s+[^\s"',;]{8,}/g, '$1 [removed]')
    .replace(/\b(token|api[_-]?key|key|secret|password|passwd|pwd)(\s*[:=]\s*)["']?[^\s"',;]{6,}/gi, '$1$2[removed]')
    .replace(/(\/\/[^/\s:@]+:)[^@\s/]+@/g, '$1[removed]@')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email removed]')
    .replace(/\b[A-Za-z0-9+/_-]{40,}={0,2}/g, '[long value removed]');
}

// ---------------------------------------------------------------- errors nobody recognised
/** Keep an error the owner met: once per message (the same one again counts up). Returns its id. */
export async function noteProblem(p: { bid?: number | null; place: string; message: string; code?: string; asked?: boolean }) {
  const message = redact(p.message).slice(0, 1200);
  if (!message.trim()) return 0;
  const [have] = await q(`SELECT id FROM problems WHERE business_id IS NOT DISTINCT FROM $1 AND place = $2 AND message = $3 AND last_at > now() - interval '7 days' ORDER BY id DESC LIMIT 1`,
    [p.bid ?? null, p.place.slice(0, 120), message]);
  if (have) {
    await q(`UPDATE problems SET times = times + 1, last_at = now(), asked = asked OR $2, code = CASE WHEN $3 <> '' THEN $3 ELSE code END WHERE id = $1`, [have.id, !!p.asked, p.code ?? '']);
    return Number(have.id);
  }
  const [r] = await q(`INSERT INTO problems (business_id, place, code, message, asked) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [p.bid ?? null, p.place.slice(0, 120), p.code ?? '', message, !!p.asked]);
  // Where it went wrong and its code, once a week per message; never the message (it can hold paths and names).
  void import('./telemetry.ts').then((t) => t.capture('problem', { place: p.place.slice(0, 120), code: p.code ?? '', asked: !!p.asked }, p.bid));
  return Number(r.id);
}
export async function getProblem(id: number) {
  const [r] = await q(`SELECT id, business_id, place, code, message FROM problems WHERE id = $1`, [id]);
  return r ?? null;
}
const recentProblems = (bid?: number | null) =>
  q(`SELECT place, code, message, times, asked, last_at FROM problems WHERE ($1::bigint IS NULL OR business_id = $1 OR business_id IS NULL) AND last_at > now() - interval '14 days' ORDER BY last_at DESC LIMIT 15`, [bid ?? null]);
const recentFailures = (bid?: number | null) =>
  q(`SELECT tool, step, left(error, 300) AS error, ended_at FROM runs WHERE status = 'failed' AND ($1::bigint IS NULL OR business_id = $1) AND created_at > now() - interval '2 days' ORDER BY id DESC LIMIT 8`, [bid ?? null]);

/** The same failure again is one line with a count ("×3"), newest first. */
function grouped(fails: any[]) {
  const seen = new Map<string, number>();
  for (const f of fails) { const k = `${f.tool}.${f.step}: ${redact(String(f.error ?? '')).slice(0, 140)}`; seen.set(k, (seen.get(k) ?? 0) + 1); }
  return [...seen].map(([k, n]) => n > 1 ? `${k} (×${n})` : k);
}

// ---------------------------------------------------------------- every check at once
export type Check = { id: string; label: string; status: 'ok' | 'warn' | 'fail' | 'info'; note: string; fix?: string };

const sh = (cmd: string, args: string[]) => promisify(execFile)(cmd, args, { timeout: 5000 }).then((r) => String(r.stdout).trim()).catch(() => '');
const nodeOk = (v: string) => { const [a, b] = v.replace(/^v/, '').split('.').map(Number); return a > 22 || (a === 22 && b >= 18); };

/** Every check of this Mac and FlashForward, plain code (no agent run): what works, what doesn't, and what to do. */
export async function runDoctor(bid?: number | null): Promise<Check[]> {
  const checks: Check[] = [];
  const add = (c: Check) => checks.push(c);
  const mac = await sh('sw_vers', ['-productVersion']);
  add({ id: 'app', label: 'FlashForward', status: 'info', note: `${APP_VERSION} · ${MODULES.map((m) => `${m.name} ${m.version}${m.loaded ? '' : ' (not loaded)'}`).join(', ')}${mac ? ` · macOS ${mac}` : ''}` });
  add(nodeOk(process.version)
    ? { id: 'node', label: 'Node.js', status: 'ok', note: process.version }
    : { id: 'node', label: 'Node.js', status: 'fail', note: `${process.version} is too old`, fix: 'Install the current Node.js LTS from nodejs.org (22.18 or newer), then start FlashForward again.' });
  try { await q('SELECT 1'); add({ id: 'db', label: 'Database', status: 'ok', note: config.databaseUrl ? 'your own Postgres' : 'FlashForward’s own (data/postgres)' }); }
  catch (e: any) { add({ id: 'db', label: 'Database', status: 'fail', note: redact(e.message).slice(0, 200), fix: 'Stop FlashForward and start it again with npm start. If it keeps failing, copy a report for support.' }); }

  const agent = await savedAgent();
  const id = agent?.id ?? defaultAgent();
  const name = AGENTS[id].name;
  const version = await versionOf(id);
  add(!agent ? { id: 'agent', label: 'Agent CLI', status: 'warn', note: 'not chosen yet', fix: 'Choose it on the first screen, or in Settings → Agent and Chrome.' }
    : version ? { id: 'agent', label: 'Agent CLI', status: 'ok', note: `${name} ${version.replace(/\s*\(.*\)$/, '')}` }
    : { id: 'agent', label: 'Agent CLI', status: 'fail', note: `${name} didn’t start from FlashForward`, fix: `Check it runs in Terminal (${id} --version). If it does, start FlashForward from that same Terminal, so it finds ${id} on the same PATH.` });

  const chrome = !!chromePath();
  // The owner's browser, Chrome or Edge (app 1.16.0).
  const ba = browserApp();
  add(chrome ? { id: 'chrome', label: ba.name, status: 'ok', note: `installed${chosenBrowser() ? '' : ' (not chosen yet: Settings → Agent and Chrome)'}` }
    : { id: 'chrome', label: ba.name, status: 'fail', note: 'not on this Mac.', fix: `Download it from ${ba.download} and open it once, or choose the other browser in Settings → Agent and Chrome.` });
  if (id === 'claude') {
    // By the names the owner gave the profiles; switched off, or Chrome open in another profile (1.14.0).
    const names = profileNames(), named = (ds: string[]) => ds.map((d) => `“${names[d] ?? d}”`).join(', ');
    const profiles = claudeExtension(), off = claudeExtensionOff(), open = openProfiles();
    const elsewhere = profiles.length && open.length && !profiles.some((d) => open.includes(d)) && (await chromeRunning());
    add(profiles.length && !elsewhere ? { id: 'extension', label: 'Claude in Chrome', status: 'ok', note: `installed in ${named(profiles)}` }
      : profiles.length ? { id: 'extension', label: 'Claude in Chrome', status: 'warn', note: `installed in ${named(profiles)}, but Chrome is open in ${named(open)}`, fix: `Open Chrome in ${named(profiles)} (Chrome’s profile menu at the top right): Claude in Chrome only answers from there.` }
      : off.length ? { id: 'extension', label: 'Claude in Chrome', status: 'fail', note: `switched off in ${named(off)}`, fix: 'In that Chrome profile, open Manage extensions (the puzzle-piece icon) and switch Claude on.' }
      : { id: 'extension', label: 'Claude in Chrome', status: chrome ? 'fail' : 'info', note: 'not installed in Chrome', fix: 'Install it from claude.com/chrome and sign in with the same Claude account as Claude Code.' });
    add(claudeLinked() ? { id: 'linked', label: 'Claude Code linked to Chrome', status: 'ok', note: 'yes' }
      : { id: 'linked', label: 'Claude Code linked to Chrome', status: chrome ? 'fail' : 'info', note: 'not yet', fix: 'Open Terminal, run claude --chrome once and follow what it asks.' });
  } else {
    const up = await agentChrome.alive();
    add({ id: 'agent_chrome', label: 'FlashForward’s Chrome window', status: up ? 'ok' : 'info', note: up ? 'open' : 'closed (it opens when Flash needs it)' });
  }
  // FlashForward's Chrome ports (app 1.10.0): a Chrome there that isn't FlashForward's (a hidden one a script left, another
  // FlashForward copy's) means pages open where nobody sees them. The agent's Chrome, and SEO & AEO's debug Chrome.
  const ports: [string, ReturnType<typeof chromeProfile>][] = [['FlashForward’s Chrome port', agentChrome],
    ['Debug Chrome port', chromeProfile(Number(process.env.FF_DEBUG_CHROME_PORT || 9333), 'debug-chrome')]];
  for (const [label, p] of ports) {
    const why = await p.stranger();
    add(why ? { id: `port_${new URL(p.base).port}`, label, status: 'fail', note: 'used by a Chrome that isn’t FlashForward’s', fix: why }
      : { id: `port_${new URL(p.base).port}`, label, status: 'ok', note: `${new URL(p.base).port}, free or FlashForward’s` });
  }
  if (agent) add(agent.browser === 'connected' ? { id: 'browser', label: 'Chrome check', status: 'ok', note: 'passed' }
    : { id: 'browser', label: 'Chrome check', status: 'warn', note: agent.browser === 'skipped' ? 'put off (Set up later)' : 'not done yet', fix: 'Press Check Chrome in Settings → Agent and Chrome.' });

  // Search Console and Keyword Planner exports land in Downloads; macOS can refuse FlashForward access to it.
  // The owner's own Chrome (Claude in Chrome): the folder it saves to, and whether it asks where to save (1.14.0).
  const mine = id === 'claude' ? claudeProfiles() : [];
  const asking = mine.filter((d) => downloadPrefs(d).ask);
  if (asking.length) add({ id: 'save_as', label: 'Chrome downloads', status: 'fail', note: 'Chrome asks where to save each file', fix: saveAsMessage(asking) });
  const downloads = mine.map((d) => downloadPrefs(d).folder).find(Boolean) || join(homedir(), 'Downloads');
  try { await access(downloads, constants.R_OK); await readdir(downloads); add({ id: 'downloads', label: 'Downloads folder', status: 'ok', note: `FlashForward can read it (${downloads.replace(homedir(), '~')})` }); }
  catch (e: any) {
    add({ id: 'downloads', label: 'Downloads folder', status: 'warn', note: e?.code === 'EPERM' || e?.code === 'EACCES' ? 'macOS doesn’t let FlashForward read it' : 'not found',
      fix: 'Open System Settings → Privacy & Security → Files and Folders, and allow Terminal (or the app you start FlashForward from) to use Downloads.' });
  }

  const fails = await recentFailures(bid);
  add({ id: 'failures', label: 'Failed jobs (last 2 days)', status: fails.length ? 'warn' : 'ok',
    note: fails.length ? grouped(fails).slice(0, 4).join(' · ') : 'none',
    ...(fails.length ? { fix: 'A job that fails is tried again once by itself. If it keeps failing, the fixes above are the first thing to try; then ask Flash about the error, or copy a report for support.' } : {}) });
  const probs = await recentProblems(bid);
  if (probs.length) add({ id: 'problems', label: 'Errors kept for support', status: 'info', note: `${probs.length} in the last 2 weeks${probs.some((p: any) => p.code === 'unknown') ? `, ${probs.filter((p: any) => p.code === 'unknown').length} FlashForward didn’t recognise` : ''} (in the support report)` });
  return checks;
}

/** "Copy a report for support": plain text, secrets removed, for the owner to send if they choose. */
export async function supportReport(bid?: number | null) {
  const [checks, fails, probs] = await Promise.all([runDoctor(bid), recentFailures(bid), recentProblems(bid)]);
  const mark = { ok: '✓', warn: '!', fail: '✗', info: '·' } as const;
  const lines = [
    `FlashForward support report · ${new Date().toISOString()}`,
    'Keys, tokens, passwords, emails and your home folder’s path are removed. Nothing was sent: you choose whether to share this.',
    '',
    '## Checks',
    ...checks.map((c) => `${mark[c.status]} ${c.label}: ${c.note}${c.fix && c.status !== 'ok' ? ` → ${c.fix}` : ''}`),
    '',
    '## Failed jobs (last 2 days)',
    ...(fails.length ? fails.map((f: any) => `- ${f.ended_at ? new Date(f.ended_at).toISOString().slice(0, 16) : ''} ${f.tool}.${f.step}: ${f.error ?? ''}`) : ['none']),
    '',
    '## Errors (last 2 weeks)',
    ...(probs.length ? probs.map((p: any) => `- ${new Date(p.last_at).toISOString().slice(0, 16)} ${p.place}${p.code ? ` [${p.code}]` : ''}${p.times > 1 ? ` ×${p.times}` : ''}${p.asked ? ' (asked Flash)' : ''}: ${p.message}`) : ['none']),
    '',
    '## The server’s last warnings',
    ...(TAIL.length ? TAIL.slice(-40) : ['none']),
  ];
  return redact(lines.join('\n'));
}
