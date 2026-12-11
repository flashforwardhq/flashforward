// Your business and Competitors: the work Flash does to learn a business. Both steps start from the
// dashboard (you're usually watching), so they run any hour, are tried once, and don't use the daily
// budget. Progress is saved as it happens, so a reload or a second tab shows the same live view.
//
//   read_site         the agent reads the website → facts in Your business (the interview asks about the gaps).
//                     The first time, it also adds the Flash task "Find your competitors" and starts it.
//   find_competitors  Claude searches the web → competitors for you to keep, remove or add to.
import { readSite, findCompetitors } from '../flash.ts';
import { startNow } from '../heartbeat.ts';
import * as store from '../store.ts';
import { writeDoc, today } from '../files.ts';
import type { Tool } from './types.ts';
import { APP_VERSION } from '../version.ts';

/** Queue a step for a business and start it now. */
export async function startStep(bid: number, step: 'read_site' | 'find_competitors', input: Record<string, unknown>, why: string) {
  return startNow(bid, 'business', step, input, why);
}

/** The task "Find your competitors", added once a business has a profile; it starts the search. */
export async function competitorTask(bid: number) {
  if (await store.findTask(bid, 'competitors')) return;
  const run = await startStep(bid, 'find_competitors', {}, 'After reading your website');
  await store.putTask(bid, {
    kind: 'decide', title: 'Find your competitors', position: 1,
    flow: 'competitors', tool: 'business', run, mins: 2,
    sub: 'Flash searches the web for the businesses your buyers compare you with. You keep the right ones and add any it missed.',
    unblocks: 'Social posts learns from what they post',
  });
}

export const business: Tool = {
  id: 'business',
  name: 'Your business',
  version: APP_VERSION, // part of the app: it moves with the app's version
  steps: {
    read_site: {
      label: 'Reading your website',
      anytime: true,
      timeoutMs: 6 * 60_000,
      async run({ business: bid, run, input, progress, signal }) {
        if (!bid) throw new Error('No business.');
        const url = String(input.url ?? '');
        const host = store.hostOf(url);
        const out = { url, host, name: '', line: '', items: [] as any[], facts: [] as any[], err: '', why: '' };
        const label = (src: string) => (src.startsWith('/') ? `${host}${src === '/' ? '' : src}` : src || host);
        await readSite(url, (e: any) => {
          if (e.t === 'note') out.items.push({ k: 'note', text: e.text });
          if (e.t === 'row') {
            const r = out.items.find((x) => x.id === e.id);
            if (r) r.status = e.status; else out.items.push({ k: 'row', id: e.id, label: e.label, target: e.target, tool: e.tool, status: e.status });
          }
          if (e.t === 'name') { out.name = String(e.name ?? ''); out.line = String(e.line ?? ''); }
          if (e.t === 'fact') out.facts.push({ section: e.section, text: e.text, src: label(String(e.source ?? '')), from: String(e.source ?? ''), guess: e.confidence === 'guess' });
          if (e.t === 'error') out.err = String(e.msg ?? '');
          if (e.t === 'why') out.why = String(e.msg ?? '');
          progress(out);
        }, signal);
        progress(out);
        // Keep what was found, even when stopped part-way.
        if (out.facts.length) {
          await store.saveSiteFacts(bid, out.facts);
          await writeDoc(bid, { module: 'business', kind: 'report', path: `business/${today()}-site-read.md`, run,
            title: `What Flash read on ${host}`, summary: `${out.facts.length} facts from ${host}`, body: siteReport(out) });
          if (out.line) await store.updateBusiness(bid, { line: out.line.slice(0, 120) });
          if (!signal.aborted) await competitorTask(bid);
        }
        if (!out.facts.length && out.err) throw new Error(out.err);
        // Nothing read and no error (1.14.0): say why, so the interview doesn't say only "Flash found nothing".
        if (!out.facts.length && !signal.aborted) throw new Error(`${out.why || `Flash couldn’t find anything about the business on ${host}.`} You can try another address, or tell Flash about the business yourself.`);
        const pages = out.items.filter((x) => x.k === 'row' && x.status === 'ok').length;
        return { summary: `Read ${host}: ${out.facts.length} facts from ${pages} page${pages === 1 ? '' : 's'}`, output: out };
      },
    },

    find_competitors: {
      label: 'Finding your competitors',
      anytime: true,
      timeoutMs: 6 * 60_000,
      async run({ business: bid, run, progress, signal }) {
        if (!bid) throw new Error('No business.');
        const b = (await store.getBusinessRow(bid))!;
        const known = await store.listCompetitors(bid);
        const out = { items: [] as any[], found: [] as any[], err: '' };
        const saving: Promise<unknown>[] = [];
        await findCompetitors({ name: b.name, site: b.site, facts: (await store.factsText(bid)).slice(0, 12000), known: known.map((r) => r.name) }, (e: any) => {
          if (e.t === 'note') out.items.push({ k: 'note', text: e.text });
          if (e.t === 'row') {
            const r = out.items.find((x) => x.id === e.id);
            if (r) r.status = e.status; else out.items.push({ k: 'row', id: e.id, label: e.label, target: e.target, tool: e.tool, status: e.status });
          }
          if (e.t === 'rival' && store.hostOf(String(e.site ?? '')) !== b.site) {
            // Saved as soon as it's found, so it shows up while Flash keeps searching.
            saving.push(store.addCompetitor(bid, e, 'found').then((id) => { if (id) { out.found.push({ id, name: e.name }); progress(out); } }, () => {}));
          }
          if (e.t === 'error') out.err = String(e.msg ?? '');
          progress(out);
        }, signal);
        await Promise.all(saving);
        progress(out);
        if (out.found.length) {
          const all = await store.listCompetitors(bid);
          const found = all.filter((r) => out.found.some((f) => f.id === r.id));
          await writeDoc(bid, { module: 'competitors', kind: 'report', path: `competitors/${today()}-search-${run}.md`, run,
            title: `Competitor search: ${found.length} found`, summary: found.map((r) => r.name).join(', '), body: searchReport(b.name, out.items, found) });
        }
        if (!out.found.length && out.err) throw new Error(out.err);
        return { summary: `Found ${out.found.length} competitor${out.found.length === 1 ? '' : 's'}`, output: out };
      },
    },
  },
};

// ---------------------------------------------------------------- the reports, as markdown
function trail(items: any[]) {
  return items.map((i) => (i.k === 'note' ? `- ${i.text}` : `  - ${i.tool === 'WebSearch' ? 'Searched' : 'Read'} ${i.tool === 'WebSearch' ? `“${i.label}”` : i.target}${i.status === 'err' ? ' (failed)' : ''}`)).join('\n');
}
function siteReport(out: any) {
  const by: Record<string, any[]> = {};
  for (const f of out.facts) (by[f.section] ??= []).push(f);
  return [`# What Flash read on ${out.host}`, '', `Read on ${today()}. ${out.line ? `In a line: ${out.line}` : ''}`, '',
    '## Facts', ...Object.entries(by).flatMap(([sec, fs]) => ['', `### ${store.sectionName(sec)}`, ...fs.map((f) => `- ${f.text}${f.guess ? ' *(guess)*' : ''} — ${f.src}`)]),
    '', '## How it read', trail(out.items)].join('\n');
}
function searchReport(name: string, items: any[], found: store.Rival[]) {
  return [`# Competitors of ${name}`, '', `Searched the web on ${today()}.`, '',
    ...found.flatMap((r) => [`## ${r.name}`, r.why, '', [r.site && `Website: https://${r.site}`, r.instagram && `Instagram: https://instagram.com/${r.instagram}`].filter(Boolean).join(' · ') || '(no website found)', '']),
    '## How it searched', trail(items)].join('\n');
}
