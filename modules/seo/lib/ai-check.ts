// The AI answers reading: every approved buyer question asked once on each engine (Google's AI Overview, AI Mode,
// ChatGPT), logged out, the same wording every time. Plain code asks and scores; no Claude. Named = one of the business's
// names in the answer (S.brandNames: "Pillar", "Pillar AI", its domain; set in Settings); position = its place when
// the answer is a numbered list; cited = a link to its site among the sources; rivals = competitors named. The raw answer is kept, so the
// scoring can be done again later without asking again. See modules/seo/skills/ai-answers.md.
import * as store from '../../../src/store.ts';
import type { StepContext } from '../../../src/tools/types.ts';
import * as S from './store.ts';
import * as data from './data.ts';
import * as dbg from './debug-chrome.ts';

export const ENGINE_NAME: Record<data.AiEngine, string> = { ai_overview: 'Google AI Overview', ai_mode: 'Google AI Mode', chatgpt: 'ChatGPT' };
const ENGINES: data.AiEngine[] = ['ai_overview', 'ai_mode', 'chatgpt'];
const pause = (ms: number, signal: AbortSignal) => new Promise<void>((ok) => { const t = setTimeout(ok, ms); signal.addEventListener('abort', () => { clearTimeout(t); ok(); }, { once: true }); });
const word = (s: string) => new RegExp(`\\b${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');

/** Which way to ask: the one given, else a paid key, else debug Chrome. */
export async function aiSource(bid: number, want?: string): Promise<data.Source | null> {
  const c = await data.connected(bid);
  if (want === 'dataforseo' || want === 'treg') return c[want] ? want : null;
  if (want !== 'debug_chrome' && (c.dataforseo || c.treg)) return c.dataforseo ? 'dataforseo' : 'treg';
  return 'debug_chrome';
}

export async function runAiCheck(ctx: StepContext) {
  const bid = ctx.business!;
  const qs = await S.liveQuestions(bid);
  if (!qs.length) throw new Error('No buyer questions yet. Approve the ones keyword research proposes, or add your own on the Keywords tab.');
  const [site, biz, rivals] = await Promise.all([S.getSite(bid), store.getBusinessRow(bid), store.listCompetitors(bid)]);
  const url = site.url || biz?.site || '';
  const brand = await S.brandNames(bid); // "Pillar", "Pillar AI", its domain… (Setup → Settings)
  const m = data.marketOf(site.goals?.market);
  const via = await aiSource(bid, ctx.input?.source as string | undefined);
  if (!via) throw new Error('That source isn’t connected.');
  if (via === 'debug_chrome') await dbg.launch();
  const engines = (Array.isArray(ctx.input?.engines) ? ctx.input.engines : ENGINES).filter((e: string) => ENGINES.includes(e as data.AiEngine)) as data.AiEngine[];
  const names = rivals.filter((r: any) => r.status !== 'dropped' && r.name).map((r: any) => String(r.name));

  const out: any = { items: [], source: via, asked: 0, named: 0, cited: 0, cost: 0 };
  out.items.push({ k: 'note', text: `Asking ${qs.length} question${qs.length > 1 ? 's' : ''} on ${engines.map((e) => ENGINE_NAME[e]).join(', ')} through ${data.SOURCE_NAME[via]}${via === 'debug_chrome' ? ', logged out, a little apart like a person' : ''}` });
  ctx.progress(out);
  const stopped = new Set<data.AiEngine>();
  for (const [qi, q] of qs.entries()) {
    for (const e of engines) {
      if (ctx.signal.aborted) throw new Error('Stopped.');
      const row = { k: 'row', id: `${q.id}:${e}`, label: q.question, target: ENGINE_NAME[e], tool: ENGINE_NAME[e], status: 'run' };
      out.items.push(row); ctx.progress(out);
      if (stopped.has(e)) { row.status = 'err'; ctx.progress(out); continue; }
      const rec: S.AiRun = { question_id: q.id, engine: e, source: via, answered: false, grounded: false, named: false, cited: false, rivals: [], links: [], answer: '', error: '', cost: 0, run_id: ctx.run };
      try {
        const a = await data.aiAnswer(bid, e, q.question, m, { source: via });
        const hit = data.mentions(a, brand, url);
        Object.assign(rec, {
          answered: !!a.text, grounded: a.links.length > 0, named: hit.named, cited: hit.cited, position: hit.position, items: a.items ?? [], links: a.links.slice(0, 40), answer: a.text, cost: a.cost ?? 0,
          rivals: names.filter((n) => word(n).test(a.text)),
        });
        if (!a.text) rec.error = e === 'ai_overview' ? 'No AI Overview shown' : 'No answer';
        row.status = a.text ? 'ok' : 'skip';
      } catch (err: any) {
        rec.error = err.message; row.status = 'err';
        // A bot check or a login wall: stop asking that engine for the rest of this run. Flash never gets around a check.
        if (/instead of results|message box|log in|bot check|captcha/i.test(err.message)) { stopped.add(e); out.items.push({ k: 'note', text: `${ENGINE_NAME[e]} stopped answering (${err.message}). Skipping it for the rest of this run.` }); }
      }
      await S.saveAiRun(bid, rec);
      out.asked++; out.cost += rec.cost; if (rec.named) out.named++; if (rec.cited) out.cited++;
      ctx.progress(out);
      if (via === 'debug_chrome' && !(qi === qs.length - 1 && e === engines.at(-1))) await pause(15_000 + Math.random() * 15_000, ctx.signal);
    }
  }
  out.cost = Math.round(out.cost * 1000) / 1000;
  return {
    summary: `Asked ${qs.length} questions on ${engines.length} engines: named in ${out.named}, cited in ${out.cited} of ${out.asked} answers${out.cost ? ` · $${out.cost}` : ''}`,
    output: out,
  };
}
