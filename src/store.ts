// Reading and changing FlashForward's data. The API, the CLI and the tools all go through here,
// so a rule (like "only ready items can be approved") lives in one place.
//
// Almost everything belongs to a business (`bid`). The server remembers which business is open
// (`current`), so the dashboard and the CLI work on the same one.
import { randomBytes } from 'node:crypto';
import { q, tx } from './db.ts';
import { agentLimit } from './agents.ts';
import { APP_VERSION, moduleVersion } from './version.ts';
import { removeFolder, listDocs } from './files.ts';
import { capture, describeBusiness } from './telemetry.ts';

export const SECTIONS = ['about', 'sell', 'buyers', 'voice', 'proof', 'must', 'never', 'channels', 'competitors'] as const;
const SECTION_NAMES: Record<string, string> = {
  about: 'What you do', sell: 'What you sell', buyers: 'Who buys', voice: 'How you sound',
  proof: 'Proof and stories', must: 'Must include', never: 'Never say', channels: 'Where to find you', competitors: 'Competitors',
};
const SECTION_HINTS: Record<string, string> = {
  about: 'Who you are, in a few lines', sell: 'Products, prices and offers', buyers: 'Your customers and what they worry about',
  voice: 'Flash writes like this everywhere', proof: 'What makes people trust you', must: 'Include these facts when relevant in marketing', never: 'Keep these facts and claims out of marketing',
  channels: 'Socials, marketplaces and contact', competitors: 'Who buyers compare you with',
};

export type ItemStatus = 'ready' | 'approved' | 'scheduled' | 'posted' | 'failed' | 'discarded';
export type Item = { id: string; tool: string; kind: string; title: string; status: ItemStatus; [k: string]: unknown };

const DONE = ['approved', 'scheduled', 'posted', 'failed'];
/** A short random id for items, tasks and chats, e.g. "k3f9x2ma". */
export const newId = (prefix = '') => prefix + randomBytes(6).toString('base64url').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8);

function toItem(r: any): Item {
  return { ...r.payload, id: r.id, tool: r.tool, kind: r.kind, title: r.title, status: r.status, error: r.error || undefined, at: r.decided_at ?? undefined,
    run_at: r.run_at ?? undefined, done_at: r.done_at ?? undefined, created_at: r.created_at, later: r.later ?? undefined,
    made_with: r.app_version ? { app: r.app_version, module: r.module_version } : undefined };
}

export const sectionName = (id: string) => SECTION_NAMES[id] ?? id;

// ---------------------------------------------------------------- shared settings (quiet hours, open business)
export async function getSettings(): Promise<Record<string, any>> {
  const rows = await q('SELECT key, value FROM settings');
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}
export async function setSetting(key: string, value: unknown) {
  await q(`INSERT INTO settings (key, value) VALUES ($1, $2)
           ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [key, JSON.stringify(value)]);
}

// ---------------------------------------------------------------- businesses
export type Business = { id: number; name: string; site: string; line: string; settings: Record<string, any>; waiting?: number };

export const hostOf = (url: string) => url.trim().replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/[/?#].*$/, '').toLowerCase();

/** Every business, with how many things wait for you in each (for the switcher). */
export async function listBusinesses(): Promise<Business[]> {
  return q(`SELECT b.id, b.name, b.site, b.line, b.settings,
              (SELECT count(*)::int FROM items i WHERE i.business_id = b.id AND i.status = 'ready'
                 AND (i.later IS NULL OR i.later <= now())
                 AND coalesce(b.settings->'tools'->>i.tool, 'true') <> 'false')
            + (SELECT count(*)::int FROM tasks t WHERE t.business_id = b.id AND t.status <> 'done'
                 AND (t.later IS NULL OR t.later <= now())
                 AND coalesce(b.settings->'tools'->>(coalesce(nullif(t.payload->>'tool', ''), CASE WHEN t.payload->>'flow' IN ('profile', 'competitors') THEN 'business' WHEN t.payload->>'flow' LIKE 'seo%' THEN 'seo' ELSE 'core' END)), 'true') <> 'false') AS waiting
            FROM businesses b ORDER BY b.created_at, b.id`);
}
export async function getBusinessRow(bid: number): Promise<Business | null> {
  const [b] = await q('SELECT id, name, site, line, settings FROM businesses WHERE id = $1', [bid]);
  return b ?? null;
}

/** The open business: the one you last picked, else the first. Null when there are none yet. */
export async function current(): Promise<number | null> {
  const [r] = await q(`SELECT coalesce(
      (SELECT b.id FROM businesses b, settings s WHERE s.key = 'current_business' AND b.id = (s.value #>> '{}')::bigint),
      (SELECT min(id) FROM businesses)) AS id`);
  return r?.id ?? null;
}
export async function setCurrent(bid: number) {
  if (!(await getBusinessRow(bid))) throw new Error(`No business ${bid}.`);
  await setSetting('current_business', bid);
}

/**
 * Add a business and open it. It starts empty, with one Flash task: "Create your business profile"
 * (Flash asks for the website, reads it with the connected agent and asks about the gaps). Finding competitors
 * follows once the profile exists.
 */
/** A new business with its first Flash task. `settings` (app 1.16.2): what the owner chose while adding it (modules, level). */
export async function addBusiness(name: string, site = '', settings: Record<string, unknown> = {}): Promise<Business> {
  const n = name.trim().slice(0, 80);
  if (!n) throw new Error('Give the business a name.');
  const host = hostOf(site);
  const b = await tx(async (c) => {
    const { rows: [row] } = await c.query(
      'INSERT INTO businesses (name, site, settings) VALUES ($1, $2, $3) RETURNING id, name, site, line, settings', [n, host, JSON.stringify(settings)]);
    await c.query(`INSERT INTO tasks (id, business_id, kind, title, payload) VALUES ($1, $2, 'answer', 'Create your business profile', $3)`, [
      newId('t'), row.id, JSON.stringify({
        flow: 'profile', tool: 'business', mins: 5,
        sub: 'Flash reads your website, fills in what it finds, then asks you about the gaps.',
        unblocks: 'Every post and page fix is written from it',
      }),
    ]);
    await c.query(`INSERT INTO settings (key, value) VALUES ('current_business', $1)
                   ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [JSON.stringify(row.id)]);
    return row;
  });
  void capture('business_added', { has_website: !!host }, Number(b.id)).then(() => describeBusiness(Number(b.id)));
  return b;
}
export async function updateBusiness(bid: number, f: { name?: string; site?: string; line?: string }) {
  await q(`UPDATE businesses SET name = coalesce($2, name), site = coalesce($3, site), line = coalesce($4, line), updated_at = now() WHERE id = $1`,
    [bid, f.name?.trim() || null, f.site ? hostOf(f.site) : null, f.line ?? null]);
}
/** Merge into the business's settings (level, paused, ask, tools). */
export async function setBizSettings(bid: number, patch: Record<string, unknown>) {
  await q(`UPDATE businesses SET settings = settings || $2::jsonb, updated_at = now() WHERE id = $1`, [bid, JSON.stringify(patch)]);
}
/** Delete a business and everything that belongs to it. */
export async function removeBusiness(bid: number) {
  const [r] = await q('DELETE FROM businesses WHERE id = $1 RETURNING id', [bid]);
  if (r) removeFolder(bid);
  return !!r;
}

// ---------------------------------------------------------------- Ready for you: approvals
export async function listItems(bid: number, status?: ItemStatus | 'history'): Promise<Item[]> {
  const rows = status === 'history'
    ? await q(`SELECT * FROM items WHERE business_id = $1 AND status <> 'ready' ORDER BY decided_at DESC NULLS LAST`, [bid])
    : status
      ? await q(`SELECT * FROM items WHERE business_id = $1 AND status = $2 ORDER BY created_at, id`, [bid, status])
      : await q(`SELECT * FROM items WHERE business_id = $1 ORDER BY created_at, id`, [bid]);
  return rows.map(toItem);
}
export async function getItem(bid: number, id: string): Promise<Item | null> {
  const [r] = await q('SELECT * FROM items WHERE business_id = $1 AND id = $2', [bid, id]);
  return r ? toItem(r) : null;
}

/** Add a new item to Ready for you, or update the text of one that is still waiting. */
export async function putItem(bid: number, item: Partial<Item> & { id?: string; tool: string; kind: string }): Promise<string> {
  const { id = newId('r'), tool, kind, title = '', status: _s, error: _e, at: _a, made_with: _m, ...payload } = item as any;
  // The versions that made it (src/version.ts), so a wrong post or fix can be traced to the code that wrote it.
  const [r] = await q(`INSERT INTO items (id, business_id, tool, kind, title, payload, app_version, module_version) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, payload = EXCLUDED.payload, updated_at = now(),
             app_version = EXCLUDED.app_version, module_version = EXCLUDED.module_version
           WHERE items.status = 'ready' AND items.business_id = EXCLUDED.business_id
           RETURNING (xmax = 0) AS created`, [id, bid, tool, kind, title, JSON.stringify(payload), APP_VERSION, moduleVersion(tool)]);
  // A new piece of work (not a redraft of the same one): what sort it is (a post's style, format, purpose), never what it says.
  const word = (k: string) => (typeof payload[k] === 'string' ? payload[k].slice(0, 40) : undefined);
  if (r?.created) void capture('item_created', { tool, kind, style: word('style'), format: word('format'), purpose: word('purpose') }, bid);
  return id;
}

const MOVES: Record<string, { from: ItemStatus[]; to: ItemStatus }> = {
  approve: { from: ['ready'], to: 'approved' },
  discard: { from: ['ready'], to: 'discarded' },
  unapprove: { from: ['approved', 'scheduled', 'failed'], to: 'ready' },
  restore: { from: ['discarded'], to: 'ready' },
  // You posted it yourself (Social posts hands you the pictures and the caption).
  posted: { from: ['approved', 'scheduled', 'failed'], to: 'posted' },
};

/** approve | discard | unapprove | restore. Returns the item, or an error when the move isn't allowed. */
export async function moveItem(bid: number, id: string, action: string): Promise<{ item?: Item; error?: string }> {
  const m = MOVES[action];
  if (!m) return { error: `Unknown action: ${action}` };
  const [r] = await q(`UPDATE items SET status = $3, decided_at = CASE WHEN $3 = 'ready' THEN NULL ELSE now() END, updated_at = now(), later = NULL
                       WHERE business_id = $1 AND id = $2 AND status = ANY($4) RETURNING *`, [bid, id, m.to, m.from]);
  if (r) return { item: toItem(r) };
  const cur = await getItem(bid, id);
  if (!cur) return { error: `No item ${id}.` };
  return { error: cur.status === m.to ? `It's already ${cur.status}.` : `It's ${cur.status}, so that can't be done now.` };
}

/** Merge into an item's payload whatever its status (a delivery step keeps its progress here, like Instagram ids). */
export async function patchItem(bid: number, id: string, patch: Record<string, unknown>) {
  await q(`UPDATE items SET payload = payload || $3::jsonb, updated_at = now() WHERE business_id = $1 AND id = $2`, [bid, id, JSON.stringify(patch)]);
}
/**
 * Delivery after approval: approved → scheduled (to go out at `at`), scheduled → posted / failed / approved (missed).
 * Only these moves; returns false when the item isn't where the move starts (you took it back, say).
 */
export async function deliver(bid: number, id: string, to: 'approved' | 'scheduled' | 'posted' | 'failed', f: { at?: Date; error?: string } = {}) {
  const from = to === 'scheduled' ? ['approved', 'failed', 'scheduled'] : ['scheduled'];
  const [r] = await q(`UPDATE items SET status = $3, run_at = CASE WHEN $3 = 'scheduled' THEN coalesce($5::timestamptz, now()) WHEN $3 = 'approved' THEN NULL ELSE run_at END,
                         done_at = CASE WHEN $3 = 'posted' THEN now() ELSE done_at END, error = $6, updated_at = now()
                       WHERE business_id = $1 AND id = $2 AND status = ANY($4) RETURNING id`,
  [bid, id, to, from, f.at?.toISOString() ?? null, f.error ?? '']);
  if (r && (to === 'posted' || to === 'failed')) void capture(to === 'posted' ? 'item_posted' : 'item_post_failed', {}, bid);
  return !!r;
}

// ---------------------------------------------------------------- Ready for you: Flash tasks
/** Which module/tool a task belongs to (older rows without `tool` fall back from their `flow`). */
export function taskTool(t: any): string {
  if (t?.tool) return String(t.tool);
  if (t?.flow === 'profile' || t?.flow === 'competitors') return 'business';
  if (String(t?.flow ?? '').startsWith('seo')) return 'seo';
  return 'core';
}
/** Whether a module/tool is switched on for this business (core/business tools are always on). */
export const toolOn = (b: { settings?: Record<string, any> } | null | undefined, id?: string) => !id || b?.settings?.tools?.[id] !== false;

export async function listTasks(bid: number) {
  const rows = await q('SELECT * FROM tasks WHERE business_id = $1 ORDER BY position, created_at', [bid]);
  return rows.map((r) => {
    const t = { ...r.payload, id: r.id, kind: r.kind, title: r.title, status: r.status, note: r.note,
      later: r.later ?? undefined, discarded_at: r.discarded_at ?? undefined };
    return { ...t, tool: taskTool(t) };
  });
}
export async function putTask(bid: number, t: { id?: string; kind: string; title: string; position?: number; [k: string]: unknown }) {
  const { id = newId('t'), kind, title, position = 0, status: _s, note: _n, ...payload } = t as any;
  await q(`INSERT INTO tasks (id, business_id, kind, title, position, payload) VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (id) DO UPDATE SET kind = EXCLUDED.kind, title = EXCLUDED.title,
             -- which time this task is (setTask): kept when a module writes the task again
             payload = EXCLUDED.payload || jsonb_strip_nulls(jsonb_build_object('round', tasks.payload->'round', 'back_at', tasks.payload->'back_at', 'closed_at', tasks.payload->'closed_at'))
           WHERE tasks.business_id = EXCLUDED.business_id`,
  [id, bid, kind, title, position, JSON.stringify(payload)]);
  return id;
}
/** Merge into a task's payload (where a Flash task keeps its place: phase, questions, run). */
export async function patchTask(bid: number, id: string, patch: Record<string, unknown>) {
  const [r] = await q(`UPDATE tasks SET payload = payload || $3::jsonb WHERE business_id = $1 AND id = $2 RETURNING id`, [bid, id, JSON.stringify(patch)]);
  return !!r;
}
export async function findTask(bid: number, flow: string) {
  const [r] = await q(`SELECT id, status, payload FROM tasks WHERE business_id = $1 AND payload->>'flow' = $2 ORDER BY created_at LIMIT 1`, [bid, flow]);
  return r ?? null;
}
/**
 * Open again (the owner brought it back, or its module raised it again): no longer discarded.
 * A finished task its module raises again (a new robot check, Chrome broke again) is a new time of it (app 1.15.1):
 * `round` goes up, with when it came back and when it was closed, so the dashboard starts a new chat for it instead of
 * continuing the finished one. `again: false` keeps the same time: the owner reopening it themselves (Bring back), an
 * undo, or a flow that closes and reopens it in one go; those carry on in the same chat.
 */
export async function setTask(bid: number, id: string, status: 'open' | 'doing' | 'done', note = '', opts: { again?: boolean } = {}) {
  const again = opts.again !== false;
  const [r] = await q(`UPDATE tasks SET status = $3, note = $4, done_at = CASE WHEN $3 = 'done' THEN now() ELSE NULL END,
                         discarded_at = CASE WHEN $3 = 'done' THEN discarded_at ELSE NULL END,
                         payload = CASE WHEN $5 AND tasks.status = 'done' AND $3 <> 'done'
                             -- closed as "done, Flash confirms it later" and back within a day: that's the promise kept,
                             -- in the same chat ("I'll bring it back if it isn't")
                             AND NOT (coalesce(payload->'flash_note'->>'later', '') = 'true' AND tasks.done_at > now() - interval '1 day')
                           THEN payload || jsonb_build_object('round', coalesce((payload->>'round')::int, 0) + 1, 'back_at', now(), 'closed_at', tasks.done_at)
                           ELSE payload END
                       WHERE business_id = $1 AND id = $2 RETURNING id`, [bid, id, status, note, again]);
  return !!r;
}
/** "Later" from a chat or Ready for you: the task leaves Ready for you until `until` (null: back now). */
export async function setTaskLater(bid: number, id: string, until: Date | null) {
  const [r] = await q(`UPDATE tasks SET later = $3 WHERE business_id = $1 AND id = $2 RETURNING id`, [bid, id, until]);
  return !!r;
}
/** The owner discarded a task: done, with when and why; History can bring it back (setTask 'open'). */
export async function discardTask(bid: number, id: string, why = '') {
  const [r] = await q(`UPDATE tasks SET status = 'done', done_at = now(), discarded_at = now(), later = NULL, note = $3
                       WHERE business_id = $1 AND id = $2 RETURNING id`, [bid, id, why ? `Discarded by you: ${why.slice(0, 300)}` : 'Discarded by you']);
  return !!r;
}
/** "Later" on an approval: it leaves Ready for you until `until` and comes back by itself (null: back now). */
export async function setItemLater(bid: number, id: string, until: Date | null) {
  const [r] = await q(`UPDATE items SET later = $3, updated_at = now() WHERE business_id = $1 AND id = $2 AND status = 'ready' RETURNING id`, [bid, id, until]);
  return !!r;
}

// ---------------------------------------------------------------- Your business
export async function getBusiness(bid: number) {
  const rows = await q('SELECT section, text, src, guess, learned FROM facts WHERE business_id = $1 ORDER BY section, position, id', [bid]);
  // The last two sections only show once they have facts.
  return SECTIONS.filter((s) => (s !== 'channels' && s !== 'competitors') || rows.some((r) => r.section === s)).map((id) => ({
    id, name: SECTION_NAMES[id], hint: SECTION_HINTS[id],
    facts: rows.filter((r) => r.section === id).map((r) => ({ text: r.text, src: r.src, ...(r.guess && { guess: true }), ...(r.learned && { learned: true }) })),
  }));
}
export type Fact = { section: string; text: string; src?: string; guess?: boolean; learned?: boolean };
/** Replace every fact of a business (the dashboard sends the whole profile after an edit). */
export async function setBusiness(bid: number, sections: { id: string; facts: Omit<Fact, 'section'>[] }[]) {
  await tx(async (c) => {
    await c.query('DELETE FROM facts WHERE business_id = $1', [bid]);
    for (const s of sections) {
      if (!(SECTIONS as readonly string[]).includes(s.id)) continue;
      let i = 0;
      for (const f of s.facts) {
        if (!f.text?.trim()) continue;
        await c.query('INSERT INTO facts (business_id, section, text, src, guess, learned, position) VALUES ($1, $2, $3, $4, $5, $6, $7)',
          [bid, s.id, f.text.trim(), f.src ?? '', !!f.guess, !!f.learned, i++]);
      }
    }
  });
}
/**
 * Save what Claude read on the website. A new read replaces the facts of the last one; your answers,
 * the guesses you confirmed and the facts you added stay.
 */
export async function saveSiteFacts(bid: number, facts: Fact[]) {
  await tx(async (c) => {
    await c.query(`DELETE FROM facts WHERE business_id = $1 AND NOT learned AND src NOT IN ('Confirmed by you', 'Added by you') AND src NOT LIKE 'You %' AND src NOT LIKE 'Your %'`, [bid]);
    const { rows } = await c.query('SELECT section, max(position) + 1 AS p FROM facts WHERE business_id = $1 GROUP BY section', [bid]);
    const pos: Record<string, number> = Object.fromEntries(rows.map((r) => [r.section, r.p]));
    for (const f of facts) {
      if (!(SECTIONS as readonly string[]).includes(f.section) || !f.text?.trim()) continue;
      const p = pos[f.section] ?? 0;
      pos[f.section] = p + 1;
      await c.query('INSERT INTO facts (business_id, section, text, src, guess, position) VALUES ($1, $2, $3, $4, $5, $6)',
        [bid, f.section, f.text.trim(), f.src ?? '', !!f.guess, p]);
    }
  });
}
/** Your business as plain text, for prompts. */
export async function factsText(bid: number) {
  const biz = await getBusiness(bid);
  return biz.filter((s) => s.facts.length).map((s) => {
    const heading = s.id === 'must' || s.id === 'never' ? `${s.name} (${s.hint})` : s.name;
    return `${heading}:\n${s.facts.map((f) => `- ${f.text}${f.guess ? ' (guess)' : ''}`).join('\n')}`;
  }).join('\n');
}
export async function addFacts(bid: number, facts: Fact[]) {
  for (const f of facts) {
    await q(`INSERT INTO facts (business_id, section, text, src, guess, learned, position)
             SELECT $1, $2, $3, $4, $5, $6, coalesce(max(position) + 1, 0) FROM facts WHERE business_id = $1 AND section = $2`,
    [bid, f.section, f.text, f.src ?? '', !!f.guess, !!f.learned]);
  }
}

/** Apply confirmed onboarding changes to the facts the agent actually saw. */
export async function applyProfileFacts(bid: number, changes: { before?: Fact; after?: Fact }[]) {
  return tx(async (c) => {
    await c.query('SELECT id FROM businesses WHERE id = $1 FOR UPDATE', [bid]);
    let applied = 0;
    for (const { before, after } of changes) {
      let position: number | null = null;
      if (before) {
        const { rows: [removed] } = await c.query(`DELETE FROM facts WHERE id = (
          SELECT id FROM facts WHERE business_id = $1 AND section = $2 AND text = $3 AND src = $4 AND guess = $5 AND learned = $6 ORDER BY id LIMIT 1
        ) RETURNING position`, [bid, before.section, before.text, before.src ?? '', !!before.guess, !!before.learned]);
        if (!removed) continue;
        if (before.section === after?.section) position = removed.position;
        applied++;
      }
      if (after) {
        const { rowCount } = await c.query(`INSERT INTO facts (business_id, section, text, src, learned, position)
          SELECT $1, $2, $3, $4, true, coalesce($5::int, (SELECT max(position) + 1 FROM facts WHERE business_id = $1 AND section = $2), 0)
          WHERE NOT EXISTS (SELECT 1 FROM facts WHERE business_id = $1 AND section = $2 AND lower(text) = lower($3))`,
        [bid, after.section, after.text, after.src ?? '', position]);
        if (!before) applied += rowCount ?? 0;
      }
    }
    return applied;
  });
}

export async function removeFact(bid: number, section: string, text: string) {
  await q('DELETE FROM facts WHERE business_id = $1 AND section = $2 AND text = $3', [bid, section, text]);
}

// ---------------------------------------------------------------- Follow-ups (src/followup.ts)
export type FollowUp = { id: number; tool: string; parent_id: number | null; source: string; comment: string; items: string[]; context: any;
  title: string; status: string; run_id: number | null; result: any; seen: boolean; undone_at: string | null; created_at: string; done_at: string | null };
export async function addFollowUp(bid: number, f: { tool: string; parent_id?: number | null; source: string; comment: string; items: string[]; context: unknown; title: string }) {
  const [r] = await q(`INSERT INTO followups (business_id, tool, parent_id, source, comment, items, context, title) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [bid, f.tool, f.parent_id ?? null, f.source, f.comment, JSON.stringify(f.items), JSON.stringify(f.context ?? {}), f.title]);
  return Number(r.id);
}
export async function getFollowUp(bid: number, id: number): Promise<FollowUp | null> {
  const [r] = await q('SELECT * FROM followups WHERE business_id = $1 AND id = $2', [bid, id]);
  return r ? { ...r, id: Number(r.id), parent_id: r.parent_id ? Number(r.parent_id) : null, run_id: r.run_id ? Number(r.run_id) : null } : null;
}
export async function patchFollowUp(bid: number, id: number, p: Partial<Pick<FollowUp, 'title' | 'status' | 'run_id' | 'result' | 'seen' | 'undone_at' | 'done_at'>>) {
  const sets: string[] = [], vals: unknown[] = [bid, id];
  for (const [k, v] of Object.entries(p)) { if (v === undefined) continue; vals.push(k === 'result' ? JSON.stringify(v) : v); sets.push(`${k} = $${vals.length}`); }
  if (sets.length) await q(`UPDATE followups SET ${sets.join(', ')} WHERE business_id = $1 AND id = $2`, vals);
}
/** Follow-ups Flash is working on right now: waiting for, or in, a run that is queued or running. A task or an approval
 *  with one of these (`with_flash`) is out of Ready for you until it ends (app 1.5.0). */
export async function busyFollowUps(bid: number): Promise<number[]> {
  const rows = await q(`SELECT f.id FROM followups f JOIN runs r ON r.id = f.run_id
                        WHERE f.business_id = $1 AND f.status IN ('waiting', 'working') AND r.status IN ('queued', 'running')`, [bid]);
  return rows.map((r) => Number(r.id));
}
/** For Ready for you: what Flash is working on, and its updates the owner hasn't marked read (or from the last 3 days). */
export async function listFollowUps(bid: number) {
  const rows = await q(`SELECT id, tool, parent_id, source, comment, items, title, status, run_id, result, seen, undone_at, created_at, done_at, context->'via' AS via FROM followups
                        WHERE business_id = $1 AND (status IN ('waiting', 'working') OR NOT seen OR created_at > now() - interval '3 days')
                        ORDER BY created_at DESC LIMIT 40`, [bid]);
  return rows.map((r) => ({ ...r, id: Number(r.id), parent_id: r.parent_id ? Number(r.parent_id) : null, run_id: r.run_id ? Number(r.run_id) : null }));
}

// ---------------------------------------------------------------- Connectors (never return `secret`)
export async function listConnectors(bid: number) {
  return q('SELECT id, status, account, expires_at, data, updated_at FROM connectors WHERE business_id = $1 ORDER BY id', [bid]);
}
export async function setConnector(bid: number, id: string, fields: { status?: string; account?: string; secret?: unknown; expires_at?: string | null; data?: unknown }) {
  await q(`INSERT INTO connectors (business_id, id, status, account, secret, expires_at, data)
           VALUES ($1, $2, coalesce($3::text, 'off'), coalesce($4::text, ''), $5::jsonb, $6::timestamptz, coalesce($7::jsonb, '{}'::jsonb))
           ON CONFLICT (business_id, id) DO UPDATE SET
             status = coalesce($3::text, connectors.status), account = coalesce($4::text, connectors.account),
             secret = coalesce($5::jsonb, connectors.secret), expires_at = coalesce($6::timestamptz, connectors.expires_at),
             data = coalesce($7::jsonb, connectors.data), updated_at = now()`,
  [bid, id, fields.status ?? null, fields.account ?? null, fields.secret === undefined ? null : JSON.stringify(fields.secret),
    fields.expires_at ?? null, fields.data === undefined ? null : JSON.stringify(fields.data)]);
}

// ---------------------------------------------------------------- Competitors
// found = Flash proposed it · kept = you confirmed it · added = you added it · dropped = not a competitor
export type Rival = { id: number; name: string; site: string; instagram: string; why: string; status: string };
export async function listCompetitors(bid: number): Promise<Rival[]> {
  return q(`SELECT id, name, site, instagram, why, status, created_at FROM competitors WHERE business_id = $1 ORDER BY created_at, id`, [bid]);
}
const handle = (s: string) => String(s ?? '').trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/^@/, '').replace(/[/?#].*$/, '').slice(0, 60);
/** Add one; a competitor that's already there (same site, else same name) is left as it is. Returns its id, or null. */
export async function addCompetitor(bid: number, r: { name: string; site?: string; instagram?: string; why?: string }, status: 'found' | 'added') {
  const name = String(r.name ?? '').trim().slice(0, 80);
  if (!name) throw new Error('Give the competitor a name.');
  const [row] = await q(`INSERT INTO competitors (business_id, name, site, instagram, why, status) VALUES ($1, $2, $3, $4, $5, $6)
                         ON CONFLICT DO NOTHING RETURNING id`,
  [bid, name, hostOf(r.site ?? ''), handle(r.instagram ?? ''), String(r.why ?? '').trim().slice(0, 300), status]);
  return (row?.id as number | undefined) ?? null;
}
export async function setCompetitor(bid: number, id: number, status: 'found' | 'kept' | 'added' | 'dropped') {
  const [r] = await q(`UPDATE competitors SET status = $3, updated_at = now() WHERE business_id = $1 AND id = $2 RETURNING id`, [bid, id, status]);
  return !!r;
}
/** You reviewed Flash's list: everything you didn't remove is kept. */
export async function keepFound(bid: number) {
  const rows = await q(`UPDATE competitors SET status = 'kept', updated_at = now() WHERE business_id = $1 AND status = 'found' RETURNING id`, [bid]);
  return rows.length;
}

export async function setCompetitorInstagram(bid: number, id: number, instagram: string) {
  await q(`UPDATE competitors SET instagram = $3, updated_at = now() WHERE business_id = $1 AND id = $2`, [bid, id, handle(instagram)]);
}

// ---------------------------------------------------------------- Social posts: ideas and what competitors posted
export type Idea = { id: number; title: string; angle: string; why: string; format: string; product: string; source: string; status: string; item_id: string | null; created_at: string; purpose: string; ending: string; notes: number[] };
export async function listIdeas(bid: number, limit = 60): Promise<Idea[]> {
  return q(`SELECT id, title, angle, why, format, product, source, status, item_id, created_at, purpose, ending, notes::int[] AS notes FROM ideas WHERE business_id = $1
            ORDER BY CASE status WHEN 'liked' THEN 0 WHEN 'new' THEN 1 WHEN 'used' THEN 2 ELSE 3 END, created_at DESC LIMIT $2`, [bid, limit]);
}
export async function addIdea(bid: number, i: { title: string; angle?: string; why?: string; format?: string; product?: string; purpose?: string; ending?: string; notes?: number[] }, source: 'flash' | 'you') {
  const title = String(i.title ?? '').trim().slice(0, 140);
  if (!title) throw new Error('Give the idea a title.');
  // Purpose and ending: what the post is for (Social posts' Plan); unknown values are left empty.
  const purpose = ['entertain', 'connect', 'show', 'prove', 'teach', 'sell'].includes(String(i.purpose)) ? String(i.purpose) : '';
  const ending = ['sell', 'connect', 'show'].includes(String(i.ending)) && i.ending !== purpose ? String(i.ending) : '';
  const notes = Array.isArray(i.notes) ? i.notes.map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 10) : [];
  const [r] = await q(`INSERT INTO ideas (business_id, title, angle, why, format, product, source, purpose, ending, notes) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
    [bid, title, String(i.angle ?? '').slice(0, 400), String(i.why ?? '').slice(0, 600), i.format === 'single' ? 'single' : 'carousel', String(i.product ?? '').slice(0, 120), source, purpose, ending, notes]);
  return r.id as number;
}
export async function setIdea(bid: number, id: number, f: { status?: string; item_id?: string }) {
  const [r] = await q(`UPDATE ideas SET status = coalesce($3, status), item_id = coalesce($4, item_id), updated_at = now()
                       WHERE business_id = $1 AND id = $2 RETURNING id`, [bid, id, f.status ?? null, f.item_id ?? null]);
  return !!r;
}
export async function getIdea(bid: number, id: number): Promise<Idea | null> {
  const [r] = await q('SELECT * FROM ideas WHERE business_id = $1 AND id = $2', [bid, id]);
  return r ?? null;
}
export async function saveCompetitorPost(bid: number, p: { competitor: number; url: string; kind?: string; shows?: string; likes?: unknown; comments?: unknown; posted?: string }) {
  // "1,204", "1.2K", "3M" → a number; anything else → unknown.
  const n = (x: unknown) => {
    const m = String(x ?? '').replace(/[, ]/g, '').match(/^(\d+(?:\.\d+)?)([KkMm])?$/);
    return m ? Math.round(Number(m[1]) * (m[2] ? (/k/i.test(m[2]) ? 1e3 : 1e6) : 1)) : null;
  };
  await q(`INSERT INTO competitor_posts (business_id, competitor_id, url, kind, shows, likes, comments, posted) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           ON CONFLICT (business_id, url) DO UPDATE SET kind = EXCLUDED.kind, shows = EXCLUDED.shows, likes = coalesce(EXCLUDED.likes, competitor_posts.likes),
             comments = coalesce(EXCLUDED.comments, competitor_posts.comments), posted = EXCLUDED.posted, seen_at = now()`,
  [bid, p.competitor, String(p.url).slice(0, 300), String(p.kind ?? '').slice(0, 20), String(p.shows ?? '').slice(0, 400), n(p.likes), n(p.comments), String(p.posted ?? '').slice(0, 40)]);
}
export async function listCompetitorPosts(bid: number, limit = 60) {
  return q(`SELECT p.id, p.competitor_id, c.name AS competitor, c.instagram, p.url, p.kind, p.shows, p.likes, p.comments, p.posted, p.seen_at
            FROM competitor_posts p JOIN competitors c ON c.id = p.competitor_id WHERE p.business_id = $1
            ORDER BY p.seen_at DESC, coalesce(p.comments, 0) DESC LIMIT $2`, [bid, limit]);
}

// ---------------------------------------------------------------- Flash chats
export async function listChats(bid: number) {
  return q(`SELECT id, title, msgs, updated_at FROM chats WHERE business_id = $1 ORDER BY updated_at DESC LIMIT 50`, [bid]);
}
export async function putChat(bid: number, id: string, title: string, msgs: unknown[]) {
  // Messages the server wrote into the chat (Flash reporting back, app 1.5.0: `srv`) are kept even when the tab that
  // saves the chat hasn't seen them yet.
  const [have] = await q(`SELECT msgs FROM chats WHERE business_id = $1 AND id = $2`, [bid, id]);
  const mine = new Set((msgs as any[]).map((m) => m?.srv).filter(Boolean));
  const keep = ((have?.msgs ?? []) as any[]).filter((m) => m?.srv && !mine.has(m.srv));
  await q(`INSERT INTO chats (id, business_id, title, msgs) VALUES ($1, $2, $3, $4)
           ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, msgs = EXCLUDED.msgs, updated_at = now()
           WHERE chats.business_id = EXCLUDED.business_id`, [id, bid, title.slice(0, 120), JSON.stringify([...msgs, ...keep])]);
}
/** The chat a Flash task was opened in (its first message is the task's card), if the owner opened it. */
/** The chat of this time of the task (app 1.15.1: a task raised again after it was closed has a new chat; the old one
 *  is history). */
export async function taskChat(bid: number, taskId: string): Promise<string | null> {
  const [r] = await q(`SELECT c.id FROM chats c JOIN tasks t ON t.business_id = c.business_id AND t.id = $2
                       WHERE c.business_id = $1 AND c.msgs->0->'card'->>'type' = 'task' AND c.msgs->0->'card'->>'id' = $2
                         AND coalesce((c.msgs->0->'card'->>'round')::int, 0) = coalesce((t.payload->>'round')::int, 0)
                       ORDER BY c.updated_at DESC LIMIT 1`, [bid, taskId]);
  return r ? String(r.id) : null;
}
/** Flash writes into a chat by itself (a follow-up reporting back, app 1.5.0). `msg.srv` is its id, so it's added once. */
export async function appendChatMsg(bid: number, id: string, msg: { srv: string; [k: string]: unknown }) {
  const [r] = await q(`UPDATE chats SET msgs = msgs || $3::jsonb, updated_at = now()
                       WHERE business_id = $1 AND id = $2 AND NOT msgs @> $4::jsonb RETURNING id`,
  [bid, id, JSON.stringify([msg]), JSON.stringify([{ srv: msg.srv }])]);
  return !!r;
}

// ---------------------------------------------------------------- Activity (the runs table)
/** Runs of this business, plus the ones that belong to no business (like the daily agent CLI check). */
export async function activity(bid: number | null, limit = 40) {
  return q(`SELECT id, business_id, tool, step, status, why, summary, error, attempts, run_at, started_at, ended_at, ms, created_at
            FROM runs WHERE business_id IS NULL OR business_id = $1
            ORDER BY coalesce(ended_at, started_at, run_at) DESC, id DESC LIMIT $2`, [bid, limit]);
}

/**
 * The Activity page (app 1.16.2): every run of this business (and the app's own), newest first, 50 at a time
 * (`before`: the last id already shown), or only the ones with a problem; and the errors the owner met elsewhere
 * (the problems table: Chrome checks, a task's check…).
 */
export async function activityPage(bid: number, o: { before?: number; only?: string } = {}) {
  const problems = o.only === 'problems';
  const runs = await q(`SELECT id, business_id, tool, step, status, why, summary, error, attempts, max_attempts, run_at, started_at, ended_at, ms, created_at
                        FROM runs WHERE (business_id IS NULL OR business_id = $1) AND ($2::bigint IS NULL OR id < $2)
                          AND (NOT $3 OR status = 'failed' OR coalesce(error, '') <> '')
                        ORDER BY id DESC LIMIT 50`, [bid, o.before || null, problems]);
  const issues = o.before ? [] : await q(`SELECT id, place, code, message, times, first_at, last_at FROM problems
                                          WHERE business_id IS NULL OR business_id = $1 ORDER BY last_at DESC LIMIT 30`, [bid]);
  return { runs, problems: issues, more: runs.length === 50, limit: await agentLimitNow() };
}

/**
 * The agent CLI's own usage limit, if a job ran into it lately and it hasn't reset yet (app 1.16.2): when it resets,
 * what the agent said, and how many jobs stopped for it since. App-wide: every business shares the owner's agent login.
 */
export async function agentLimitNow(now = new Date()) {
  const rows = await q(`SELECT id, business_id, tool, step, error, coalesce(ended_at, created_at) AS at FROM runs
                        WHERE status = 'failed' AND coalesce(ended_at, created_at) > now() - interval '7 days'
                          AND error ~* 'usage limit|hit your ([[:alnum:]-]+ )?limit|limit reached|out of (usage|credits)|quota (exceeded|exhausted)|resource_exhausted|insufficient_quota'
                        ORDER BY id DESC LIMIT 50`);
  const last = rows[0];
  const hit = last && agentLimit(String(last.error), new Date(last.at));
  if (!hit || hit.until.getTime() <= now.getTime()) return null;
  // The runs that stopped for this limit: the ones since it started (no more than 6 hours before the newest).
  const since = new Date(last.at).getTime() - 6 * 3600e3;
  const stopped = rows.filter((r: any) => new Date(r.at).getTime() > since);
  const agent = /\bCodex\b/i.test(last.error) ? 'Codex' : /Antigravity/i.test(last.error) ? 'Antigravity' : 'Claude Code';
  return { until: hit.until.toISOString(), at: new Date(stopped[stopped.length - 1].at).toISOString(), agent, said: String(last.error).slice(0, 400), jobs: stopped.length };
}

/** One run, for watching it live (Flash reading your site, finding competitors). */
export async function getRun(bid: number, id: number) {
  const [r] = await q(`SELECT id, tool, step, status, summary, error, output, attempts, run_at, started_at, ended_at, ms
                       FROM runs WHERE id = $1 AND business_id = $2`, [id, bid]);
  return r ?? null;
}

/** Everything the dashboard needs for one business, in one request. */
export async function state(bid: number) {
  const business = await getBusinessRow(bid);
  if (!business) return null;
  const [ready, history, tasks, biz, conns, runs, chats, rivals, ideas, docs, rivalPosts, followups] = await Promise.all([
    listItems(bid, 'ready'), listItems(bid, 'history'), listTasks(bid), getBusiness(bid), listConnectors(bid), activity(bid, 30), listChats(bid), listCompetitors(bid),
    listIdeas(bid), listDocs(bid), listCompetitorPosts(bid, 40), listFollowUps(bid),
  ]);
  const busy = await busyFollowUps(bid);
  // A task being checked (app 1.6.0): its check's job is queued or running, so it waits under With Flash.
  const checkRuns = tasks.map((t: any) => Number(t.checking?.run)).filter(Boolean);
  const live = checkRuns.length ? (await q(`SELECT id FROM runs WHERE id = ANY($1) AND status IN ('queued', 'running')`, [checkRuns])).map((r) => Number(r.id)) : [];
  const checking = tasks.filter((t: any) => live.includes(Number(t.checking?.run))).map((t: any) => ({ task: t.id, title: t.title, run: Number(t.checking.run), chat: t.checking.chat || t.chat || '' }));
  // With Flash (app 1.5.0): an approval Flash is looking into waits out of Ready for you, and comes back when it's done.
  const withFlash = (i: Item) => busy.includes(Number((i as any).with_flash));
  // Approvals moved to later wait out of Ready for you (\`later\`), and come back by themselves on the day.
  const now = Date.now();
  const away = (i: Item) => !!i.later && new Date(String(i.later)).getTime() > now;
  return {
    business,
    // Back from Flash with what it found (app 1.5.0): first in the list, newest first.
    ready: ready.filter((i) => !away(i) && !withFlash(i)).sort((a, b) => String((b as any).flash_note?.at ?? '').localeCompare(String((a as any).flash_note?.at ?? ''))),
    laterItems: ready.filter((i) => away(i) && !withFlash(i)),
    withFlashItems: ready.filter(withFlash), busy, checking,
    approved: history.filter((i) => DONE.includes(i.status)),
    discarded: history.filter((i) => i.status === 'discarded'),
    tasks, biz, conns, settings: business.settings, activity: runs, chats, rivals, ideas, docs, rivalPosts, followups,
    agentLimit: await agentLimitNow(),
  };
}
