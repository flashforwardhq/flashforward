// Phase 6: putting approved page fixes live, checking them on the live site, and undoing one. Plain code and git, no
// Claude. Approving a fix is the owner's go-ahead: it starts publishing at once (or within 15 minutes, by the heartbeat),
// unless the owner paused publishing on the Game plan, or chose to send changes live together (1.23.0): then the first
// approval starts a 30-minute wait, and everything approved by its end is pushed at once, still one commit a page, so
// the host deploys once and each page can still be undone. Try again and Undo never wait. Everything is started from the dashboard; nothing from a terminal.
//
//   publishFixes   every approved fix not yet published: apply its exact edits to the site's files, one git commit per fix,
//                  then publish the way Setup says:
//                    live  push the branch the site deploys from (e.g. main; the host, Vercel here, rebuilds the site)
//                    pr    push a new branch flashforward/seo-… and open a pull request with the GitHub CLI if it's there
//                  A fix whose text changed in the file since Flash drafted it isn't forced: it fails with the reason and
//                  its Game plan task goes back to Flash to redraft that page.
//   verifyLive     a few minutes after a push, read each published page on the live site and look for the new words.
//                  Seen: the fix is "Live and checked", and a Game plan task with nothing else left closes. Not seen after
//                  3 tries (5, 15 and 45 minutes): the fix says so, for the owner to look.
//   undoFix        revert that fix's commit and publish again (live mode only).
//
// Safety: only files inside the site folder, never built output; only a git repo whose files Flash touches have no
// uncommitted changes; only a fast-forward pull (never a merge or a force push); the owner's own git identity.
import { execFile } from 'node:child_process';
import { recordChanges, markUndone } from './changes.ts';
import { promisify } from 'node:util';
import { readFileSync, writeFileSync, existsSync, realpathSync } from 'node:fs';
import { resolve, relative, sep, dirname } from 'node:path';
import * as store from '../../../src/store.ts';
import { q } from '../../../src/db.ts';
import * as S from './store.ts';
import { verdict, callHook, type Reason } from './deploy.ts';
import { enqueue } from '../../../src/heartbeat.ts';

const run = promisify(execFile);
const git = async (cwd: string, ...args: string[]) => (await run('git', args, { cwd, maxBuffer: 16 << 20 })).stdout.trim();
const count = (hay: string, needle: string) => { let n = 0, i = 0; while (needle && (i = hay.indexOf(needle, i)) !== -1) { n++; i += needle.length; } return n; };
const CHECK_AFTER_MIN = [5, 15, 45];

/** A path inside the site folder (no escaping it, no built output), or null. */
function inside(folder: string, file: string): string | null {
  const root = realpathSync(folder);
  const p = resolve(root, file.replace(/^\/+/, ''));
  if (!(p === root || p.startsWith(root + sep))) return null;
  if (/[\\/](node_modules|dist|build|\.next|\.git|\.vercel|\.astro)[\\/]/.test(p)) return null;
  return existsSync(p) ? p : null;
}

/** Publishing needs the owner (a push that failed, a live page that doesn't show the change): one Flash task per fix in
 *  Ready for you, with the reason and Try again. Closed by itself once that fix is published or live. */
async function askOwner(bid: number, it: any, title: string, why: string) {
  const id = `t-seo-pub-${bid}-${it.id}`;
  await store.putTask(bid, { id, kind: 'fix', title, flow: 'seo_publish', tool: 'seo', item: it.id, page: it.page, why, mins: 2, seoTask: it.seoTask });
  await store.setTask(bid, id, 'open');
}
async function ownerDone(bid: number, itemId: string, note: string) {
  await q(`UPDATE tasks SET status = 'done', note = $3, done_at = now() WHERE business_id = $1 AND id = $2 AND status <> 'done'`, [bid, `t-seo-pub-${bid}-${itemId}`, note]);
}

/** Publishing as a whole is blocked (uncommitted work in the site folder, a pull or push that failed): one Flash task in
 *  Ready for you, "Do with Flash". Its chat works in the site folder with the owner (Allow / Deny cards for anything that
 *  changes the repo, see module.ts workChats.seo_unblock). Closed by itself once a publish goes through. */
export const BLOCK_TASK = (bid: number) => `t-seo-pubblock-${bid}`;
export async function blocked(bid: number, why: string, waiting: number) {
  const id = BLOCK_TASK(bid);
  const [have] = await q(`SELECT status FROM tasks WHERE business_id = $1 AND id = $2`, [bid, id]);
  await store.putTask(bid, { id, kind: 'fix', title: `Publishing is blocked: ${waiting} approved change${waiting === 1 ? ' is' : 's are'} waiting`, flow: 'seo_unblock', tool: 'seo', why, mins: 5, waiting });
  if (!have || have.status === 'done') await store.setTask(bid, id, 'open');
}
export async function unblocked(bid: number) {
  await q(`UPDATE tasks SET status = 'done', note = 'Publishing works again', done_at = now() WHERE business_id = $1 AND id = $2 AND status <> 'done'`, [bid, BLOCK_TASK(bid)]);
}

/** The approved SEO fixes still to publish, oldest first: approved ones, and failed ones whose failure wasn't the text
 *  changing (a push that didn't go through, say). A fix whose text changed waits for Flash's redraft instead. */
export async function toPublish(bid: number) {
  const rows = await q(`SELECT id FROM items WHERE business_id = $1 AND tool = 'seo' AND kind = 'fix'
                        AND (status = 'approved' OR (status IN ('failed', 'scheduled') AND coalesce(payload->'publish'->>'status', '') IN ('', 'error', 'retry')))
                        ORDER BY decided_at NULLS LAST, created_at`, [bid]);
  return (await Promise.all(rows.map((r) => store.getItem(bid, r.id)))).filter(Boolean) as any[];
}

/** The wait a site gets when it sends changes live together. */
export const TOGETHER_MIN = 30;
/** When the approved changes go live together: the wait counts from the first one still approved, and never starts over.
 *  Null: nothing waits (right away is on, nothing is approved, or the time has come). */
export async function togetherAt(bid: number, site: Pick<S.Site, 'publish_every'>, now = new Date()): Promise<Date | null> {
  if (!site.publish_every) return null;
  const [r] = await q(`SELECT min(coalesce(decided_at, created_at)) AS first FROM items WHERE business_id = $1 AND tool = 'seo' AND kind = 'fix' AND status = 'approved'`, [bid]);
  const at = r?.first ? new Date(new Date(r.first).getTime() + site.publish_every * 60_000) : null;
  return at && at > now ? at : null;
}
/** Book the one publish for that time, or move or cancel it after a change (another approval, one taken back, a pause,
 *  the setting). Each waiting change says when it goes live. Returns the time. */
export async function bookTogether(bid: number): Promise<Date | null> {
  const site = await S.getSite(bid);
  const at = site.publish && !site.publish_paused ? await togetherAt(bid, site) : null;
  const booked = await q(`SELECT id, run_at FROM runs WHERE business_id = $1 AND tool = 'seo' AND step = 'publish' AND status = 'queued' AND run_at > now() AND input->>'together' = 'true' ORDER BY id`, [bid]);
  const keep = at ? booked.find((r) => +new Date(r.run_at) === +at) : null;
  for (const r of booked) if (r !== keep) await q(`DELETE FROM runs WHERE id = $1 AND status = 'queued'`, [r.id]); // never started: nothing to remember
  if (at && !keep) await enqueue('seo', { step: 'publish', why: 'Approved changes go live together', key: `seo.publish:${bid}:together:${at.toISOString()}`, input: { together: true }, runAt: at, business: bid, maxAttempts: 1 });
  const done = at ? `Goes live at ${at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` : null;
  await q(`UPDATE items SET payload = payload || jsonb_build_object('done', $2::text) WHERE business_id = $1 AND tool = 'seo' AND kind = 'fix' AND status = 'approved' AND payload->>'done' IS DISTINCT FROM $2::text`, [bid, done]);
  return at;
}
/** What may go out now: while approved changes wait to go together, only the ones being tried again. */
export async function publishNow(bid: number, site: S.Site) {
  const items = await toPublish(bid);
  return (await togetherAt(bid, site)) ? items.filter((i) => i.status !== 'approved') : items;
}

/** The site's git repo, checked: its root, the branch checked out, the branch it pushes to. Throws a plain reason. */
async function repoOf(folder: string) {
  if (!folder || !existsSync(folder)) throw new Error('The website’s folder isn’t connected (SEO & AEO → Setup).');
  let root = '';
  try { root = await git(folder, 'rev-parse', '--show-toplevel'); } catch { throw new Error('The website’s folder isn’t a git repository, so Flash can’t publish from it. Connect it through GitHub, or make it a git repo.'); }
  const branch = await git(root, 'rev-parse', '--abbrev-ref', 'HEAD');
  if (branch === 'HEAD') throw new Error('The site’s repo isn’t on a branch (detached HEAD). Check out the branch it deploys from.');
  let upstream = '';
  try { upstream = await git(root, 'rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}'); } catch { throw new Error(`The branch “${branch}” doesn’t track a remote branch, so there’s nowhere to publish to.`); }
  for (const f of ['rebase-merge', 'rebase-apply', 'MERGE_HEAD']) if (existsSync(resolve(root, '.git', f))) throw new Error('The site’s repo is in the middle of a merge or rebase. Finish it first.');
  return { root, branch, upstream, remote: upstream.split('/')[0] };
}

/** Bring the site's copy on this computer up to date with GitHub before Flash drafts an edit from it (fast-forward only,
 *  the same pull publishing does; never a merge, never touches uncommitted work). Returns '' when it's up to date, else
 *  why it couldn't: Flash then drafts from the copy as it is, and publishing checks the text again anyway. */
export async function freshenSite(folder: string): Promise<string> {
  try {
    const { root } = await repoOf(folder);
    await git(root, 'pull', '--ff-only', '--quiet');
    return '';
  } catch (e: any) { return String(e?.stderr || e?.message || e).split('\n')[0]; }
}

/** `all`: everything approved goes now ("Publish now"), without waiting for the others. */
export async function publishFixes(bid: number, note: (t: string) => void = () => {}, all = false) {
  const site = await S.getSite(bid);
  if (site.publish_paused) throw new Error('Publishing is paused: press Resume on the SEO & AEO Game plan.');
  if (!site.publish) throw new Error('Choose how changes go live in SEO & AEO → Setup.');
  const items = all ? await toPublish(bid) : await publishNow(bid, site);
  const later = !items.length && !all ? await bookTogether(bid) : null;
  if (later) return { published: 0, failed: 0, summary: `Nothing to publish yet: approved changes go live together at ${later.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}` };
  if (!items.length) { await unblocked(bid); return { published: 0, failed: 0, summary: 'Nothing approved is waiting to go live' }; }
  // Anything that stops publishing as a whole becomes one "Do with Flash" task (the owner sorts it out with Flash).
  const stop = async (msg: string): Promise<never> => { await blocked(bid, msg, items.length); throw new Error(msg); };
  const { root, branch, remote } = await repoOf(site.folder).catch((e) => stop(e.message));

  // Files Flash will touch must have no uncommitted changes (someone may be editing them).
  const files = [...new Set(items.flatMap((it) => (it.changes ?? []).map((c: any) => inside(site.folder, String(c.file))).filter(Boolean) as string[]))];
  const dirty = files.length ? await git(root, 'status', '--porcelain', '--', ...files.map((f) => relative(root, f))) : '';
  if (dirty) await stop(`These files have changes that aren’t committed, so Flash won’t touch them: ${dirty.split('\n').map((l) => l.replace(/^\s*\S+\s+/, '')).join(', ')}.`);

  note('Getting the latest version of the site from GitHub');
  try { await git(root, 'pull', '--ff-only', '--quiet'); } catch (e: any) { await stop(`Couldn’t update the site’s copy on this computer (${String(e.stderr || e.message).split('\n')[0]}). It has commits GitHub doesn’t, or the other way round; sync it first.`); }

  // PR mode: commits go on a new branch, which becomes the pull request.
  const prBranch = site.publish === 'pr' ? `flashforward/seo-${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')}` : '';
  if (prBranch) await git(root, 'switch', '-c', prBranch);

  const done: { it: any; sha: string }[] = [], failed: { it: any; why: string }[] = [];
  try {
    for (const it of items) {
      if (!(await store.deliver(bid, it.id, 'scheduled'))) continue; // the owner took it back a moment ago
      // Check every change first; write only when the whole fix applies.
      const edits = new Map<string, string>();
      let why = '';
      for (const c of it.changes ?? []) {
        if (c.create) { // a new page's file: it must not be there yet (or already be exactly this)
          const root = realpathSync(site.folder), p = resolve(root, String(c.file).replace(/^\/+/, ''));
          if (!p.startsWith(root + sep) || /[\\/](node_modules|dist|build|\.next|\.git|\.vercel|\.astro)[\\/]/.test(p)) { why = `${c.file} isn’t a place in the site folder`; break; }
          if (existsSync(p)) { if (readFileSync(p, 'utf8') === c.after) { edits.set(p, c.after); continue; } why = `${c.file} already exists`; break; }
          if (!existsSync(dirname(p))) { why = `the folder for ${c.file} doesn’t exist any more`; break; }
          edits.set(p, c.after);
          continue;
        }
        const p = inside(site.folder, String(c.file));
        if (!p) { why = `${c.file} isn’t a file in the site folder any more`; break; }
        const text = edits.get(p) ?? readFileSync(p, 'utf8');
        const n = count(text, c.before);
        if (n === 1) edits.set(p, text.replace(c.before, c.after));
        else if (n === 0 && count(text, c.after) >= 1) edits.set(p, text); // already there (made by hand, or published before)
        else { why = n === 0 ? `the text to change in ${c.file} isn’t there any more (the file changed since Flash drafted this)` : `the text to change appears ${n} times in ${c.file}`; break; }
      }
      if (why) { failed.push({ it, why }); continue; }
      for (const [p, text] of edits) writeFileSync(p, text);
      const rel = [...edits.keys()].map((p) => relative(root, p));
      await git(root, 'add', '--', ...rel);
      const staged = await git(root, 'diff', '--cached', '--name-only');
      if (!staged) { done.push({ it, sha: '' }); continue; } // nothing to commit: it was already live
      const t = it.seoTask ? await S.getTask(bid, Number(it.seoTask)) : null;
      const msg = [`SEO: ${it.page} — ${t?.title ?? it.title}`, '', ...(it.changes ?? []).map((c: any) => `- ${c.field}: ${c.why || 'updated'}`), '',
        `Approved by the owner in FlashForward (item ${it.id}${t ? `, Game plan task ${t.id}` : ''}).`].join('\n');
      await git(root, 'commit', '--quiet', '-m', msg);
      done.push({ it, sha: await git(root, 'rev-parse', 'HEAD') });
      note(`Committed ${it.page}`);
    }

    let prUrl = '';
    // Push whenever the branch has commits GitHub doesn't (also ones left by an earlier run whose push failed).
    const ahead = Number(await git(root, 'rev-list', '--count', '@{u}..HEAD').catch(() => '0')) || 0;
    if (ahead || prBranch && done.some((d) => d.sha)) {
      note(prBranch ? 'Pushing a new branch and opening a pull request' : `Publishing: pushing ${branch} to GitHub`);
      if (prBranch) {
        await git(root, 'push', '--quiet', '-u', remote, prBranch);
        try { prUrl = (await run('gh', ['pr', 'create', '--fill', '--base', branch, '--head', prBranch], { cwd: root })).stdout.trim(); } catch { prUrl = ''; }
      } else await git(root, 'push', '--quiet', remote, branch);
    }

    const at = new Date().toISOString(), next = new Date(Date.now() + CHECK_AFTER_MIN[0] * 60_000).toISOString();
    for (const { it, sha } of done) {
      await store.patchItem(bid, it.id, { publish: { status: 'done', at, mode: site.publish, commit: sha, branch: prBranch || branch, pr: prUrl },
        live: site.publish === 'live' ? { status: 'pending', checks: 0, next } : { status: 'waiting', note: 'Goes live when you merge the pull request' },
        done: site.publish === 'live' ? 'Published · checking the live page' : `Pull request opened${prUrl ? '' : ' (open it on GitHub)'}` });
      await store.deliver(bid, it.id, 'posted');
      await ownerDone(bid, it.id, 'Published');
      // Phase 7: the change log (baseline now, verdict on day 30) and the page's 30-day wait.
      await recordChanges(bid, it, it.seoTask ? await S.getTask(bid, Number(it.seoTask)) : null).catch(() => 0);
    }
    for (const { it, why } of failed) {
      await store.patchItem(bid, it.id, { publish: { status: 'failed', at, why } });
      await store.deliver(bid, it.id, 'failed', { error: `Not published: ${why}.${it.seoTask || it.backlinkDir ? ' Flash will redraft it.' : ''}` });
      // A directory badge (Backlinks) has no Game plan task: Flash drafts it again from the file as it is now.
      if (it.backlinkDir) {
        const { redraftBadge } = await import('./backlinks.ts'); // loaded late: backlinks.ts imports this file
        await redraftBadge(bid, it, why).catch(() => {});
      }
      if (it.seoTask) {
        const t = await S.getTask(bid, Number(it.seoTask));
        if (t) await S.patchTask(bid, t.id, { status: 'todo', run_at: new Date(), worked: (t.worked ?? []).filter((p: string) => p !== it.page),
          feedback: [...(t.feedback ?? []), { page: it.page, kind: 'edit', text: `Couldn’t publish: ${why}. Redraft it from the file as it is now.`, next: 'redo', at }],
          note: `${it.page} couldn’t be published (${why}); Flash redrafts it` });
      }
    }
    for (const id of [...new Set(done.map((d) => d.it.seoTask).filter(Boolean))]) {
      const t = await S.getTask(bid, Number(id));
      if (t) await S.patchTask(bid, t.id, { note: site.publish === 'live' ? 'Published; Flash checks the live pages in a few minutes' : 'In a pull request: merge it to put it live' });
    }
    const n = done.length;
    await unblocked(bid);
    return { published: n, failed: failed.length, pr: prUrl,
      summary: `${n ? `Published ${n} fix${n > 1 ? 'es' : ''}${prBranch ? ' as a pull request' : ' to the live site'}` : 'Nothing published'}${failed.length ? `, ${failed.length} couldn’t be (Flash redrafts ${failed.length > 1 ? 'them' : 'it'})` : ''}` };
  } catch (e: any) {
    // Something failed part-way (a push, say): fixes not finished go to "failed" with the reason, and "Try again" (or the
    // next run) publishes them; commits already made stay and are pushed then.
    const msg = String(e?.stderr || e?.message || e).split('\n')[0];
    const left = items.filter((it) => !done.some((d) => d.it.id === it.id) && !failed.some((f) => f.it.id === it.id));
    for (const it of left) {
      await store.patchItem(bid, it.id, { publish: { status: 'error', at: new Date().toISOString(), why: msg } });
      await store.deliver(bid, it.id, 'failed', { error: `Not published yet: ${msg}` });
    }
    // One task for the whole block, not one per page.
    if (left.length || done.some((d) => d.sha)) await blocked(bid, `Publishing stopped part-way: ${msg}`, left.length + done.filter((d) => d.sha).length);
    throw new Error(`Publishing stopped: ${msg}`);
  } finally {
    if (prBranch) await git(root, 'switch', '--quiet', branch).catch(() => {});
  }
}

/** Words from a change's new text that a visitor would see on the page (code and markup left out), to look for. */
export function snippets(after: string): string[] {
  const plain = after.replace(/\$\{[^}]*\}/g, ' ').replace(/<[^>]+>/g, ' ').replace(/[`'"{}()[\];,:=<>|&?!\\]/g, ' ');
  const runs = plain.split(/\s{2,}|\n/).map((s) => s.trim().split(/\s+/).filter((w) => /^[\p{L}\p{N}%₹$+.’-]+$/u.test(w)));
  const out: string[] = [];
  for (const words of runs) if (words.length >= 4) out.push(words.slice(0, 7).join(' '));
  return out.sort((a, b) => b.length - a.length).slice(0, 3);
}
const flat = (s: string) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ');
/** What to look for on the live page for one change: its new words; for a change with none a visitor reads (a directory
 *  badge: a link and an image), the new link and image addresses in its markup. */
export function wantsOf(c: { before?: unknown; after?: unknown }): string[] {
  const before = flat(String(c.before ?? '')), after = String(c.after ?? '');
  const words = snippets(after).filter((x) => !before.includes(flat(x)));
  if (words.length) return words;
  const refs = [...after.matchAll(/\b(?:href|src)\s*=\s*["']([^"'{}$]{8,})["']/gi)].map((m) => m[1].replace(/&amp;/g, '&'));
  return [...new Set(refs)].filter((u) => /^https?:\/\//i.test(u) && !before.includes(flat(u))).slice(0, 3);
}

/** Does the live page show this change's new words? (null: nothing checkable, or the page couldn't be read) */
async function shows(siteUrl: string, it: any): Promise<boolean | null> {
  if (!it) return null;
  const url = new URL(it.page || '/', siteUrl).toString();
  let html = '';
  try { const r = await fetch(`${url}${url.includes('?') ? '&' : '?'}ff=${Date.now()}`, { headers: { 'user-agent': 'Mozilla/5.0 FlashForward live check', 'cache-control': 'no-cache' }, signal: AbortSignal.timeout(20_000) }); html = r.ok ? await r.text() : ''; } catch { return null; }
  const text = flat(html.replace(/<[^>]+>/g, ' ') + ' ' + html.replace(/&amp;/g, '&'));
  const wants = (it.changes ?? []).map(wantsOf).filter((w: string[]) => w.length);
  return wants.length ? wants.every((w: string[]) => w.some((s) => text.includes(flat(s)))) : null;
}

/** The host didn't deploy what Flash pushed: one "Do with Flash" task with the host's reason in plain words and what
 *  fixes it (Flash's recommendation first). Its chat works in the site folder like "Publishing is blocked". Closed by
 *  itself once the pages are live and checked. */
export const DEPLOY_TASK = (bid: number) => `t-seo-deploy-${bid}`;
async function deployTask(bid: number, r: Reason, pages: string[], link = '', extra: Record<string, unknown> = {}) {
  const id = DEPLOY_TASK(bid);
  const [have] = await q(`SELECT status, payload FROM tasks WHERE business_id = $1 AND id = $2`, [bid, id]);
  const why = `${r.plain}\n\n${r.host} said: “${r.raw}”${link ? ` (${link})` : ''}\n\nWhat fixes it:\n${r.fixes.map((f, i) => `${i + 1}. ${f}${i === 0 ? ' (Flash’s recommendation)' : ''}`).join('\n')}`;
  await store.putTask(bid, { ...(have?.payload ?? {}), id, kind: 'fix', title: `Your site didn’t deploy: ${pages.length} change${pages.length === 1 ? ' is' : 's are'} on GitHub but not live`,
    flow: 'seo_deploy', tool: 'seo', why, mins: 5, reason: r.key, host: r.host, raw: r.raw, link, pages: pages.slice(0, 40), ...extra });
  if (!have || have.status === 'done') await store.setTask(bid, id, 'open');
}
async function deployDone(bid: number) {
  await q(`UPDATE tasks SET status = 'done', note = 'The changes are live and checked', done_at = now() WHERE business_id = $1 AND id = $2 AND status <> 'done'`, [bid, DEPLOY_TASK(bid)]);
}

/** Look at each published page on the live site for its new words. First, the host's own verdict on what was pushed:
 *  blocked or failed means the words can't be there, so the owner hears why at once instead of after 45 minutes. */
export async function verifyLive(bid: number, note: (t: string) => void = () => {}) {
  const site = await S.getSite(bid);
  const rows = await q(`SELECT id FROM items WHERE business_id = $1 AND tool = 'seo' AND kind = 'fix' AND status = 'posted'
                        AND payload->'live'->>'status' = 'pending' AND (payload->'live'->>'next')::timestamptz <= now()`, [bid]);
  let ok = 0, waiting = 0, missing = 0;
  let v: Awaited<ReturnType<typeof verdict>> = { state: 'none', sha: '', checks: [] };
  if (rows.length && site.publish === 'live') {
    note('Reading your host’s verdict on GitHub');
    let sha = '';
    try { const root = await git(site.folder, 'rev-parse', '--show-toplevel'); sha = await git(root, 'rev-parse', '@{u}'); } catch { sha = ''; }
    v = await verdict(site.repo, sha, site.url).catch(() => ({ state: 'none' as const, sha, checks: [] }));
  }
  // A blocked verdict can be stale (someone pressed Redeploy on the host): if a page already shows its new words, the
  // words decide, as before.
  if (v.state === 'failure' && rows.length && await shows(site.url, await store.getItem(bid, rows[0].id))) v = { ...v, state: 'success', reason: undefined };
  if (v.state === 'failure' && v.reason) {
    const its = (await Promise.all(rows.map((r) => store.getItem(bid, r.id)))).filter(Boolean) as any[];
    const pages = its.map((it) => it.page);
    const link = v.checks.find((c) => c.state === 'failure')?.url ?? '';
    const [t] = await q(`SELECT payload->>'hooked' AS hooked FROM tasks WHERE business_id = $1 AND id = $2`, [bid, DEPLOY_TASK(bid)]);
    // A reason a deploy hook fixes, and the owner connected one: start the deploy (once per pushed commit) and look again.
    let hooked = false;
    if (v.reason.hookFixes && t?.hooked !== v.sha) hooked = await callHook(bid).catch(() => false);
    const next = new Date(Date.now() + (hooked ? 5 : 30) * 60_000).toISOString();
    for (const it of its) await store.patchItem(bid, it.id, { live: { ...(it.live ?? {}), status: 'pending', next, deploy: hooked ? 'hook' : 'blocked', why: v.reason.raw },
      done: hooked ? 'Pushed · Flash started the deploy with your deploy hook' : `Pushed · ${v.reason.host} didn’t deploy it (see Ready for you)` });
    if (hooked) await q(`UPDATE tasks SET payload = payload || $3 WHERE business_id = $1 AND id = $2`, [bid, DEPLOY_TASK(bid), JSON.stringify({ hooked: v.sha })]);
    else await deployTask(bid, v.reason, pages, link, { sha: v.sha });
    return { ok: 0, waiting: its.length, missing: 0, summary: hooked ? `${v.reason.host} blocked the deploy; Flash started it with your deploy hook` : `${v.reason.host} didn’t deploy: ${v.reason.raw}` };
  }
  for (const { id } of rows) {
    const it: any = await store.getItem(bid, id);
    const live = it.live ?? {};
    const url = new URL(it.page || '/', site.url).toString();
    note(`Checking ${it.page} on the live site`);
    let html = '';
    try { const r = await fetch(`${url}${url.includes('?') ? '&' : '?'}ff=${Date.now()}`, { headers: { 'user-agent': 'Mozilla/5.0 FlashForward live check', 'cache-control': 'no-cache' }, signal: AbortSignal.timeout(20_000) }); html = r.ok ? await r.text() : ''; } catch { html = ''; }
    const text = flat(html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ') + ' ' + html.replace(/&amp;/g, '&'));
    // Only words that are new: a run already in the old text proves nothing about the change being live.
    const wants = (it.changes ?? []).map(wantsOf);
    const checkable = wants.filter((w: string[]) => w.length);
    const seen = checkable.filter((w: string[]) => w.some((s) => text.includes(flat(s))));
    const at = new Date().toISOString(), checks = (live.checks ?? 0) + 1;
    if (!checkable.length) {
      await store.patchItem(bid, id, { live: { status: 'unchecked', at, checks, url }, done: 'Published · couldn’t check by its words; look at the page' });
      waiting++;
    } else if (seen.length === checkable.length) {
      await store.patchItem(bid, id, { live: { status: 'ok', at, checks, url }, done: 'Live and checked' });
      await ownerDone(bid, id, 'Live and checked');
      ok++;
      await closeTaskIfDone(bid, Number(it.seoTask));
      for (const b of it.bundled ?? []) await closeTaskIfDone(bid, Number(b)); // tasks folded into the same change
    } else if (v.state === 'pending') {
      await store.patchItem(bid, id, { live: { ...live, status: 'pending', last: at, url, next: new Date(Date.now() + 5 * 60_000).toISOString() }, done: 'Pushed · your host is still deploying it' });
      waiting++;
    } else if (checks < CHECK_AFTER_MIN.length) {
      await store.patchItem(bid, id, { live: { ...live, status: 'pending', checks, last: at, url, next: new Date(Date.now() + CHECK_AFTER_MIN[checks] * 60_000).toISOString() }, done: 'Published · the live page doesn’t show it yet' });
      waiting++;
    } else {
      const why = `It was pushed, but ${url} still doesn’t show the new text after ${CHECK_AFTER_MIN.at(-1)} minutes. Usually the host’s deploy failed or is stuck: look at the latest deploy on your host.`;
      await store.patchItem(bid, id, { live: { status: 'missing', at, checks, url }, publish: { ...it.publish, status: 'missing' }, done: 'Published, but not showing on the live site' });
      // Failed, and waits for the owner: Try again (the `approved` hook) marks it to re-publish, which pushes if needed
      // and checks the live page again; the heartbeat doesn't retry it by itself.
      await q(`UPDATE items SET status = 'failed', error = $3, updated_at = now() WHERE business_id = $1 AND id = $2 AND status = 'posted'`, [bid, id, why]);
      missing++;
      // One task for the whole deploy, with the host's reason when there is one, else what to look at.
      await deployTask(bid, v.state === 'success'
        ? { key: 'stale', host: 'Your host', raw: `deployed, but ${url} still shows the old text`, hookFixes: false, plain: 'Your host says the deploy finished, but the live page still shows the old text: usually a cache, or the page is built from somewhere else.', fixes: ['Open the chat: Flash checks the page and the code with you.', 'Or purge the host’s cache and look again.'] }
        : { key: 'unseen', host: 'Your host', raw: 'no verdict on GitHub', hookFixes: false, plain: `Flash pushed the change, but the live page doesn’t show it after ${CHECK_AFTER_MIN.at(-1)} minutes, and your host doesn’t report its deploys on GitHub, so Flash can’t see why.`, fixes: ['Look at the latest deploy on your host’s dashboard: a failed or blocked build is the usual reason. Tell Flash what it says in the chat.', 'If your host offers a deploy hook, connect it in Connectors → Deploy hook.'] },
        [it.page], '', {});
    }
  }
  // Everything that was waiting is live: the deploy problem (if any) is over.
  const [left] = await q(`SELECT count(*)::int AS n FROM items WHERE business_id = $1 AND tool = 'seo' AND kind = 'fix' AND status = 'posted' AND payload->'live'->>'status' = 'pending'`, [bid]);
  if (ok && !left?.n && !missing) await deployDone(bid);
  return { ok, waiting, missing, summary: rows.length ? `Live check: ${ok} live${waiting ? `, ${waiting} not yet` : ''}${missing ? `, ${missing} not showing` : ''}` : 'Nothing to check' };
}

/** A Game plan task is done when all its fixes are live and checked and it has no pages left to work. */
async function closeTaskIfDone(bid: number, id: number) {
  if (!id) return;
  const t = await S.getTask(bid, id);
  if (!t || ['done', 'dropped'].includes(t.status)) return;
  const left = (t.pages ?? []).filter((p: string) => !(t.worked ?? []).includes(p)).length;
  const [w] = await q(`SELECT count(*)::int AS n FROM items WHERE business_id = $1 AND tool = 'seo' AND payload->>'seoTask' = $2
                       AND (status IN ('ready', 'approved', 'scheduled', 'failed') OR (status = 'posted' AND coalesce(payload->'live'->>'status', '') <> 'ok'))`, [bid, String(id)]);
  if (!left && !w?.n && t.status !== 'todo' && t.status !== 'doing') await S.patchTask(bid, id, { status: 'done', note: 'All its changes are live and checked' });
}

/** Undo one published fix: revert its commit and publish again (live mode). */
export async function undoFix(bid: number, itemId: string) {
  const it: any = await store.getItem(bid, itemId);
  if (!it || it.tool !== 'seo' || it.kind !== 'fix') throw new Error('That isn’t a page fix.');
  if (it.publish?.status !== 'done' || !it.publish?.commit) throw new Error('That fix isn’t published, so there’s nothing to undo.');
  const site = await S.getSite(bid);
  if (it.publish.mode !== 'live') throw new Error('It’s in a pull request: close the pull request on GitHub instead.');
  const { root, branch, remote } = await repoOf(site.folder);
  try { await git(root, 'pull', '--ff-only', '--quiet'); } catch (e: any) { throw new Error(`Couldn’t update the site’s copy first (${String(e.stderr || e.message).split('\n')[0]}).`); }
  try { await git(root, 'revert', '--no-edit', it.publish.commit); } catch (e: any) { await git(root, 'revert', '--abort').catch(() => {}); throw new Error(`The change can’t be undone cleanly: the same lines changed again since (${String(e.stderr || e.message).split('\n')[0]}).`); }
  await git(root, 'push', '--quiet', remote, branch);
  const at = new Date().toISOString();
  await markUndone(bid, itemId);
  await store.patchItem(bid, itemId, { publish: { ...it.publish, status: 'reverted', reverted: at, revert: await git(root, 'rev-parse', 'HEAD') }, live: { status: 'reverted', at }, done: 'Undone: the old version is back on the live site' });
  return { ok: true };
}

/** "Publishing is blocked" in a Flash chat: what Claude Code gets to sort it out with the owner. It looks freely (git
 *  status, diff, log, files); anything that changes the repo goes to the owner as an Allow / Deny card. When it's
 *  sorted, Claude writes TRY_PUBLISH and Flash publishes the waiting changes (the owner approved those already). */
export async function unblockChat(bid: number, task: any, startPublish: () => Promise<number>) {
  const site = await S.getSite(bid);
  let root = site.folder, status = '', branch = '', ahead = '';
  try {
    root = await git(site.folder, 'rev-parse', '--show-toplevel');
    branch = await git(root, 'rev-parse', '--abbrev-ref', 'HEAD');
    status = await git(root, 'status', '--short');
    ahead = await git(root, 'status', '-sb').then((s) => s.split('\n')[0]);
  } catch (e: any) { status = `(couldn’t read git: ${String(e.message).split('\n')[0]})`; }
  const items = await toPublish(bid);
  const files = [...new Set(items.flatMap((it) => (it.changes ?? []).map((c: any) => String(c.file))))];
  // What FlashForward itself knows about publishing, so Flash can answer "did it work?" without sending the owner to Activity.
  const runs = await q(`SELECT id, status, summary, left(error, 300) AS error, to_char(started_at AT TIME ZONE 'UTC', 'DD Mon HH24:MI') AS at
                        FROM runs WHERE business_id = $1 AND tool = 'seo' AND step IN ('publish', 'verify_live') ORDER BY id DESC LIMIT 4`, [bid]);
  const recent = await q(`SELECT payload->>'page' AS page, status, payload->'publish'->>'status' AS pub, left(payload->'publish'->>'why', 200) AS why, payload->'live'->>'status' AS live
                          FROM items WHERE business_id = $1 AND tool = 'seo' AND kind = 'fix' AND decided_at > now() - interval '3 days' AND status <> 'discarded' ORDER BY page`, [bid]);
  const state = (r: any) => r.status === 'posted' ? (r.live === 'ok' ? 'live and checked' : r.live === 'missing' ? 'pushed, but not showing on the live site' : 'pushed; live check pending')
    : r.status === 'failed' ? `not published: ${r.why || 'see Activity'}` : r.status === 'approved' ? 'approved, waiting to publish' : r.status;
  const context = `The website's code: ${root} (a git repo; branch ${branch || '?'}; it publishes by ${site.publish === 'pr' ? 'opening a pull request' : `pushing ${branch || 'the branch'} to GitHub, which the host deploys live`}).
Branch vs GitHub: ${ahead || '?'}
git status --short right now:
${status.slice(0, 3000) || '(clean)'}

Latest publishing runs (newest first): ${runs.map((r: any) => `#${r.id} ${r.at} UTC ${r.status}: ${r.summary || ''}${r.error ? ` (${r.error})` : ''}`).join(' | ') || 'none'}
Changes approved in the last 3 days, and where each one is:
${recent.map((r: any) => `- ${r.page}: ${state(r)}`).join('\n') || '(none)'}
(This status is current as of this message; answer questions about publishing from it. A page whose text changed since it was drafted goes back to Flash to redraft and comes to Ready for you again.)

Approved changes waiting to go live (${items.length}): ${items.slice(0, 25).map((it) => it.page).join(', ')}
Files those changes edit: ${files.slice(0, 30).join(', ') || '(none)'}

How Flash publishes: it needs the files it edits to have no uncommitted changes, pulls with --ff-only (never a merge), commits each change on its own with the owner's git identity, then pushes. Help the owner get the repo into that state without losing any of their work, then write TRY_PUBLISH.
Uncommitted work in the folder is the owner's (or a teammate's): never discard it. Setting it aside ("git stash push -u -m <name>") and bringing it back after ("git stash apply", then drop only that entry once it's back) keeps it safe; committing it is the owner's call, after they've seen what it is.`;
  return {
    context, dirs: [root], tools: 'Bash,Read,Grep,Glob',
    allow: ['Read', 'Grep', 'Glob', 'Bash(git status:*)', 'Bash(git diff:*)', 'Bash(git log:*)', 'Bash(git show:*)', 'Bash(git stash list:*)', 'Bash(git stash show:*)', 'Bash(git branch:*)', 'Bash(git remote -v)', 'Bash(git fetch:*)', 'Bash(ls:*)'],
    actions: 'TRY_PUBLISH {}  (Flash publishes the approved changes now and checks the live pages; use it once the repo is ready)',
    act: async (k: string) => {
      if (k !== 'TRY_PUBLISH') return;
      const run = await startPublish();
      return { text: 'I’ve started publishing. I’ll tell you here how it went as soon as it finishes.', run };
    },
  };
}

/** "Your site didn't deploy" in a Flash chat: the host's reason, what fixes it, and the site folder to look into (a build
 *  that fails can be reproduced here). CHECK_AGAIN reads the host's verdict and the live pages now. */
export async function deployChat(bid: number, task: any, checkNow: () => Promise<number>) {
  const site = await S.getSite(bid);
  let root = site.folder;
  try { root = await git(site.folder, 'rev-parse', '--show-toplevel'); } catch { /* not a repo: the folder itself */ }
  const sha = await git(root, 'rev-parse', '@{u}').catch(() => '');
  const v = await verdict(site.repo, sha, site.url).catch(() => null);
  const hook = !!(await q(`SELECT 1 FROM connectors WHERE business_id = $1 AND id = 'deploy_hook' AND status = 'on'`, [bid]))[0];
  const pending = await q(`SELECT payload->>'page' AS page, payload->'live'->>'status' AS live, payload->'live'->>'deploy' AS deploy FROM items
                           WHERE business_id = $1 AND tool = 'seo' AND kind = 'fix' AND status = 'posted' AND payload->'live'->>'status' IN ('pending', 'missing') ORDER BY page`, [bid]);
  const context = `The website's code: ${root} (repo ${site.repo || '?'}, deploys from the pushed branch; live site ${site.url}).
Last pushed commit: ${sha || '?'}
Your host's verdict on it, as GitHub shows it right now: ${v?.checks.length ? v.checks.map((c) => `${c.context} → ${c.state}: ${c.description} (${c.url})`).join(' | ') : 'none (the host doesn’t report on GitHub, or gh can’t read it)'}
Flash's reading: ${v?.reason ? `${v.reason.plain} Fixes: ${v.reason.fixes.join(' / ')}` : task.why ?? ''}
Deploy hook connected in Connectors: ${hook ? 'yes' : 'no'}
Changes pushed but not live yet: ${pending.map((p: any) => p.page).join(', ') || '(none)'}

Help the owner get the site deployed. Explain the reason plainly and recommend the fix that fits it (only suggest a deploy hook when the host blocked the commit's author, and only if one isn't connected). You can read GitHub's view with "gh api repos/${site.repo}/commits/<sha>/status". If the build failed, you can try building the site in its folder to find the error (ask first; that's a change), and propose the fix: the fix itself becomes a page change the owner approves, never a commit from this chat. Never push from this chat. When something changed (a redeploy, a hook connected), write CHECK_AGAIN.`;
  return {
    context, dirs: [root], tools: 'Bash,Read,Grep,Glob',
    allow: ['Read', 'Grep', 'Glob', 'Bash(git status:*)', 'Bash(git log:*)', 'Bash(git show:*)', 'Bash(git diff:*)', `Bash(gh api repos/${site.repo}/*)`, 'Bash(ls:*)'],
    actions: 'CHECK_AGAIN {}  (Flash reads the host’s verdict and the live pages now)',
    act: async (k: string) => {
      if (k !== 'CHECK_AGAIN') return;
      await q(`UPDATE items SET payload = jsonb_set(payload, '{live,next}', to_jsonb(now()::text)) WHERE business_id = $1 AND tool = 'seo' AND kind = 'fix' AND status = 'posted' AND payload->'live'->>'status' = 'pending'`, [bid]);
      return { text: 'I’m checking your host and the live pages now. I’ll tell you here what I find.', run: await checkNow() };
    },
  };
}
