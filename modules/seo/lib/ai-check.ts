// The AI answers reading: every approved buyer question asked once on each engine (Google's AI Overview, AI Mode,
// ChatGPT), logged out, the same wording every time. Plain code asks and scores; no Claude. Named = one of the business's
// names in the answer (S.brandNames: "Pillar", "Pillar AI", its domain; set in Settings); position = its place when
// the answer is a numbered list; cited = a link to its site among the sources; rivals = competitors named. The raw answer is kept, so the
// scoring can be done again later without asking again. See modules/seo/skills/ai-answers.md.
import * as store from '../../../src/store.ts';
import { q as sql } from '../../../src/db.ts';
import type { StepContext } from '../../../src/tools/types.ts';
import * as S from './store.ts';
import * as data from './data.ts';
import * as dbg from './debug-chrome.ts';
import * as robot from './robot.ts';
import { PAUSED_RE, isPace, paceUntil } from './google-pause.ts';
import { carryLater, carriedText } from './carry.ts';

export const ENGINE_NAME: Record<data.AiEngine, string> = { ai_overview: 'Google AI Overview', ai_mode: 'Google AI Mode', chatgpt: 'ChatGPT' };
const ENGINES: data.AiEngine[] = ['ai_overview', 'ai_mode', 'chatgpt'];
const pause = (ms: number, signal: AbortSignal) => new Promise<void>((ok) => { const t = setTimeout(ok, ms); signal.addEventListener('abort', () => { clearTimeout(t); ok(); }, { once: true }); });
/** Google's two engines are one site: a Google block stops both. */
export const SITE: Record<data.AiEngine, 'google' | 'chatgpt'> = { ai_overview: 'google', ai_mode: 'google', chatgpt: 'chatgpt' };
export const SITE_NAME = { google: 'Google', chatgpt: 'ChatGPT' } as const;
export type Blocked = Partial<Record<'google' | 'chatgpt', { why: string; after: number; of: number; kind?: 'blocked' | 'timeout' }>>;
/** Why an engine didn't answer: it refused us (blocked), it was slow (timeout), or something else broke (error). */
export function failKind(err: any): 'blocked' | 'timeout' | 'error' {
  if (err?.kind === 'blocked' || err?.kind === 'timeout') return err.kind;
  const m = String(err?.message ?? err);
  if (/instead of results|message box|log ?in|bot check|captcha|too many requests|rate limit|\b429\b/i.test(m)) return 'blocked';
  if (/in time|within \d+ ?s|timed? ?out|timeout/i.test(m)) return 'timeout';
  return 'error';
}
const word = (s: string) => new RegExp(`\\b${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');

/** Which way to ask: the one given, else a paid key, else debug Chrome. */
export async function aiSource(bid: number, want?: string): Promise<data.Source | null> {
  const c = await data.connected(bid);
  if (want === 'dataforseo' || want === 'treg') return c[want] ? want : null;
  if (want !== 'debug_chrome' && (c.dataforseo || c.treg)) return c.dataforseo ? 'dataforseo' : 'treg';
  return 'debug_chrome';
}

/**
 * Is an AI answers check due now, after the first one? 'check' every 3 calendar days from the last complete one, in
 * the evening (from 19:00); 'fill' the morning (from 09:00) after a due check was cut off (a crash, a plain Stop), to
 * ask only what it didn't get to. A check cut off before its due day (one you started yourself, say) doesn't need one.
 */
export function aiCheckDue(lastOk: Date, cut: Date | null, now = new Date()): 'check' | 'fill' | null {
  const dayOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = (d: Date) => Math.round((dayOf(now) - dayOf(d)) / 864e5);
  if (cut && cut > lastOk && days(lastOk) - days(cut) >= 3 && days(cut) >= 1) return now.getHours() >= 9 ? 'fill' : null;
  return days(lastOk) >= 3 && now.getHours() >= 19 ? 'check' : null;
}
/** `o` is for tests: a stand-in for the engines, and no pause between questions. */
export async function runAiCheck(ctx: StepContext, o: { ask?: typeof data.aiAnswer; pauseMs?: number } = {}) {
  const ask = o.ask ?? data.aiAnswer;
  const bid = ctx.business!;
  const qs = await S.liveQuestions(bid);
  if (!qs.length) throw new Error('No buyer questions yet. Approve the ones keyword research proposes, or add your own on the Keywords tab.');
  const [site, biz, rivals] = await Promise.all([S.getSite(bid), store.getBusinessRow(bid), store.listCompetitors(bid)]);
  const url = site.url || biz?.site || '';
  const brand = await S.brandNames(bid); // "Pillar", "Pillar AI", its domain… (Setup → Settings)
  const m = data.marketOf(site.goals?.market);
  const via = await aiSource(bid, ctx.input?.source as string | undefined);
  const firstPass = site.first_pass === 'report' && !site.first_report_at;
  if (!via) throw new Error('That source isn’t connected.');
  if (via === 'debug_chrome' && !o.ask) await dbg.launch();
  const engines = (Array.isArray(ctx.input?.engines) ? ctx.input.engines : ENGINES).filter((e: string) => ENGINES.includes(e as data.AiEngine)) as data.AiEngine[];
  const names = rivals.filter((r: any) => r.status !== 'dropped' && r.name).map((r: any) => String(r.name));

  const out: any = { items: [], source: via, asked: 0, named: 0, cited: 0, cost: 0 };
  out.items.push({ k: 'note', text: `Asking ${qs.length} question${qs.length > 1 ? 's' : ''} on ${engines.map((e) => ENGINE_NAME[e]).join(', ')} through ${data.SOURCE_NAME[via]}${via === 'debug_chrome' ? ', logged out, a little apart like a person' : ''}` });
  ctx.progress(out);
  // How the check goes (owner's call, 2026-12-06): each site is asked until it answers everything or blocks us. A
  // block (a bot check, a rate limit, a login wall, or 2 timeouts in a row) stops that site for the rest of this check,
  // with no retry and no reschedule; the other site carries on, and the check still counts as complete. What was
  // blocked is kept in the output (`blocked`), and the questions it didn't answer are left out of the numbers.
  const blockedBy: Blocked = {};
  // A fill-in (input.fill): this carries on a check that was cut off (a crash, or a plain Stop), so the questions it
  // already asked aren't asked again, and a site that blocked us in it stays skipped. Only cut-off checks since the
  // last complete one, and from the last 4 days, count.
  const have = new Set<string>();
  const carry = Number((ctx.input as any)?.carry) || 0;
  if (carry) {
    // Carrying on (1.17.0, lib/carry.ts): after Google's pace or a robot check, only what no run of this piece of work
    // answered since it started is asked. A block it met isn't kept: it was solved, or the pace is over.
    for (const r of await sql(`SELECT question_id, engine FROM seo_ai_runs WHERE business_id = $1 AND run_id >= $2 AND NOT failed`, [bid, carry]))
      have.add(`${r.question_id}:${r.engine}`);
    if (have.size) out.items.push({ k: 'note', text: `Carrying on where it stopped: ${have.size} answer${have.size === 1 ? '' : 's'} already in, asking the ${Math.max(qs.length * engines.length - have.size, 0)} left.` });
  } else if (ctx.input?.fill) {
    // A run that stopped for the pace (`output.carried`) isn't a complete check: its answers count as a cut-off one's.
    // In the first pass there's no time limit (1.17.0): nothing it asked is asked again, however long it waited.
    const [ok] = await sql(`SELECT ended_at FROM runs WHERE business_id = $1 AND tool = 'seo' AND step = 'ai_check' AND status = 'done' AND NOT coalesce(output ? 'carried', false) ORDER BY id DESC LIMIT 1`, [bid]);
    const cut = await sql(`SELECT id, output, created_at FROM runs WHERE business_id = $1 AND tool = 'seo' AND step = 'ai_check'
                            AND (status IN ('failed', 'skipped') OR (status = 'done' AND coalesce(output ? 'carried', false)))
                            AND id <> $2 AND created_at > greatest($3::timestamptz, ${firstPass ? `'-infinity'::timestamptz` : `now() - interval '4 days'`})`, [bid, ctx.run ?? 0, ok?.ended_at ?? '-infinity']);
    if (cut.length) {
      for (const r of await sql(`SELECT question_id, engine FROM seo_ai_runs WHERE business_id = $1 AND run_id = ANY($2::bigint[])${firstPass ? ' AND NOT failed' : ''}`, [bid, cut.map((c: any) => c.id)]))
        have.add(`${r.question_id}:${r.engine}`);
      // In the first pass a block isn't kept (SEO 1.16.2): the check failed because of it, and runs again once it's solved.
      if (!firstPass) for (const c of cut) Object.assign(blockedBy, c.output?.blocked ?? {});
      const left = qs.length * engines.length - have.size;
      out.items.push({ k: 'note', text: `Carrying on the check that was cut off: ${have.size} answer${have.size === 1 ? '' : 's'} already in, asking the ${Math.max(left, 0)} left.` });
    }
  }
  const slow: Record<string, number> = {}; // timeouts in a row, per engine (a block stops the whole site)
  const paced: Partial<Record<'google' | 'chatgpt', Date>> = {}; // Google's pace (1.17.0): this site carries on later
  const stopped = (site: 'google' | 'chatgpt') => !!blockedBy[site] || !!paced[site];
  const done: Record<string, number> = {};
  let broken = 0; // our side failing in a row (debug Chrome closed or crashed): that's a crash, not a complete check
  for (const [qi, q] of qs.entries()) {
    for (const e of engines) {
      if (ctx.signal.aborted) throw new Error('Stopped.');
      const site = SITE[e];
      if (stopped(site) || have.has(`${q.id}:${e}`)) continue;
      const row = { k: 'row', id: `${q.id}:${e}`, label: q.question, target: ENGINE_NAME[e], tool: ENGINE_NAME[e], status: 'run' };
      out.items.push(row); ctx.progress(out);
      const rec: S.AiRun = { question_id: q.id, engine: e, source: via, answered: false, grounded: false, named: false, cited: false, rivals: [], links: [], answer: '', error: '', cost: 0, run_id: ctx.run };
      try {
        const a = await ask(bid, e, q.question, m, { source: via });
        const hit = data.mentions(a, brand, url);
        Object.assign(rec, {
          answered: !!a.text, grounded: a.links.length > 0, named: hit.named, cited: hit.cited, position: hit.position, items: a.items ?? [], links: a.links.slice(0, 40), answer: a.text, cost: a.cost ?? 0,
          rivals: names.filter((n) => word(n).test(a.text)),
        });
        // Google showing no AI Overview is a real result. Another engine with nothing to say didn't answer.
        if (!a.text) { rec.error = e === 'ai_overview' ? 'No AI Overview shown' : 'No answer'; rec.failed = e !== 'ai_overview'; }
        row.status = rec.failed ? 'err' : a.text ? 'ok' : 'skip';
        if (!rec.failed) slow[e] = 0;
        broken = 0;
      } catch (err: any) {
        if (isPace(err)) { // not an answer and not a failure: this site carries on when the next page is free
          paced[site] = err?.until ?? (await paceUntil()) ?? new Date(Date.now() + 10 * 60_000);
          row.status = 'skip'; ctx.progress(out);
          continue;
        }
        rec.error = String(err?.message ?? err); rec.failed = true; row.status = 'err';
        const kind = failKind(err);
        // A new site's first pass (1.16.1): Google refusing Debug Chrome for now isn't a lasting block. The check stops
        // and carries on where it stopped once Google's break is over (input.fill), instead of going on without Google.
        if (firstPass && SITE[e] === 'google' && PAUSED_RE.test(rec.error))
          throw new Error(`${rec.error} The AI answers check carries on where it stopped after that (${out.asked} answer${out.asked === 1 ? '' : 's'} kept).`);
        if (kind === 'error' && ++broken >= 3) throw new Error(`The check stopped: ${rec.error} three times in a row. It isn’t counted as complete, so the questions it didn’t get to are asked tomorrow morning.`);
        const why = kind === 'timeout' && (slow[e] = (slow[e] ?? 0) + 1) >= 2 ? `it didn’t answer in time twice in a row (${rec.error})` : kind === 'blocked' ? rec.error : '';
        if (why) {
          blockedBy[site] = { why, after: done[site] ?? 0, of: qs.length };
          if (firstPass) blockedBy[site]!.kind = kind === 'timeout' ? 'timeout' : 'blocked';
          // A robot check on the free path (1.7.0): ask the owner to solve it before the next check.
          if (via === 'debug_chrome' && robot.isRobot(why)) await robot.raiseRobot(bid, site, ctx.run).catch(() => {});
          out.items.push({ k: 'note', text: `${SITE_NAME[site]} blocked us after ${done[site] ?? 0} of ${qs.length} questions: ${why}. Not asking it again in this check; its other questions are left out of the numbers.` });
        }
      }
      await S.saveAiRun(bid, rec);
      if (!rec.failed) { out.asked++; out.cost += rec.cost; if (rec.named) out.named++; if (rec.cited) out.cited++; } else out.failed = (out.failed ?? 0) + 1;
      if (engines.filter((x) => SITE[x] === site).at(-1) === e) done[site] = qi + 1;
      ctx.progress(out);
      const more = qi < qs.length - 1 || engines.indexOf(e) < engines.length - 1;
      const someoneLeft = engines.some((x) => !stopped(SITE[x]));
      if (via === 'debug_chrome' && more && someoneLeft) await pause(o.pauseMs ?? 15_000 + Math.random() * 15_000, ctx.signal);
    }
    if (!engines.some((x) => !stopped(SITE[x]))) break;
  }
  out.blocked = blockedBy;
  // In the first pass every question is asked on every site (1.17.0, owner's call 2026-12-12; 1.16.2: before half). A
  // site that refused us (a robot check, a rate limit, a login wall) fails the check with why. Its answers are kept;
  // after a robot check it carries on once the owner has solved it, asking only what's missing (input.carry); after
  // another block it tries again (input.fill). A site that was only slow doesn't fail it.
  const missing = firstPass ? Object.entries(blockedBy).filter(([, b]) => b!.kind === 'blocked') : [];
  if (missing.length) {
    const kept = out.asked + have.size;
    const wall = missing.find(([, b]) => robot.isRobot(b!.why));
    const what = missing.map(([k, b]) => `${SITE_NAME[k as 'google']} refused the AI answers check after ${b!.after} of ${b!.of} questions (${b!.why.replace(/\.$/, '')})`).join('; ')
      + `. ${kept} answer${kept === 1 ? '' : 's'} kept.`;
    throw new Error(wall ? `${robot.waitMessage(wall[0] as robot.RobotSite)} ${what}` : `${what} Flash never gets around a block: it tries again tomorrow morning, or press Try again.`);
  }
  // Google's pace (1.17.0): what was asked is kept, and the same check carries on when the next page is free.
  const pacedAt = Object.values(paced).sort((a, b) => a!.getTime() - b!.getTime())[0];
  if (pacedAt) {
    out.carried = await carryLater(ctx, 'ai_check', pacedAt);
    out.cost = Math.round(out.cost * 1000) / 1000;
    return { summary: carriedText(`AI answers check: ${out.asked + have.size} of ${qs.length * engines.length} answers in`, pacedAt), output: out };
  }
  // A new site's first pass (1.16.0): the first report needs real AI answers, so a check where no engine answered
  // fails with why, and the owner is asked ("Your first plan is stuck") instead of the report going on without them.
  if (site.first_pass === 'report' && !site.first_report_at && !out.asked && !have.size) {
    const why = Object.entries(blockedBy).map(([k, b]) => `${SITE_NAME[k as 'google']}: ${b!.why}`).join('; ');
    throw new Error(`No AI engine answered${why ? ` (${why})` : ''}. Flash never gets around a block: if Ready for you asks you to solve a check in Debug Chrome, do that, then press Try again.`);
  }
  // Every question was asked on every site that didn't block us: the check is complete (a crash or a stop never gets here).
  out.complete = true;
  await noteRepeatedBlocks(bid, blockedBy).catch((e) => ctx.log(`couldn’t leave the note about blocks: ${e.message}`));
  out.cost = Math.round(out.cost * 1000) / 1000;
  return {
    summary: `Asked ${qs.length} questions on ${engines.length} engines: named in ${out.named}, cited in ${out.cited} of ${out.asked} answers${out.cost ? ` · $${out.cost}` : ''}`
      + Object.entries(blockedBy).map(([k, b]) => ` · ${SITE_NAME[k as 'google']} blocked us after ${b!.after} of ${b!.of}`).join(''),
    output: out,
  };
}

/** A day as the owner reads it: "6 Dec". */
const dayLabel = (d: Date | string) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
export const BLOCK_NOTE_AFTER = 3;
/**
 * A site that blocked us in 3 complete checks in a row: one note in Ready for you (an update from Flash with Got it,
 * not a task), once per run of blocks (owner's call, 2026-12-06). No retry: it only says so, with what each check saw
 * and what the owner could do. `now` is this check's `blocked`; it isn't marked done yet.
 */
export async function noteRepeatedBlocks(bid: number, now: Blocked) {
  const before = await sql(`SELECT id, output, ended_at FROM runs WHERE business_id = $1 AND tool = 'seo' AND step = 'ai_check' AND status = 'done' ORDER BY id DESC LIMIT 30`, [bid]);
  for (const site of ['google', 'chatgpt'] as const) {
    if (!now[site]) continue;
    const streak: { at: Date | string; b: { why: string; after: number; of: number } }[] = [{ at: new Date(), b: now[site]! }];
    let first = 'now';
    for (const r of before) { const b = r.output?.blocked?.[site]; if (!b) break; streak.push({ at: r.ended_at, b }); first = String(r.id); }
    if (streak.length < BLOCK_NOTE_AFTER) continue;
    const key = `ai-blocked:${site}:${first}`;
    if ((await sql(`SELECT 1 FROM followups WHERE business_id = $1 AND context->>'key' = $2 LIMIT 1`, [bid, key])).length) continue;
    const name = SITE_NAME[site], other = site === 'google' ? 'ChatGPT' : 'Google';
    const since = dayLabel(streak.at(-1)!.at);
    const id = await store.addFollowUp(bid, { tool: 'seo', source: 'note', comment: '', items: [], context: { key, site }, title: `${name} has blocked the AI answers check ${streak.length} times in a row` });
    await store.patchFollowUp(bid, id, {
      status: 'done', done_at: new Date().toISOString(), seen: false,
      result: {
        short: `${name} has blocked the last ${streak.length} AI answers checks, so there are no new ${name} answers since ${since}`,
        checked: streak.slice().reverse().map((x) => `${dayLabel(x.at)}: after ${x.b.after} of ${x.b.of} questions, ${x.b.why.replace(/\.$/, '')}.`).join(' '),
        did: `Nothing: Flash doesn’t get around a block and doesn’t retry it. ${other} is still asked every 3 days, and the questions ${name} didn’t answer are left out of the numbers, not counted as “not named”. `
          + `If you want ${name} back: open debug Chrome (SEO & AEO → Setup) and look at what ${name} shows there, or connect DataForSEO or treg, which ask through their API (paid, only if you choose it). Or leave it as it is.`,
      },
    });
  }
}
