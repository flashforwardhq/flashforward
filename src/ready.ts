// Ready for you, from a chat (app 1.4.0). The owner types; Flash reads it and proposes what to do about the task or the
// approval the chat is about (a PROPOSE line, frontend/lib/ready-kinds.ts). The proposal is kept here, and nothing runs
// before the owner says yes (owner's call, 2026-12-09). Then this runs it, through the paths that already exist:
//   save      the module's own save (SEO & AEO: answerTask / answerTrust), then the task is done
//   done      the module's own "done" (or just done), then the task is done
//   approve   the approval's pages are approved, and delivered by their tool
//   change    an approval: a new version (an edit with the owner's words). A task: Flash works it as a follow-up
//   research  Flash looks into it as a follow-up and reports back in the same chat
//   later     out of Ready for you until that day (a post moves to that day on the calendar)
//   discard   with the owner's reason, kept; essentials can't be discarded
// One open proposal per chat: a newer one replaces it, and only the latest can run.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { q } from './db.ts';
import * as store from './store.ts';
import { afterMove, decided } from './approvals.ts';
import { startFollowUp, type FollowUpVia } from './followup.ts';
import { READY, toolById } from './tools/index.ts';
import type { ReadyHooks } from './ready-hooks.ts';
import { allowedSteps, askOf, checkSteps, dayName, droppedNote, discardable, type Proposal, type Step, type StepKind, type Subject } from '../frontend/lib/ready-kinds.ts';

export type SubjectRef = { kind: 'task'; id: string } | { kind: 'item'; id: string; ids: string[] };

/** The module hooks for a task's flow, if its tool has them. */
export const hooksOf = (task: any): ReadyHooks | undefined => READY[String(task?.tool ?? '')]?.[String(task?.flow ?? '')]
  ?? (String(task?.flow ?? '').startsWith('seo_') ? READY.seo?.[String(task.flow)] : undefined);

/** What a task's module lets the owner finish from a chat: a question it can save, a task it can mark done. A task
 *  without a flow is the core's own, and "done" just closes it. */
export function capsOf(task: any) {
  const h = hooksOf(task);
  return { save: !!h?.save, done: !!h?.done || !task?.flow };
}

/** What the chat is about, from the database, while it still waits in Ready for you; null when it doesn't. */
export async function loadSubject(bid: number, ref: { task?: string; item?: string; items?: string[] }): Promise<Subject | null> {
  if (ref.task) {
    const t: any = (await store.listTasks(bid)).find((x: any) => x.id === String(ref.task));
    return t && t.status !== 'done' ? { kind: 'task', task: t } : null;
  }
  if (ref.item) {
    const it = await store.getItem(bid, String(ref.item));
    if (!it || it.status !== 'ready') return null;
    const want = [String(ref.item), ...(Array.isArray(ref.items) ? ref.items.map(String) : [])];
    const ids: string[] = [];
    for (const id of [...new Set(want)].slice(0, 40)) { const x = id === it.id ? it : await store.getItem(bid, id); if (x && x.status === 'ready') ids.push(id); }
    return { kind: 'item', item: it, ids };
  }
  return null;
}
const refOf = (s: Subject): SubjectRef => (s.kind === 'task' ? { kind: 'task', id: String(s.task.id) } : { kind: 'item', id: String(s.item.id), ids: s.ids });
export const allowedFor = (s: Subject): StepKind[] => allowedSteps(s, s.kind === 'task' ? capsOf(s.task) : {});

const rowOut = (r: any) => r && ({ id: Number(r.id), chat: r.chat, subject: r.subject, say: r.say, steps: r.steps, status: r.status, result: r.result ?? null });

/**
 * Keep what Flash proposed (or a shortcut the owner pressed), with only the steps this item allows. Replaces the open
 * proposal in the same chat. Returns null when no step is left, with what Flash should say about the rest.
 */
export async function propose(bid: number, chat: string, s: Subject, p: Proposal): Promise<{ proposal: any | null; note: string }> {
  const { ok, dropped } = checkSteps(p.steps, allowedFor(s));
  const note = droppedNote(dropped, s);
  if (!ok.length || !chat) return { proposal: null, note };
  await q(`UPDATE ready_proposals SET status = 'replaced', decided_at = now() WHERE business_id = $1 AND chat = $2 AND status = 'open'`, [bid, chat]);
  const [r] = await q(`INSERT INTO ready_proposals (business_id, chat, subject, say, steps) VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [bid, String(chat).slice(0, 80), JSON.stringify(refOf(s)), String(p.say ?? '').slice(0, 300), JSON.stringify(ok)]);
  return { proposal: rowOut(r), note };
}

export async function getProposal(bid: number, id: number) {
  const [r] = await q(`SELECT * FROM ready_proposals WHERE business_id = $1 AND id = $2`, [bid, id]);
  return rowOut(r) ?? null;
}
/** The open proposal of a chat, for Flash's next reply (a correction replaces it). */
export async function openProposal(bid: number, chat: string) {
  const [r] = await q(`SELECT * FROM ready_proposals WHERE business_id = $1 AND chat = $2 AND status = 'open' ORDER BY id DESC LIMIT 1`, [bid, String(chat ?? '')]);
  return rowOut(r) ?? null;
}

export async function decline(bid: number, id: number) {
  const [r] = await q(`UPDATE ready_proposals SET status = 'declined', decided_at = now() WHERE business_id = $1 AND id = $2 AND status = 'open' RETURNING *`, [bid, id]);
  if (r) return rowOut(r);
  const p = await getProposal(bid, id);
  if (!p) throw new Error('No such proposal.');
  return p; // already decided: nothing to do
}

export type Outcome = { receipts: string[]; text: string; closed: boolean; followups: { id: number; run: number | null; source: string }[] };

/**
 * The owner said yes. Runs the proposal once (a second yes gets the first result), only if it's still the chat's open
 * proposal, the item still waits in Ready for you, and every step is still allowed.
 */
export async function confirm(bid: number, id: number): Promise<{ proposal: any; outcome: Outcome }> {
  const [claimed] = await q(`UPDATE ready_proposals SET status = 'running', decided_at = now() WHERE business_id = $1 AND id = $2 AND status = 'open' RETURNING *`, [bid, id]);
  if (!claimed) {
    const p = await getProposal(bid, id);
    if (!p) throw new Error('No such proposal.');
    if (p.status === 'done' || p.status === 'running') return { proposal: p, outcome: p.result ?? { receipts: [], text: '', closed: false, followups: [] } };
    throw new Error(p.status === 'replaced' ? 'That proposal was replaced by a newer one in this chat.' : p.status === 'declined' ? 'You said no to that one.' : 'That proposal didn’t go through; tell Flash again.');
  }
  const p = rowOut(claimed);
  const finish = async (status: 'done' | 'failed', outcome: Outcome | { error: string }) => {
    await q(`UPDATE ready_proposals SET status = $3, result = $4 WHERE business_id = $1 AND id = $2`, [bid, id, status, JSON.stringify(outcome)]);
  };
  try {
    const ref = p.subject as SubjectRef;
    const s = await loadSubject(bid, ref.kind === 'task' ? { task: ref.id } : { item: ref.id, items: ref.ids });
    if (!s) throw new Error('That isn’t waiting in Ready for you any more.');
    const { ok, dropped } = checkSteps(p.steps as Step[], allowedFor(s));
    if (dropped.length) throw new Error(droppedNote(dropped, s) || 'That can’t be done here any more.');
    const outcome = await run(bid, s, ok, p.chat);
    await finish('done', outcome);
    return { proposal: { ...p, status: 'done', result: outcome }, outcome };
  } catch (e: any) {
    await finish('failed', { error: e.message });
    throw e;
  }
}

/** Run the steps in order. A step that fails stops the rest; what already ran is said in the error. */
async function run(bid: number, s: Subject, steps: Step[], chat?: string): Promise<Outcome> {
  const out: Outcome = { receipts: [], text: '', closed: false, followups: [] };
  const title = s.kind === 'task' ? String(s.task.title) : String(s.item.sum?.headline || s.item.title);
  for (const st of steps) {
    try {
      if (st.do === 'save' || st.do === 'done') {
        if (s.kind !== 'task') throw new Error('Only a task can be answered or marked done.');
        const h = hooksOf(s.task);
        const said = st.do === 'save' ? await h!.save!(bid, s.task, st.answer) : h?.done ? await h.done(bid, s.task) : undefined;
        const note = said?.note || (st.do === 'save' ? `Answered: ${st.answer.slice(0, 200)}` : 'Done by you');
        await store.setTask(bid, String(s.task.id), 'done', note);
        out.receipts.push(st.do === 'save' ? `Saved · Your business` : `Done · ${title}`);
        out.text = said?.text || (st.do === 'save' ? 'Saved in Your business. Flash uses it from now on; anything that changes your site still comes to Ready for you for your OK.' : 'Marked done.');
        out.closed = true;
      } else if (st.do === 'approve') {
        if (s.kind !== 'item') throw new Error('Only an approval can be approved.');
        let n = 0;
        for (const id of s.ids) { const r = await store.moveItem(bid, id, 'approve'); if (r.item) { await afterMove(bid, r.item, 'approve'); n++; } }
        if (!n) throw new Error('It isn’t waiting for your OK any more.');
        out.receipts.push(`Approved · ${title}${n > 1 ? ` (${n} pages)` : ''}`);
        out.text = 'Approved. Flash takes it from here, and you can follow it in Activity.';
        out.closed = true;
      } else if (st.do === 'later') {
        const until = new Date(`${st.day}T09:00:00`);
        if (s.kind === 'task') {
          if (!(await store.setTaskLater(bid, String(s.task.id), until))) throw new Error('That task is gone.');
          out.text = `It leaves Ready for you and comes back by itself on **${dayName(st.day)}**. Changed your mind? Ready for you → Later → Bring back now.`;
        } else if (s.item.tool === 'social' && s.item.kind === 'post' && s.item.slot) {
          const slot = toolById('social')?.routes?.slot;
          if (!slot) throw new Error('Social posts isn’t on.');
          await slot(bid, { id: s.item.slot, day: st.day });
          out.text = `Moved the post to **${dayName(st.day)}** on the calendar. It still waits for your OK, so approve it any time before then.`;
        } else {
          for (const id of s.ids) await store.setItemLater(bid, id, until);
          out.text = s.item.kind === 'backlink_batch'
            ? `This batch comes back on **${dayName(st.day)}** as that day’s batch, and no new batch is planned until you’ve decided on it.`
            : `It leaves Ready for you and comes back by itself on **${dayName(st.day)}**. Changed your mind? Ready for you → Later → Bring back now.`;
        }
        out.receipts.push(`Moved to ${dayName(st.day)} · ${title}`);
        out.closed = true;
      } else if (st.do === 'discard') {
        if (!discardable(s)) throw new Error('This one can’t be discarded: FlashForward needs it. You can move it to another day.');
        if (s.kind === 'task') {
          await store.discardTask(bid, String(s.task.id), st.reason);
          // The Game plan task behind it is dropped too, so it isn't planned again.
          if (s.task.seoTask) await toolById('seo')?.routes?.taskStatus?.(bid, { id: s.task.seoTask, status: 'dropped' }).catch(() => {});
          out.text = 'Discarded. It’s in Ready for you → History → Discarded if you want it back.';
        } else if (st.reason) {
          const r = await feedbackItems(bid, s.item.id, { kind: 'discard', text: st.reason, also: s.ids, chat });
          out.followups.push(...r.followups);
          out.text = 'Discarded. Flash is looking into what you said and will update you here.';
        } else {
          for (const id of s.ids) { const r = await store.moveItem(bid, id, 'discard'); if (r.item) await afterMove(bid, r.item, 'discard'); }
          out.text = 'Discarded. It’s in Ready for you → History if you want it back.';
        }
        out.receipts.push(`Discarded · ${title}${st.reason ? ` (${st.reason})` : ''}`);
        out.closed = true;
      } else if (st.do === 'change') {
        if (s.kind === 'item') {
          const r = await feedbackItems(bid, s.item.id, { kind: 'edit', text: st.text, also: s.ids, chat });
          out.followups.push(...r.followups);
          out.text = 'On it. While I work it waits under With Flash; then it comes back to Ready for you for your OK: a new version, or this one with what I found if I think it’s right as it is.';
          out.closed = true;
        } else {
          if (askOf(s) === 'tell') throw new Error('This is a question for you: there’s nothing for Flash to change.');
          out.followups.push(await taskFollowUp(bid, s.task, 'change', st.text, chat));
          out.text = 'Got it. While I work it waits under With Flash; it comes back to Ready for you with what I changed, and I’ll write it here too.';
        }
        out.receipts.push('Flash is working on your changes');
      } else if (st.do === 'research') {
        out.followups.push(s.kind === 'task' ? await taskFollowUp(bid, s.task, 'research', st.text, chat) : await itemFollowUp(bid, s.item, 'research', st.text, chat, s.ids));
        out.receipts.push('Flash is looking into it');
        if (!out.text) out.text = s.kind === 'task'
          ? 'I’m looking into it now. It waits under With Flash meanwhile, then comes back to Ready for you with what I found (in Updates from Flash and here). Nothing changes without your OK.'
          : 'I’m looking into it now. It waits under With Flash meanwhile, then comes back to Ready for you with what I found written on it: a new version, or this one with my reasons. Nothing changes without your OK.';
      }
    } catch (e: any) {
      throw new Error(out.receipts.length ? `${e.message} (Already done: ${out.receipts.join('; ')}.)` : e.message);
    }
  }
  return out;
}

// ---------------------------------------------------------------- shared with the routes (src/server.ts)
/**
 * Ask for edits, or discard with a reason: the pages leave Ready for you with what the owner said, and (with words)
 * Flash works the comment as a follow-up. `also`: the other pages of the same task. `auto`: a page left out by
 * "Approve 4 pages", which needs no follow-up.
 */
export async function feedbackItems(bid: number, id: string, b: { kind: 'edit' | 'discard'; text?: string; next?: string; also?: string[]; auto?: boolean; chat?: string }) {
  const kind = b.kind === 'edit' ? 'edit' : 'discard';
  const next = kind === 'edit' ? 'redo' : (['redo', 'skip', 'later'].includes(String(b.next)) ? b.next as 'redo' | 'skip' | 'later' : 'skip');
  const text = String(b.text ?? '').trim().slice(0, 4000);
  if (kind === 'edit' && !text) throw Object.assign(new Error('Say what Flash should change.'), { code: 400 });
  const item = await store.getItem(bid, id);
  if (!item) throw Object.assign(new Error(`No item ${id}.`), { code: 404 });
  const tool = toolById(item.tool);
  const ids = [id, ...(Array.isArray(b.also) ? b.also.map(String).filter((x) => x && x !== id) : [])].slice(0, 40);
  const fb = { kind, text, next, at: new Date().toISOString() } as const;
  const moved: any[] = [];
  for (const x of ids) {
    const r = await store.moveItem(bid, x, 'discard');
    if (r.error) { if (x === id) throw Object.assign(new Error(r.error), { code: 409 }); continue; }
    await store.patchItem(bid, x, { feedback: fb });
    await decided(bid, { ...r.item!, title: `${r.item!.title}${text ? ` (why: ${text})` : ''}` }, kind === 'edit' ? 'edit' : 'discard');
    moved.push({ ...r.item!, feedback: fb });
  }
  const followups: Outcome['followups'] = [];
  if (text && !b.auto) {
    const fid = await startFollowUp(bid, { tool: item.tool, source: kind, comment: text, items: moved, via: { chat: b.chat, items: moved.map((m) => String(m.id)) } });
    followups.push({ id: fid, run: (await store.getFollowUp(bid, fid))?.run_id ?? null, source: kind });
    return { item: await store.getItem(bid, id), followups, message: kind === 'edit' ? 'Got it. Flash is working on what you said and will update you.' : 'Discarded. Flash is looking into what you said and will update you.' };
  }
  let message = kind === 'edit' ? 'Flash will redo it.' : 'Discarded.';
  for (const m of moved) try { if (tool?.feedback) message = await tool.feedback(bid, m, fb); } catch (e: any) { message = `Discarded, but Flash couldn’t plan what’s next: ${e.message}`; }
  return { item: await store.getItem(bid, id), followups, message };
}

/** Research on a task, or changes to it: Flash works it as a follow-up. A question for the owner has nothing to change. */
export async function taskFollowUp(bid: number, t: any, source: 'research' | 'change', text: string, chat?: string) {
  if (source === 'change' && askOf({ kind: 'task', task: t }) === 'tell') {
    throw Object.assign(new Error('This task is a question for you: answer it in the chat, and Flash saves it once you say yes. There’s nothing for Flash to change.'), { code: 400 });
  }
  let tool = String(t.tool || (String(t.flow ?? '').startsWith('seo') ? 'seo' : 'core'));
  if (!toolById(tool)) tool = 'core';
  let items: any[] = [];
  if (t.item) { const it = await store.getItem(bid, String(t.item)); if (it) items = [it]; }
  // Flash asked the owner something last time: this is their answer, in the same thread (app 1.5.0).
  const prev = await askedLast(bid, t.with_flash);
  const fid = await startFollowUp(bid, { tool, source: prev ? 'answer' : source, comment: text, items, heading: String(t.title ?? ''), parent_id: prev?.id,
    ref: t.seoTask ? { seoTask: Number(t.seoTask) } : undefined, via: { chat, task: String(t.id) } });
  await store.patchTask(bid, String(t.id), { with_flash: fid, flash_note: null });
  return { id: fid, run: (await store.getFollowUp(bid, fid))?.run_id ?? null, source };
}
/** The follow-up Flash last did on this task or approval, when it ended with a question for the owner. */
async function askedLast(bid: number, fid: unknown) {
  if (!fid) return null;
  const f = await store.getFollowUp(bid, Number(fid));
  return f && f.status === 'done' && !f.undone_at && f.result?.question?.q ? f : null;
}
/** Research on an approval: Flash looks into it as a follow-up; the approval waits under With Flash meanwhile. */
export async function itemFollowUp(bid: number, it: any, source: 'research', text: string, chat?: string, ids: string[] = [String(it.id)]) {
  const prev = await askedLast(bid, it.with_flash);
  const fid = await startFollowUp(bid, { tool: it.tool, source: prev ? 'answer' : source, comment: text, items: [it], parent_id: prev?.id, via: { chat, items: ids } });
  // With Flash (app 1.5.0): out of Ready for you while Flash looks into it.
  for (const id of ids) await store.patchItem(bid, id, { with_flash: fid, flash_note: null });
  return { id: fid, run: (await store.getFollowUp(bid, fid))?.run_id ?? null, source };
}
