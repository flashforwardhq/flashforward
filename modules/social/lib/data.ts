// Social posts' own tables: the calendar (social_slots), research findings (social_notes) and how posts did
// (social_metrics). Ideas live in `ideas` (shared reads in store.ts); purpose and ending are set here.
import { q, tx } from '../../../src/db.ts';
import { PURPOSES, ENDINGS, weekPattern, mondayOf, addDays, ymd, weekNo, type PlanSettings, type Purpose, type Ending } from './plan.ts';

export type Slot = {
  id: number; day: string; at: string; purpose: Purpose; ending: Ending; state: 'open' | 'idea' | 'made' | 'skipped';
  source: 'plan' | 'you'; idea_id: number | null; item_id: string | null; note: string; style: string;
};
const SLOT_COLS = `id, to_char(day, 'YYYY-MM-DD') AS day, at, purpose, ending, state, source, idea_id, item_id, note, style`;

export const isPurpose = (x: unknown): x is Purpose => PURPOSES.includes(x as Purpose);
export const isEnding = (x: unknown): x is Ending => x === '' || ENDINGS.includes(x as any);

// ---------------------------------------------------------------- slots
export async function listSlots(bid: number, from: string, to: string): Promise<Slot[]> {
  return q(`SELECT ${SLOT_COLS} FROM social_slots WHERE business_id = $1 AND day BETWEEN $2 AND $3 ORDER BY day, at, id`, [bid, from, to]);
}
export async function getSlot(bid: number, id: number): Promise<Slot | null> {
  const [r] = await q(`SELECT ${SLOT_COLS} FROM social_slots WHERE business_id = $1 AND id = $2`, [bid, id]);
  return r ?? null;
}
export async function setSlot(bid: number, id: number, f: Partial<Pick<Slot, 'purpose' | 'ending' | 'state' | 'idea_id' | 'item_id' | 'note' | 'style' | 'at' | 'day'>>) {
  const cols: string[] = []; const vals: unknown[] = [bid, id];
  for (const [k, v] of Object.entries(f)) { if (v === undefined) continue; vals.push(v); cols.push(`${k} = $${vals.length}`); }
  if (!cols.length) return false;
  const [r] = await q(`UPDATE social_slots SET ${cols.join(', ')}, updated_at = now() WHERE business_id = $1 AND id = $2 RETURNING id`, vals);
  return !!r;
}
export async function addSlot(bid: number, s: { day: string; at: string; purpose: Purpose; ending: Ending; source?: 'plan' | 'you'; note?: string; style?: string }) {
  const [r] = await q(`INSERT INTO social_slots (business_id, day, at, purpose, ending, source, note, style) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
    [bid, s.day, s.at, s.purpose, s.ending, s.source ?? 'plan', s.note ?? '', s.style ?? '']);
  return r.id as number;
}

/**
 * Keep the calendar planned 4 weeks ahead: each week with no planned slots yet gets the Plan's week pattern,
 * from tomorrow on. With `replan`, planned slots that have no idea yet (from tomorrow on) are planned again
 * from the current Plan; slots with an idea or a post stay where they are and count toward their week.
 * Returns how many slots it added.
 */
export async function ensureSlots(bid: number, p: PlanSettings, { replan = false, now = new Date() } = {}) {
  const tomorrow = ymd(addDays(now, 1));
  const first = mondayOf(now);
  return tx(async (c) => {
    // One planner at a time per business (the heartbeat and a Plan change can meet).
    await c.query('SELECT pg_advisory_xact_lock(4390, $1::int)', [bid]);
    if (replan) await c.query(`DELETE FROM social_slots WHERE business_id = $1 AND source = 'plan' AND state = 'open' AND day >= $2`, [bid, tomorrow]);
    let added = 0;
    for (let w = 0; w < 5; w++) {
      const mon = addDays(first, w * 7);
      const sun = addDays(mon, 6);
      if (ymd(sun) < tomorrow) continue;
      const { rows: have } = await c.query(`SELECT to_char(day, 'YYYY-MM-DD') AS day, purpose FROM social_slots WHERE business_id = $1 AND source = 'plan' AND day BETWEEN $2 AND $3`, [bid, ymd(mon), ymd(sun)]);
      if (have.length && !replan) continue;
      // A week already fully past its planning horizon (5th week) is planned once it's within 4 weeks of today.
      if (w === 4 && ymd(mon) > ymd(addDays(now, 28))) continue;
      const pattern = weekPattern(p, weekNo(mon));
      // Slots that stay (they have an idea or a post) take the place of a pattern post on their day, same purpose first.
      const kept = [...have];
      const todo = pattern.filter((x) => {
        const day = ymd(addDays(mon, x.weekday));
        if (day < tomorrow) return false;
        let i = kept.findIndex((k) => k.day === day && k.purpose === x.purpose);
        if (i < 0) i = kept.findIndex((k) => k.day === day);
        if (i >= 0) { kept.splice(i, 1); return false; }
        return true;
      });
      for (const x of todo) {
        await c.query(`INSERT INTO social_slots (business_id, day, at, purpose, ending, source) VALUES ($1, $2, $3, $4, $5, 'plan')`,
          [bid, ymd(addDays(mon, x.weekday)), x.at, x.purpose, x.ending]);
        added++;
      }
    }
    return added;
  });
}

// ---------------------------------------------------------------- ideas (purpose, ending, the findings they came from)
export async function setIdeaPurpose(bid: number, id: number, f: { purpose?: Purpose | ''; ending?: Ending; notes?: number[] }) {
  await q(`UPDATE ideas SET purpose = coalesce($3, purpose), ending = coalesce($4, ending), notes = coalesce($5, notes), updated_at = now() WHERE business_id = $1 AND id = $2`,
    [bid, id, f.purpose ?? null, f.ending ?? null, f.notes ?? null]);
}
export async function setIdeaStyle(bid: number, id: number, style: string) {
  const [r] = await q(`UPDATE ideas SET style = $3, updated_at = now() WHERE business_id = $1 AND id = $2 RETURNING id`, [bid, id, style]);
  return !!r;
}
export async function getIdeaStyle(bid: number, id: number): Promise<string> {
  const [r] = await q<{ style: string }>(`SELECT style FROM ideas WHERE business_id = $1 AND id = $2`, [bid, id]);
  return String(r?.style ?? '');
}
export async function ideaStylesMap(bid: number): Promise<Record<number, string>> {
  const rows = await q<{ id: number; style: string }>(`SELECT id, style FROM ideas WHERE business_id = $1 AND style <> ''`, [bid]);
  return Object.fromEntries(rows.map((r) => [r.id, r.style]));
}
/** Ideas waiting for a slot: starred first, then yours, then the newest. */
export async function spareIdeas(bid: number, limit = 12) {
  return q(`SELECT i.id, i.title, i.angle, i.why, i.purpose, i.ending, i.style, i.source, i.status FROM ideas i
            WHERE i.business_id = $1 AND i.status IN ('new', 'liked') AND NOT EXISTS (SELECT 1 FROM social_slots s WHERE s.idea_id = i.id)
            ORDER BY (i.status = 'liked') DESC, (i.source = 'you') DESC, i.created_at DESC LIMIT $2`, [bid, limit]);
}

// ---------------------------------------------------------------- research findings
export type Note = { id: number; kind: string; text: string; evidence: string; purpose: string; day: string | null; week: string; status: string; created_at: string };
const NOTE_COLS = `id, kind, text, evidence, purpose, to_char(day, 'YYYY-MM-DD') AS day, week, status, created_at`;
export async function addNote(bid: number, n: { kind: string; text: string; evidence?: string; purpose?: string; day?: string | null; week: string; run?: number }) {
  const kind = ['moment', 'voice', 'competitor', 'trend', 'result'].includes(n.kind) ? n.kind : 'trend';
  const text = String(n.text ?? '').trim().slice(0, 400);
  if (!text) return null;
  const day = /^\d{4}-\d{2}-\d{2}$/.test(String(n.day ?? '')) ? n.day : null;
  const [r] = await q(`INSERT INTO social_notes (business_id, kind, text, evidence, purpose, day, week, run_id) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
                       ON CONFLICT (business_id, kind, md5(text)) DO UPDATE SET evidence = EXCLUDED.evidence, week = EXCLUDED.week RETURNING id`,
  [bid, kind, text, String(n.evidence ?? '').slice(0, 400), isPurpose(n.purpose) ? n.purpose : '', day, n.week, n.run ?? null]);
  return r?.id as number | null;
}
export async function listNotes(bid: number, limit = 60): Promise<Note[]> {
  return q(`SELECT ${NOTE_COLS} FROM social_notes WHERE business_id = $1 AND status <> 'dropped' ORDER BY created_at DESC, id DESC LIMIT $2`, [bid, limit]);
}
/** Findings worth writing from: recent ones, and moments still ahead. */
export async function usefulNotes(bid: number, today: string, limit = 40): Promise<Note[]> {
  return q(`SELECT ${NOTE_COLS} FROM social_notes WHERE business_id = $1 AND status <> 'dropped'
              AND (day IS NULL OR day >= $2) AND created_at > now() - interval '45 days'
            ORDER BY (kind = 'moment') DESC, created_at DESC LIMIT $3`, [bid, today, limit]);
}
export async function setNote(bid: number, id: number, status: 'new' | 'used' | 'dropped') {
  const [r] = await q(`UPDATE social_notes SET status = $3 WHERE business_id = $1 AND id = $2 RETURNING id`, [bid, id, status]);
  return !!r;
}
export async function markNotesUsed(bid: number, ids: number[]) {
  if (ids.length) await q(`UPDATE social_notes SET status = 'used' WHERE business_id = $1 AND id = ANY($2) AND status = 'new'`, [bid, ids]);
}

// ---------------------------------------------------------------- how posts did
export type Metric = { item_id: string; at: '48h' | '7d'; taken_at: string; reach: number | null; views: number | null; likes: number | null; comments: number | null; saves: number | null; shares: number | null; error: string };
export async function saveMetric(bid: number, item: string, at: '48h' | '7d', m: Partial<Metric>) {
  await q(`INSERT INTO social_metrics (business_id, item_id, at, reach, views, likes, comments, saves, shares, error) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
           ON CONFLICT (business_id, item_id, at) DO UPDATE SET taken_at = now(), reach = EXCLUDED.reach, views = EXCLUDED.views, likes = EXCLUDED.likes,
             comments = EXCLUDED.comments, saves = EXCLUDED.saves, shares = EXCLUDED.shares, error = EXCLUDED.error`,
  [bid, item, at, m.reach ?? null, m.views ?? null, m.likes ?? null, m.comments ?? null, m.saves ?? null, m.shares ?? null, m.error ?? '']);
}
export async function listMetrics(bid: number): Promise<Metric[]> {
  return q(`SELECT item_id, at, taken_at, reach, views, likes, comments, saves, shares, error FROM social_metrics WHERE business_id = $1 ORDER BY taken_at`, [bid]);
}
