// Ready for you, from a chat (app 1.4.0). The owner types; Flash reads it and proposes what to do about the task or the
// approval the chat is about (a PROPOSE line, frontend/lib/ready-kinds.ts). The proposal is kept here, and nothing runs
// before the owner says yes (owner's call, 2026-12-09). Then this runs it, through the paths that already exist:
//   save      the module's own save (SEO & AEO: answerTask / answerTrust), then the task is done
//   done      the module's own "done" (or just done), then the task is done
//   check     a task the owner does (app 1.6.0): the module's check (the same as the task's button); it closes the task
//             if it passes, or says what's left. A check that is a job puts the task under With Flash until it ends
//   approve   the approval's pages are approved, and delivered by their tool
//   change    an approval: a new version (an edit with the owner's words). A task: Flash works it as a follow-up
//   research  Flash looks into it as a follow-up and reports back in the same chat
//   later     out of Ready for you until that day (a post moves to that day on the calendar)
//   discard   with the owner's reason, kept; essentials can't be discarded; the module's part too (app 1.7.0)
// And one the server offers itself (app 1.7.0): after a follow-up, what Flash would also do (skip a day, save a fact…)
// waits as a proposal about that follow-up, and runs only on yes (src/followup.ts applyOffer).
// One open proposal per chat: a newer one replaces it, and only the latest can run.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { q } from './db.ts';
import * as store from './store.ts';
import { afterMove, decided } from './approvals.ts';
import { applyOffer, declineOffer, startFollowUp, type FollowUpVia } from './followup.ts';
import { READY, toolById } from './tools/index.ts';
import type { ReadyHooks, ReadyCheck, ReadyRun, ReadyVerdict } from './ready-hooks.ts';
import { allowedSteps, askOf, checkSteps, dayName, droppedNote, discardable, type Proposal, type Step, type StepKind, type Subject } from '../frontend/lib/ready-kinds.ts';

export type SubjectRef = { kind: 'task'; id: string } | { kind: 'item'; id: string; ids: string[] } | { kind: 'followup'; id: number };

/** The core's own task flows (app 1.6.0). "<step> keeps failing" and the sign-in tasks (the agent CLI, Google in
 *  FlashForward's Chrome): the check is the step that failed, run again now, the same as Try again. The task closes only
 *  if it works. */
const CORE_READY: Record<string, ReadyHooks> = {
  retry_step: {
    strict: true,
    async check(bid, t) {
      if (!t.step) throw new Error('This task doesn’t say what to try again.');
      const { startNow } = await import('./heartbeat.ts');
      return { run: await startNow(bid, String(t.tool || 'core'), String(t.step), (t.input as Record<string, unknown>) ?? {}, 'You said it’s sorted: trying again') };
    },
  },
  // The Chrome tasks (app 1.12.0, src/chrome-tasks.ts): "it's done" is the live Chrome check, a job (core.chrome_check).
  // Strict: it closes only when Chrome really works for Flash.
  chrome: {
    strict: true,
    hint: () => ({ check: 'run the Chrome check now (about a minute): Flash opens a test page in Chrome, types and clicks. The task closes only if it works.' }),
    async check(bid) {
      const { startNow } = await import('./heartbeat.ts');
      return { run: await startNow(bid, 'core', 'chrome_check', {}, 'You pressed Check Chrome'),
        saw: 'I’m checking Chrome now: I open a test page, type and click (about a minute). If it works, the task closes by itself.' };
    },
  },
  // "Find your competitors" (app 1.7.0): competitors the owner names are added once they say yes; "done" keeps Flash's
  // list. The task stays open while they add, so they can keep reviewing.
  competitors: {
    hint: () => ({
      saveLabel: 'Add to your competitors',
      save: 'add competitors that are NOT on the list yet, only the new ones they name ("answer": each one as a name, a website or an @handle, separated by commas); the task stays open so they can keep reviewing. To remove one, they press × on the list in this chat.',
      done: 'keep the list as it is now (everything they didn’t remove) and close the task. Keeping the list needs only this step, never a save.',
    }),
    async save(bid, _t, answer) {
      const added: string[] = [];
      for (const raw of String(answer).split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean).slice(0, 12)) {
        const r = rivalOf(raw);
        if (r && (await store.addCompetitor(bid, r, 'added'))) added.push(r.name);
      }
      if (!added.length) return { open: true, receipt: 'Competitors · nothing new', text: 'They’re already on the list, so nothing changed.' };
      return { open: true, receipt: `Competitors · added ${added.join(', ')}`, text: `Added **${added.join(', ')}**. Anything else to add or remove? When the list looks right, tap **Done** or tell me.` };
    },
    async done(bid) {
      await store.keepFound(bid);
      const n = (await store.listCompetitors(bid)).filter((r) => r.status !== 'dropped').length;
      return { note: `${n} competitor${n === 1 ? '' : 's'}.`, text: `Saved **${n} competitor${n === 1 ? '' : 's'}**. Flash studies what they post and what works for them, and learns from it without copying.` };
    },
  },
  // "Connect …" (app 1.7.0): "it's done" checks whether it's connected now (free, at once). Needed ones are strict.
  connect: {
    strict: (t) => !t.optional,
    hint: () => ({ check: 'see whether it is connected now (free, at once). The key goes only in the box on the card in this chat, never in the chat itself.' }),
    async check(bid, t) {
      const { isOn, completeSetup, connectorById } = await import('./connectors.ts');
      const ids: string[] = Array.isArray(t.conns) ? t.conns.map(String) : [];
      const names = ids.map((id) => connectorById(id)?.name ?? id).join(' or ');
      if (ids.length && (await isOn(bid, ids))) {
        await completeSetup(bid);
        const [c] = await q(`SELECT id, account FROM connectors WHERE business_id = $1 AND id = ANY($2) AND status = 'on' LIMIT 1`, [bid, ids]);
        return { ok: true, saw: `${connectorById(c?.id)?.name ?? names} is connected${c?.account ? ` (${c.account})` : ''}.` };
      }
      return { ok: false, saw: `${names || 'It'} isn’t connected yet.`, next: 'Put the key (or your handle) in the box on the card in this chat, never in the chat itself: it’s checked as soon as you do.' };
    },
  },
};
/** A competitor from what the owner typed: an @handle, a website, or a name. */
function rivalOf(raw: string): { name: string; site?: string; instagram?: string } | null {
  const s = raw.replace(/^(add|and)\s+/i, '').trim().slice(0, 120);
  if (!s) return null;
  if (/^@[\w.]+$/.test(s)) return { name: s.slice(1), instagram: s.slice(1) };
  if (/^(https?:\/\/)?[\w-]+(\.[\w-]+)+(\/\S*)?$/i.test(s)) {
    const host = s.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/.*$/, '').toLowerCase();
    return { name: host.split('.')[0].replace(/^\w/, (c) => c.toUpperCase()), site: host };
  }
  return { name: s.slice(0, 80) };
}
/** Strict: closes only when its check passes (a hook can say so per task). */
const strictOf = (t: any) => { const s = hooksOf(t)?.strict; return typeof s === 'function' ? !!s(t) : !!s; };

/** The module hooks for a task's flow, if its tool has them (or the core's own). */
export const hooksOf = (task: any): ReadyHooks | undefined => READY[String(task?.tool ?? '')]?.[String(task?.flow ?? '')]
  ?? (String(task?.flow ?? '').startsWith('seo_') ? READY.seo?.[String(task.flow)] : undefined)
  ?? CORE_READY[String(task?.flow ?? '')];

/** What a task's module lets the owner finish from a chat: a question it can save, a task it can mark done or check. A
 *  task without a flow is the core's own, and "done" just closes it. */
export function capsOf(task: any) {
  const h = hooksOf(task);
  return { save: !!h?.save, done: !!h?.done || !task?.flow, check: !!h?.check, strict: strictOf(task) };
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
const refOf = (s: Subject): { kind: 'task'; id: string } | { kind: 'item'; id: string; ids: string[] } => (s.kind === 'task' ? { kind: 'task', id: String(s.task.id) } : { kind: 'item', id: String(s.item.id), ids: s.ids });
export const allowedFor = (s: Subject): StepKind[] => allowedSteps(s, s.kind === 'task' ? capsOf(s.task) : {});

const rowOut = (r: any) => r && ({ id: Number(r.id), chat: r.chat, subject: r.subject, say: r.say, steps: r.steps, status: r.status, result: r.result ?? null });

/**
 * Keep what Flash proposed (or a shortcut the owner pressed), with only the steps this item allows. Replaces the open
 * proposal in the same chat. Returns null when no step is left, with what Flash should say about the rest.
 */
export async function propose(bid: number, chat: string, s: Subject, p: Proposal): Promise<{ proposal: any | null; note: string }> {
  const { ok: checked, dropped } = checkSteps(p.steps, allowedFor(s));
  const note = droppedNote(dropped, s);
  // How a save reads on the card for this task (its module's hint): "Add to your competitors: …" (app 1.7.0).
  const label = s.kind === 'task' ? hooksOf(s.task)?.hint?.(s.task)?.saveLabel : undefined;
  const ok = label ? checked.map((st) => (st.do === 'save' ? { ...st, label } : st)) : checked;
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
  if (r) {
    if (r.subject?.kind === 'followup') await declineOffer(bid, Number(r.subject.id)).catch(() => {});
    return rowOut(r);
  }
  const p = await getProposal(bid, id);
  if (!p) throw new Error('No such proposal.');
  return p; // already decided: nothing to do
}

export type Outcome = { receipts: string[]; text: string; closed: boolean; followups: { id: number; run: number | null; source: string }[]; checking?: number };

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
    // What Flash offered to do after a follow-up (app 1.7.0): runs once, here or from the update in Ready for you.
    if (ref.kind === 'followup') {
      const outcome = await applyOffer(bid, Number(ref.id));
      await finish('done', outcome);
      return { proposal: { ...p, status: 'done', result: outcome }, outcome };
    }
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
        // A save that leaves it open (one detail of several, a job that closes it once it works): app 1.7.0.
        if (!said?.open) await store.setTask(bid, String(s.task.id), 'done', note);
        out.receipts.push(said?.receipt || (st.do === 'save' ? `Saved · Your business` : `Done · ${title}`));
        out.text = said?.text || (st.do === 'save' ? 'Saved in Your business. Flash uses it from now on; anything that changes your site still comes to Ready for you for your OK.' : 'Marked done.');
        out.closed = !said?.open;
      } else if (st.do === 'check') {
        if (s.kind !== 'task') throw new Error('Only a task can be checked.');
        const r = await checkTask(bid, s.task, chat, st.note);
        out.receipts.push(...r.receipts); out.text = r.text; out.closed = r.closed;
        if (r.run) out.checking = r.run;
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
          await hooksOf(s.task)?.discard?.(bid, s.task, st.reason); // the module's part first: a directory is skipped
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

// ---------------------------------------------------------------- checking a task the owner does (app 1.6.0)
const nowIso = () => new Date().toISOString();
const clock = () => new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

/** The owner said it's done (and said yes), or pressed the task's button: run its check. Closes the task if it passes;
 *  a check that is a job leaves it under With Flash until settleChecks() reads the job. */
export async function checkTask(bid: number, t: any, chat?: string, note?: string): Promise<{ receipts: string[]; text: string; closed: boolean; run?: number }> {
  const h = hooksOf(t);
  if (!h?.check) throw new Error('This task has no check: tell Flash it’s done instead.');
  const title = String(t.title ?? '');
  const res: ReadyCheck = await h.check(bid, t, note ? String(note).slice(0, 1000) : undefined);
  if ('run' in res) {
    await store.patchTask(bid, String(t.id), { checking: { run: res.run, chat: chat || t.chat || '', at: nowIso() }, flash_note: null });
    return { receipts: [`Checking · ${title}`], run: res.run, closed: false,
      text: res.saw || 'I’m trying it again now. It waits under With Flash meanwhile, and I’ll write here what happens. If it works, the task closes by itself.' };
  }
  const v = await verdict(bid, t, res);
  return { receipts: [v.closed ? `Checked · done` : `Checked · not yet`], text: v.text, closed: v.closed };
}

/** Apply what a check found: close the task (done, or done to be confirmed), or keep it open with what's left. */
async function verdict(bid: number, t: any, v: ReadyVerdict): Promise<{ closed: boolean; text: string }> {
  const id = String(t.id);
  const cur: any = (await store.listTasks(bid)).find((x: any) => x.id === id);
  const strict = strictOf(t);
  if ('later' in v) {
    if (cur && cur.status !== 'done') await store.setTask(bid, id, 'done', `Done; Flash confirms it later: ${v.saw}`.slice(0, 300));
    await store.patchTask(bid, id, { flash_note: { at: nowIso(), ok: true, check: true, later: true, saw: v.saw } });
    return { closed: true, text: `${v.saw}\n\nI’ve closed it as done. I’ll confirm it when I can see it, and bring it back if it isn’t.` };
  }
  if (v.ok) {
    if (cur && cur.status !== 'done') await store.setTask(bid, id, 'done', `Checked by Flash: ${v.saw}`.slice(0, 300));
    await store.patchTask(bid, id, { flash_note: { at: nowIso(), ok: true, check: true, saw: v.saw } });
    return { closed: true, text: `It works: ${v.saw}\n\nThe task is closed.` };
  }
  await store.patchTask(bid, id, { flash_note: { at: nowIso(), ok: false, check: true, saw: v.saw, next: v.next ?? '' } });
  return { closed: false, text: `Not yet: ${v.saw}${v.next ? `\n\n**What’s left:** ${v.next}` : ''}\n\n${strict
    ? 'The task stays open: FlashForward needs this to work. Tell me when you’ve sorted it and I’ll check again, or move it to another day.'
    : 'The task stays open. Tell me when you’ve sorted it and I’ll check again. If you know it’s done anyway, tell me to close it.'}` };
}

/** Checks that were a job and have ended: write what they found on the task and in its chat. Called whenever the
 *  dashboard loads its state and from the core's plan (so it happens with no tab open too). Each check settles once. */
export async function settleChecks(bid: number) {
  const tasks = (await store.listTasks(bid)).filter((t: any) => t.checking?.run);
  for (const t of tasks as any[]) {
    const runId = Number(t.checking.run);
    const [run] = await q(`SELECT id, status, error, summary, output FROM runs WHERE id = $1`, [runId]);
    if (run && ['queued', 'running'].includes(run.status)) continue;
    // Claimed once: two tabs (or a tab and the plan) never write the same result twice.
    const [claimed] = await q(`UPDATE tasks SET payload = payload - 'checking' WHERE business_id = $1 AND id = $2 AND (payload->'checking'->>'run')::bigint = $3 RETURNING id`, [bid, t.id, runId]);
    if (!claimed) continue;
    const r: ReadyRun = run ? { id: Number(run.id), status: run.status, error: run.error, summary: run.summary, output: run.output } : { id: runId, status: 'failed', error: 'The check’s job is gone.', summary: null, output: null };
    const h = hooksOf(t);
    let v: ReadyVerdict;
    try { v = h?.settle ? await h.settle(bid, t, r) : defaultSettle(r); } catch (e: any) { v = { ok: false, saw: `I couldn’t read what the check found: ${e.message}` }; }
    const out = await verdict(bid, t, v);
    const chat = String(t.checking.chat || t.chat || '') || (await store.taskChat(bid, String(t.id))) || '';
    if (chat) await store.appendChatMsg(bid, chat, { srv: `check-${runId}`, from: 'flash', time: clock(), text: `**I’ve checked “${String(t.title ?? '').slice(0, 120)}”.**\n\n${out.text}` });
  }
}
function defaultSettle(r: ReadyRun): ReadyVerdict {
  if (r.status === 'done') return { ok: true, saw: r.summary || 'it ran without a problem.' };
  if (r.status === 'skipped') return { ok: false, saw: 'the check was stopped before it finished.' };
  return { ok: false, saw: String(r.error || 'it failed without saying why.').slice(0, 600) };
}
