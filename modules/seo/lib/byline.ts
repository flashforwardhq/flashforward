// Who signs the pages: asked once for the whole site, used in every draft (SEO 1.22.0, owner's call 2026-12-17).
// The answer lives where the trust review keeps it (seo_trust, key `byline`), so Setup → Who stands behind the site
// shows it and can change it. Before this, a Game plan task that needed a byline asked on its own card and the answer
// stayed on that task, so every new page asked again.
//
// Nothing to migrate: settleByline() runs in plan() and before each task, so an install that already answered on a
// task's card gets that answer as its site-wide one, and its other open cards asking the same close by themselves.
import { q } from '../../../src/db.ts';
import * as store from '../../../src/store.ts';
import * as S from './store.ts';
import { BASE, askTrust, bylineAnswer, bylineKind } from './trust.ts';

const KEY = 'byline';
const cardId = (bid: number) => `t-seo-trust-${bid}-${KEY}`;

/** Is this Game plan question "who signs the page?" Flash marks it (`key`); a question from before 1.22.0 has no mark,
 *  so its words decide. Strict on purpose: a wrong match would answer another question with a name. */
export function isBylineAsk(ask: any): boolean {
  if (!ask) return false;
  if (ask.key) return ask.key === KEY;
  const s = String(ask.q ?? '').toLowerCase();
  return /^\s*(who|whose|(which|what) name)\b/.test(s) && /\bshould\b/.test(s)
    && /\b(sign|signs|signed|byline|bylines|made by|wrote|written by)\b/.test(s) && !/\bsign(s|ed)? (off|up|in)\b/.test(s)
    && /\b(pages?|guides?|articles?|posts?|comparisons?|tools?|blog|site|website)\b/.test(s)
    && !/\b(reviews?|testimonials?|quotes?|photos?|case stud(y|ies))\b/.test(s);
}

/** The owner's words are about that one page only, so they don't become the rule for the site. */
export const onlyThisPage = (a: string) => /\b(only|just)\s+(for\s+|on\s+)?(this|that)\b|\b(this|that)\s+(one|page|guide|article|post|comparison|tool)\s+only\b/i.test(a);
/** "Yes" or "use your suggestion" names nobody: it's an answer to that card, not a name for every page. */
const names = (a: string) => !/^\s*(yes|yep|ok|okay|sure|fine|go ahead|sounds good|use (your|the) suggestion|as you suggest(ed)?)\b[^a-z]*$/i.test(a);

/** Where the question stands. 'aside': asked and closed without an answer (discarded), so it isn't asked again. */
export async function bylineState(bid: number): Promise<'answered' | 'open' | 'aside' | 'new'> {
  if (await bylineAnswer(bid)) return 'answered';
  const cards = await store.listTasks(bid) as any[];
  if (cards.some((t) => t.status !== 'done' && ((t.flow === 'seo_trust' && t.trustKey === KEY) || (t.flow === 'seo_ask' && isBylineAsk({ q: t.title }))))) return 'open';
  const [row] = await q(`SELECT 1 FROM seo_trust WHERE business_id = $1 AND key = $2`, [bid, KEY]);
  return row ? 'aside' : 'new';
}

/** Keep the first answer as the site's. One that's there already stays: it changes in Setup, never by accident. */
async function keep(bid: number, answer: string) {
  const b = BASE[KEY];
  const [r] = await q(`INSERT INTO seo_trust (business_id, key, question, why, recommend, choices, section, answer, answered_at)
                       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now())
                       ON CONFLICT (business_id, key) DO UPDATE SET answer = EXCLUDED.answer, answered_at = now() WHERE seo_trust.answer IS NULL
                       RETURNING key`, [bid, KEY, b.q, b.why, b.recommend, JSON.stringify(b.choices ?? []), b.section, answer]);
  if (r) await closeCard(bid, cardId(bid), `Answered: ${answer.slice(0, 200)}`);
  return !!r;
}
async function closeCard(bid: number, id: string, note: string) {
  const t = (await store.listTasks(bid)).find((x: any) => x.id === id);
  if (t && t.status !== 'done') await store.setTask(bid, id, 'done', note);
}

/** The owner answered a task's own byline card. True: it's now how the whole site is signed. */
export async function keepByline(bid: number, ask: any, answer: string) {
  return isBylineAsk(ask) && !onlyThisPage(answer) && names(answer) && keep(bid, answer);
}

/** Answers given on tasks before 1.22.0: the one to use for the site, or '' when they disagree or name nobody (then
 *  Flash asks once, for the whole site, the next time a page needs it). */
async function earlierAnswer(bid: number) {
  const rows = await q(`SELECT ask FROM seo_tasks WHERE business_id = $1 AND ask->>'answer' IS NOT NULL ORDER BY ask->>'at' DESC NULLS LAST, id DESC`, [bid]);
  const all = rows.map((r: any) => r.ask).filter((a: any) => isBylineAsk(a) && !a.settled && !onlyThisPage(a.answer) && names(a.answer)).map((a: any) => String(a.answer));
  if (!all.length) return '';
  const kinds = new Set(await Promise.all(all.map((a) => bylineKind(bid, a))));
  if (kinds.size > 1 || kinds.has('none')) return ''; // "no name" on one page isn't a rule for the site
  const lead = (a: string) => a.toLowerCase().split(/[,(.:;]/)[0].trim();
  const agree = (a: string, b: string) => a.toLowerCase().includes(lead(b)) || b.toLowerCase().includes(lead(a));
  if (kinds.has('person') && !all.every((a) => agree(a, all[0]))) return ''; // two people
  // Said for every page: that's the rule. Else the latest that gives a role, else the fullest wording.
  const role = (a: string) => /,\s*\S/.test(a.replace(/,?\s*(by name|linked to\b.*)$/i, ''));
  return all.find((a) => /\b(every|all|always)\b/i.test(a)) ?? all.find(role) ?? all.reduce((a, b) => (b.length > a.length ? b : a));
}

/**
 * Bring everything in line with the owner's answer: pick up one given before 1.22.0, then every task still waiting on
 * the same question gets it and starts again, and its card closes. Safe to run any number of times. Returns how many
 * tasks it answered.
 */
export async function settleByline(bid: number): Promise<number> {
  let answer = await bylineAnswer(bid);
  if (!answer) { const a = await earlierAnswer(bid); if (a && await keep(bid, a)) answer = a; }
  const waiting = (await q(`SELECT id, ask FROM seo_tasks WHERE business_id = $1 AND status = 'you' AND ask->>'q' IS NOT NULL AND ask->>'answer' IS NULL AND ask->>'aside' IS NULL`, [bid]))
    .filter((t: any) => isBylineAsk(t.ask));
  if (!waiting.length) return 0;
  if (!answer) {
    // Tasks without a card of their own wait on the site's one question: it must be there, or they carry on unsigned.
    const shared = waiting.filter((t: any) => t.ask.shared);
    if (!shared.length) return 0;
    const st = await bylineState(bid);
    if (st === 'new') await askTrust(bid, { ...shared[0].ask, q: BASE[KEY].q, why: BASE[KEY].why, section: BASE[KEY].section, key: KEY });
    if (st === 'aside') for (const t of shared) await release(bid, Number(t.id), { aside: true }, 'No one signs it for now; Flash picks it up again');
    return 0;
  }
  for (const t of waiting) {
    await release(bid, Number(t.id), { answer, settled: true }, 'You already said who signs your pages; Flash picks it up again');
    if (!t.ask.shared) await closeCard(bid, `t-seo-ask-${bid}-${t.id}`, `Already answered: ${answer.slice(0, 200)}`);
  }
  return waiting.length;
}
const release = (bid: number, id: number, add: Record<string, unknown>, note: string) => S.mergeTask(bid, id, (t) =>
  t.status !== 'you' || t.ask?.answer ? {} : { status: 'todo', ask: { ...t.ask, ...add, at: new Date().toISOString() }, replied_at: new Date(), run_at: new Date(), note });

/** A task needs to know who signs: one question for the whole site, whichever task asks first. The others wait on it. */
export async function askByline(bid: number, id: number, ask: Record<string, unknown>) {
  await S.patchTask(bid, id, { status: 'you', ask: { ...ask, key: KEY, shared: true }, note: 'Waiting for who signs your pages: one question in Ready for you' });
  await settleByline(bid);
}

/** How pages are signed, for a draft's prompt. */
export async function bylineText(bid: number) {
  const a = await bylineAnswer(bid);
  if (!a) return (await bylineState(bid)) === 'aside'
    ? 'Bylines: the owner was asked and set the question aside. Leave pages unsigned and don\'t ask.'
    : 'Bylines: not decided yet. If this task needs one, ASK with "key": "byline"; the answer then signs every page.';
  const kind = await bylineKind(bid, a);
  return `Bylines: decided by the owner, in their words: “${a}”. ${kind === 'none' ? 'So no page carries one.'
    : `That signs every article, guide and comparison, and a free tool's "Made by" line, with exactly that name and role${kind === 'company' ? ' (the company, linked to the About page)' : ''}. Home, product, contact and legal pages carry none.`}
Never ask who signs a page. Only what the owner said about this one page (above) goes before it.`;
}
