// Permits: Claude Code asks before it changes anything, and the owner answers in FlashForward, not in a terminal.
//
//   1. A Flash run that may change things starts Claude Code with `--permission-prompt-tool` pointing at our MCP helper
//      (src/permit-mcp.ts) and a scope (which chat or run the owner sees it in). Claude Code's own rules decide what
//      needs asking: reading is allowed up front, anything else asks.
//   2. The helper calls POST /api/permit (local only, with a per-process token) and waits.
//   3. Here: the request is stored, shown to whoever watches that scope (the chat's open stream draws an Allow / Deny
//      card), and the call waits for the owner's answer: POST /api/b/<id>/permits/<permit>.
//   4. The answer goes back to Claude Code ("allow" runs it unchanged; "deny" carries the reason). No answer within
//      WAIT_MIN minutes, or the chat closed, counts as deny: nothing runs unattended.
// Only the owner's click (or a "yes" in the chat turned into that click by the dashboard) decides. Text Claude reads
// in files or pages can't: Claude can only ask.
import { randomBytes } from 'node:crypto';
import { q } from './db.ts';

export const PERMIT_TOKEN = randomBytes(24).toString('hex');
const WAIT_MIN = 10;

export type Permit = { id: number; scope: string; tool: string; input: any; status: string; note: string; created_at: string; decided_at: string | null };
type Watch = (p: Permit) => void;

const waiting = new Map<number, (r: { allow: boolean; note: string }) => void>();
const watchers = new Map<string, Set<Watch>>();

/** Watch a scope ('chat:<id>'): new permits and their answers are passed to fn. Returns the unwatch. */
export function watchPermits(bid: number, scope: string, fn: Watch) {
  const k = `${bid}:${scope}`;
  if (!watchers.has(k)) watchers.set(k, new Set());
  watchers.get(k)!.add(fn);
  return () => { watchers.get(k)?.delete(fn); if (!watchers.get(k)?.size) watchers.delete(k); };
}
const tell = (bid: number, p: Permit) => { for (const fn of watchers.get(`${bid}:${p.scope}`) ?? []) try { fn(p); } catch { /* a closed stream */ } };

/** Claude Code wants to use a tool: store it, show it, wait for the owner. */
export async function askPermit(bid: number, scope: string, tool: string, input: unknown, brain = 'claude'): Promise<{ allow: boolean; note: string }> {
  const [p] = await q(`INSERT INTO permits (business_id, scope, brain, tool, input) VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [bid, scope, brain, tool.slice(0, 120), JSON.stringify(input ?? {})]);
  // Nobody is watching (the chat was closed): deny at once rather than wait for an answer that can't come.
  if (!watchers.get(`${bid}:${scope}`)?.size) { await settle(bid, p.id, 'expired', 'Nobody was there to answer.'); return { allow: false, note: 'The owner wasn’t there to answer, so it wasn’t run.' }; }
  tell(bid, p);
  return await new Promise((resolve) => {
    const timer = setTimeout(async () => {
      waiting.delete(p.id);
      await settle(bid, p.id, 'expired', '');
      resolve({ allow: false, note: `No answer within ${WAIT_MIN} minutes, so it wasn’t run.` });
    }, WAIT_MIN * 60_000);
    waiting.set(p.id, (r) => { clearTimeout(timer); waiting.delete(p.id); resolve(r); });
  });
}

async function settle(bid: number, id: number, status: string, note: string) {
  const [p] = await q(`UPDATE permits SET status = $3, note = $4, decided_at = now() WHERE business_id = $1 AND id = $2 AND status = 'waiting' RETURNING *`, [bid, id, status, note]);
  if (p) tell(bid, p);
  return p as Permit | undefined;
}

/** The owner answered. */
export async function answerPermit(bid: number, id: number, allow: boolean, note = '') {
  const p = await settle(bid, id, allow ? 'allowed' : 'denied', note.slice(0, 500));
  if (!p) return { error: 'That request was already answered or has expired.' };
  waiting.get(id)?.({ allow, note: p.note });
  return { permit: p };
}

/** A scope closed (the chat's stream ended): anything still waiting there is denied. */
export async function closeScope(bid: number, scope: string) {
  const rows = await q(`SELECT id FROM permits WHERE business_id = $1 AND scope = $2 AND status = 'waiting'`, [bid, scope]);
  for (const r of rows) { const p = await settle(bid, r.id, 'expired', ''); if (p) waiting.get(r.id)?.({ allow: false, note: 'The chat closed before the owner answered.' }); }
}
