// SEO & AEO's part of follow-ups (src/followup.ts): when the owner comments on a page fix (or answers a Game plan
// question with a question), Claude gets the Game plan task behind it and can act on it: redraft with the owner's
// instructions, wait until a date, drop the task, or put an undo of a live change on the owner's list. Every action on
// a task keeps the task's earlier state, so Undo on the update puts it back.
import * as store from '../../../src/store.ts';
import type { FollowUpHooks } from '../../../src/tools/types.ts';
import { startNow } from '../../../src/heartbeat.ts';
import { briefsForPage, briefText } from './study.ts';
import * as S from './store.ts';
import { itemFeedback } from './work.ts';
import * as bl from './backlinks.ts';

const clip = (x: unknown, n: number) => String(x ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const taskOf = (items: any[], ref?: any) => Number(ref?.seoTask ?? items.find((i) => i?.seoTask)?.seoTask ?? 0);
const keep = (t: any) => ({ status: t.status, run_at: t.run_at, note: t.note ?? '', worked: t.worked ?? [], feedback: t.feedback ?? [] });

export const seoFollowUp: FollowUpHooks = {
  async context(bid, items, ref) {
    const id = taskOf(items, ref);
    const t = id ? await S.getTask(bid, id) : null;
    const site = await S.getSite(bid);
    const parts: string[] = [];
    if (site.url) parts.push(`The website: ${site.url}${site.folder ? ' (its code is in the folder you can read)' : ''}.`);
    if (t) {
      parts.push(`The Game plan task behind it (#${t.id}, ${t.status}): “${t.title}”
Why Flash planned it: ${clip(t.why, 600)}
Steps: ${JSON.stringify(t.steps ?? []).slice(0, 800)}
Pages: ${(t.pages ?? []).join(', ') || '(none)'} · already drafted: ${(t.worked ?? []).join(', ') || '(none)'}
${t.ask?.q ? `Flash asked the owner: “${t.ask.q}”${t.ask.answer ? ` They answered: “${t.ask.answer}”` : ' (not answered)'}` : ''}
${(t.feedback ?? []).length ? `Earlier comments on its drafts:\n${(t.feedback ?? []).slice(-6).map((f: any) => `- ${f.page || ''} ${f.kind}: “${clip(f.text, 300)}”`).join('\n')}` : ''}`);
    }
    const pages = [...new Set([...items.map((i) => i?.page), ...(t?.pages ?? [])].filter(Boolean))].slice(0, 5) as string[];
    // Other open Game plan tasks on the same pages (often the same question asked twice): Flash can act on those too.
    const { q } = await import('../../../src/db.ts');
    const others = pages.length ? await q(`SELECT id, title, status, who FROM seo_tasks WHERE business_id = $1 AND id <> $2 AND status NOT IN ('done', 'dropped', 'noted') AND pages ?| $3 LIMIT 6`, [bid, t?.id ?? 0, pages]) : [];
    if (others.length) parts.push(`Other open Game plan tasks on the same pages (use "task": <id> in an action to act on one of them):\n${others.map((o: any) => `- #${o.id} (${o.status}, ${o.who}): “${o.title}”`).join('\n')}`);
    const briefs = (await Promise.all(pages.map((p) => briefsForPage(bid, p).catch(() => [])))).flat().slice(0, 2);
    for (const b of briefs as any[]) { const tx = briefText(b.keyword, { ...b.brief, read_at: b.read_at }); if (tx) parts.push(tx.slice(0, 2500)); }
    // Directory items (a paid directory, a badge edit): the directory as Flash knows it.
    const dirIds = [...new Set(items.map((i) => i?.directoryId || i?.backlinkDir).filter(Boolean).map(String))];
    if (dirIds.length) {
      const rows = await q(`SELECT directory_id, name, url, status, pricing_live, notes, badge_snippet FROM seo_backlinks WHERE business_id = $1 AND directory_id = ANY($2)`, [bid, dirIds]);
      for (const d of rows as any[]) parts.push(`Directory ${d.directory_id}: ${d.name} (${d.url}), status ${d.status}${d.pricing_live ? `, price ${d.pricing_live}` : ''}. Notes: ${clip(d.notes, 400)}${d.badge_snippet ? `\nBadge snippet they gave: ${clip(d.badge_snippet, 600)}` : ''}`);
      parts.push('For a badge edit, act with BADGE_REDO (a new draft with what the owner wants) or SKIP_DIRECTORY. For a paid directory the owner doesn\'t want, SKIP_DIRECTORY (it is skipped already when they discarded it) and a RULE if they said so for all directories.');
    }
    const batch = items.find((i) => i?.kind === 'backlink_batch');
    if (batch) {
      parts.push(`Directory batch (${batch.id}, status: ${batch.status}):\n${(batch.directories ?? []).map((d: any) => `- ${d.id}: ${d.name} (${d.url || d.domain}, DR ${d.dr}, ${d.pricing}, ${d.link_type})`).join('\n')}`);
      const alts = await q(`SELECT directory_id, name, domain, url, dr, pricing, link_type FROM seo_backlinks WHERE business_id = $1 AND status = 'pending' AND url <> '' AND fit <> 'not_fit' ORDER BY relevance_score DESC, dr DESC LIMIT 12`, [bid]);
      if (alts.length) parts.push(`Top pending alternative directories in catalog:\n${alts.map((a: any) => `- ${a.directory_id}: ${a.name} (${a.url}, DR ${a.dr}, ${a.pricing})`).join('\n')}`);
    }
    return parts.join('\n\n');
  },

  async dirs(bid) {
    const s = await S.getSite(bid);
    return s.source === 'folder' && s.folder ? [s.folder] : [];
  },

  actions: `REDO {"instructions": "<exactly what the new draft must do differently, from the owner's words and what you found>"}  (Flash redrafts these pages now; the new draft comes back to Ready for you for approval)
SWAP_BATCH {"remove": ["<id, domain or name to remove>"], "add": [{"name": "<name>", "url": "https://..."}], "why": "<short reason>"}  (for a directory backlinks batch: removes/adds directories and puts the updated batch back in Ready for you)
BADGE_REDO {"instructions": "<what the new badge draft must do differently>"}  (for a directory badge edit: Flash drafts it again from the site as it is now; it comes back to Ready for you)
SKIP_DIRECTORY {"directory": "<directory id>", "why": "<short reason>"}  (Flash stops working on that directory)
LATER {"date": "YYYY-MM-DD", "why": "<why then>", "task": <optional id of another open task listed above>}  (the Game plan task waits until that day)
DROP {"why": "<why it shouldn't be done>", "task": <optional id of another open task listed above>}  (the Game plan task is dropped; those pages stay as they are)
UNDO_LIVE {"page": "/path", "why": "<why the live change should be put back>"}  (for a change already on the site: puts "Undo it" on the owner's list; one click in History)`,

  async act(bid, items, a, _comment, ref) {
    if (a.k === 'SWAP_BATCH') {
      const batch = items.find((i) => i?.kind === 'backlink_batch');
      if (!batch) return null;
      const r = await bl.reviseBatchItem(bid, batch.id, {
        remove: Array.isArray(a.o.remove) ? a.o.remove.map(String) : [],
        add: Array.isArray(a.o.add) ? a.o.add : [],
        reason: clip(a.o.why, 200),
      });
      const parts = [r.removed.length ? `removed ${r.removed.join(', ')}` : '', r.added.length ? `added ${r.added.join(', ')}` : ''].filter(Boolean).join(' and ');
      return { did: `Updated today’s directory batch (${parts || 'kept selection'}) and put it back in Ready for you`, draft: true, link: { label: 'Review batch', href: `#/ready/${batch.id}` } };
    }
    if (a.k === 'BADGE_REDO') {
      const it = items.find((i) => i?.backlinkDir);
      if (!it) return null;
      const text = clip(a.o.instructions, 1000);
      await startNow(bid, 'seo', 'backlink_badge_fix', { directoryId: String(it.backlinkDir), instructions: text }, 'Redrafting the badge with what you said').catch(() => {});
      return { did: `Started a new badge draft: ${text}`, draft: true };
    }
    if (a.k === 'SKIP_DIRECTORY') {
      const dirId = String(a.o.directory || items.find((i) => i?.directoryId || i?.backlinkDir)?.directoryId || items.find((i) => i?.backlinkDir)?.backlinkDir || '');
      if (!dirId) return null;
      await bl.skipDirectory(bid, dirId, `Skipped after your comment: ${clip(a.o.why, 300)}`);
      await bl.syncBacklinkGamePlanTask(bid).catch(() => {});
      return { did: `Skipped the directory (${clip(a.o.why, 120)})` };
    }
    const id = Number(a.o.task) || taskOf(items, ref);
    const t = id ? await S.getTask(bid, id) : null;
    if (a.k === 'UNDO_LIVE' && a.o.page) {
      const page = clip(a.o.page, 200);
      const d = new Date(); d.setDate(d.getDate() + 3);
      await S.addTasks(bid, [{ title: `Undo the change on ${page}?`, why: clip(a.o.why, 400), steps: [['you', 'Open History, find the change, and press Undo (or keep it)'], ['flash', 'Flash puts the old version back and checks the live page']],
        proof: 'The page shows its old version again', who: 'you', kind: 'fix', impact: 'medium', pages: [page], check_id: `undo:${page}`, due: d.toISOString().slice(0, 10) }], { from: 'followup' });
      return { did: `Put “Undo the change on ${page}” on your list`, link: { label: 'See the Game plan', href: '#/tool/seo/plan' } };
    }
    if (!t) return null;
    const undo = { seo: 'task', id: t.id, prev: keep(t) };
    // A new site before its first report: a noted task stays noted (it waits for the report), with what the owner said.
    if (t.status === 'noted' && (a.k === 'REDO' || a.k === 'LATER')) {
      await S.patchTask(bid, t.id, { feedback: [...(t.feedback ?? []), { page: '', kind: 'edit', text: clip(a.o.instructions ?? a.o.why, 1000), next: a.k === 'REDO' ? 'redo' : 'later', at: new Date().toISOString() }].slice(-20) });
      return { did: `Kept what you said with “${t.title}”: it’s worked after the first report`, undo };
    }
    if (a.k === 'REDO') {
      const text = clip(a.o.instructions, 1000);
      const mine = items.filter((i) => i?.seoTask && Number(i.seoTask) === t.id);
      if (mine.length) for (const it of mine) await itemFeedback(bid, it, { kind: 'edit', text, next: 'redo' });
      else await S.patchTask(bid, t.id, { status: 'todo', run_at: new Date(), feedback: [...(t.feedback ?? []), { page: '', kind: 'edit', text, next: 'redo', at: new Date().toISOString() }].slice(-20), note: 'Flash redrafts it with what you said' });
      // Start now unless a draft is being written this minute (a queued Game plan run waiting on the budget doesn't count).
      const { q } = await import('../../../src/db.ts');
      const [busy] = await q(`SELECT 1 FROM runs WHERE business_id = $1 AND tool = 'seo' AND step = 'work_task' AND status = 'running' LIMIT 1`, [bid]);
      if (!busy) await startNow(bid, 'seo', 'work_task', { task: t.id }, 'Redrafting with what you said').catch(() => {});
      return { did: `Started a new draft: ${text}`, undo, draft: true };
    }
    if (a.k === 'LATER') {
      const day = /^\d{4}-\d{2}-\d{2}$/.test(String(a.o.date)) ? new Date(`${a.o.date}T10:00:00`) : new Date(Date.now() + 7 * 864e5);
      await S.patchTask(bid, t.id, { status: 'todo', run_at: day, note: `Waits until ${day.toDateString()}: ${clip(a.o.why, 200)}` });
      return { did: `Moved “${t.title}” to ${day.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}`, undo };
    }
    if (a.k === 'DROP') {
      await S.patchTask(bid, t.id, { status: 'dropped', note: `Dropped after your comment: ${clip(a.o.why, 300)}` });
      const open = (await store.listTasks(bid)).filter((x: any) => Number(x.seoTask) === t.id && x.status !== 'done');
      for (const x of open) await store.setTask(bid, x.id, 'done', 'Flash dropped this task after your comment');
      return { did: `Dropped the task “${t.title}”`, undo: { ...undo, reopen: open.map((x: any) => ({ id: x.id, status: x.status })) } };
    }
    return null;
  },

  // On the Game plan while Flash works on it, done (with what Flash did) when it's finished.
  async started(bid, f) {
    // A discard with words still discards: a paid directory or a day's batch is skipped now, whatever Flash decides next.
    await bl.syncDiscarded(bid, f.items).catch(() => {});
    const { q } = await import('../../../src/db.ts');
    const cid = `followup:${f.id}`;
    const [have] = await q(`SELECT id FROM seo_tasks WHERE business_id = $1 AND check_id = $2`, [bid, cid]);
    if (!have) {
      const pages = [...new Set(f.items.map((i: any) => i?.page).filter(Boolean))].slice(0, 20) as string[];
      await S.addTasks(bid, [{ title: f.title, why: `You said: “${clip(f.comment, 600)}”`, steps: [['flash', 'Look into what you said, decide and act'], ['flash', 'Report back in Ready for you']],
        proof: 'An update from Flash in Ready for you', who: 'flash', kind: 'fix', impact: 'high', pages, check_id: cid, due: new Date().toISOString().slice(0, 10) }], { from: 'followup' });
    }
    await q(`UPDATE seo_tasks SET status = 'doing', note = 'Flash is looking into what you said', updated_at = now() WHERE business_id = $1 AND check_id = $2`, [bid, cid]);
  },
  async finished(bid, f, r) {
    const { q } = await import('../../../src/db.ts');
    await q(`UPDATE seo_tasks SET status = $3, note = $4, updated_at = now() WHERE business_id = $1 AND check_id = $2`,
      [bid, `followup:${f.id}`, r.ok ? 'done' : 'dropped', r.ok ? clip(r.short, 300) : `Couldn’t finish: ${clip(r.short, 200)}. Reply to the update to try again.`]);
  },

  async undo(bid, u) {
    if (u?.seo !== 'task' || !u.id) return;
    for (const x of u.reopen ?? []) await store.setTask(bid, x.id, x.status === 'doing' ? 'doing' : 'open', '', { again: false }); // an undo: the same time, same chat
    const p = u.prev ?? {};
    await S.patchTask(bid, Number(u.id), { status: p.status, run_at: p.run_at ? new Date(p.run_at) : null, note: p.note, worked: p.worked, feedback: p.feedback });
  },
};

/** An answer to a Game plan question that is really a question back ("what do you think?"): Flash answers it with its
 *  recommendation (a follow-up) instead of saving it as the owner's decision. */
export const asksBack = (a: string) => /\?\s*$/.test(a.trim()) || /\b(what do you (think|suggest|recommend)|you decide|your call|not sure|up to you)\b/i.test(a);
