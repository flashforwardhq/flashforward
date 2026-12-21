// Creators (HireCreators test). Two sides, one install for now:
//
//   Sell   a creator made a video or asset with their own agent and tools. They pick that agent session, Flash reads
//          it and writes a style: a recipe (SKILL.md) the creator's agent can follow again for another business, the
//          inputs it needs, the tools it uses, where the creator decides, a sample. The creator sets a price and lists it.
//   Hire   a business browses listed styles and orders one with a brief. The creator accepts or declines.
//
// Next (not built yet): an accepted order starts a job, a background agent session on the creator's computer that
// follows the recipe, gets the business's details from its brain through the business's own agent, asks the creator
// only what it must, and delivers. Then the relay between two computers, then payment.
//
// On one install the creator is one business and the buyer another. Files: data/businesses/<creator>/creators/styles/<id>/.
import { copyFileSync, existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { config } from '../../src/config.ts';
import { extname, isAbsolute, join } from 'node:path';
import { q } from '../../src/db.ts';
import { writeFile, pathIn, mediaUrl } from '../../src/files.ts';
import type { Tool } from '../../src/tools/types.ts';
import { listSessions, condense, isSessionPath } from './lib/sessions.ts';
import * as job from './lib/job.ts';
import { startNow, stopRun } from '../../src/heartbeat.ts';
import * as store from '../../src/store.ts';
import { siteCall, SITE_CONNECTOR } from '../../src/online.ts';
import * as online from './lib/online.ts';

const MEDIA = /\.(mp4|mov|webm|m4v|gif|png|jpe?g|webp|mp3|wav|m4a)$/i;
const RECIPES = join(import.meta.dirname, 'recipes');
/** Ready-made recipes for styles FlashForward already has (Social posts → UGC hook…), by folder. */
function recipes(): { id: string; listing: any }[] {
  if (!existsSync(RECIPES)) return [];
  return readdirSync(RECIPES).filter((d) => existsSync(join(RECIPES, d, 'listing.json')) && existsSync(join(RECIPES, d, 'SKILL.md')))
    .map((id) => ({ id, listing: JSON.parse(readFileSync(join(RECIPES, id, 'listing.json'), 'utf8')) }));
}
const SKILL = readFileSync(join(import.meta.dirname, 'skills', 'onboard.md'), 'utf8');

const STYLE_SCHEMA = {
  type: 'object',
  required: ['title', 'line', 'makes', 'inputs', 'tools', 'steps', 'asks', 'autonomous', 'est_cost_usd', 'sample', 'recipe'],
  properties: {
    title: { type: 'string', description: 'A short name for the style, e.g. "Talking product unboxing"' },
    line: { type: 'string', description: 'One sentence a business reads: what it makes and why it works' },
    makes: { type: 'string', enum: ['video', 'image', 'audio', 'other'] },
    inputs: { type: 'array', items: { type: 'object', required: ['name', 'why', 'required'], properties: { name: { type: 'string' }, why: { type: 'string' }, required: { type: 'boolean' } } } },
    tools: { type: 'array', items: { type: 'object', required: ['name', 'kind', 'note'], properties: { name: { type: 'string' }, kind: { type: 'string', enum: ['model', 'api', 'mcp', 'app', 'script', 'other'] }, note: { type: 'string' } } } },
    steps: { type: 'array', items: { type: 'string' }, description: 'The workflow in 4 to 8 plain sentences, for the listing (no secret prompts)' },
    asks: { type: 'array', items: { type: 'object', required: ['when', 'question'], properties: { when: { type: 'string' }, question: { type: 'string' } } } },
    autonomous: { type: 'boolean', description: 'True if the session shows no decision only the creator could make' },
    est_cost_usd: { type: ['number', 'null'] },
    sample: { type: 'string', description: 'Full path of the final output from the media list, or "" if none fits' },
    recipe: { type: 'string', description: 'The SKILL.md, in Markdown' },
  },
};

type Style = Record<string, any>;
const COLS = `s.id, s.business_id, s.state, s.title, s.line, s.makes, s.inputs, s.tools, s.steps, s.asks, s.autonomous,
  s.est_cost_usd, s.price_inr, s.delivery, s.folder, s.sample, s.source, s.slug, s.online, s.online_url, s.options, s.created_at, s.updated_at`;
const withUrl = (s: Style) => ({ ...s, est_cost_usd: s.est_cost_usd == null ? null : Number(s.est_cost_usd),
  sampleUrl: s.sample ? mediaUrl(Number(s.business_id), s.sample) : '' });

async function myStyle(bid: number, id: unknown) {
  const [s] = await q(`SELECT ${COLS} FROM creator_styles s WHERE s.id = $1 AND s.business_id = $2`, [Number(id), bid]);
  if (!s) throw new Error('That style isn’t yours, or it’s gone.');
  return s;
}
const clean = (v: unknown, n = 400) => String(v ?? '').trim().slice(0, n);

export const creators: Tool = {
  id: 'creators',
  name: 'Creators',
  version: '1.0.0',
  requires: '1.16.0',
  steps: {
    onboard: {
      label: 'Turning your session into a style', thinks: true, manual: true, lane: 'long', timeoutMs: 15 * 60_000,
      async run(ctx) {
        const bid = ctx.business!;
        const path = String(ctx.input?.session ?? '');
        if (!isSessionPath(path) || !existsSync(path)) throw new Error('Pick one of the agent sessions on this computer.');
        const out: any = { stage: 'Reading the session' };
        ctx.progress(out);
        const { text, media, folder } = condense(path);
        if (text.length < 400) throw new Error('That session is too short to learn a workflow from.');
        const extra = clean(ctx.input?.note, 1000);
        out.stage = 'Writing the recipe';
        ctx.progress(out);
        const r = await ctx.think({
          prompt: `${SKILL}\n\n---\nThe session ran in \`${folder || 'an unknown folder'}\`.\n` +
            `Media files the session mentions that still exist, newest first (pick the final output for \`sample\`):\n` +
            `${media.length ? media.map((m) => `- ${m}`).join('\n') : '- (none found)'}\n` +
            (extra ? `\nWhat the creator says about it (their words, about the style): ${extra}\n` : '') +
            `\nRead session.md and answer with the JSON.`,
          files: { 'session.md': text },
          tools: 'Read',
          outputSchema: STYLE_SCHEMA,
        });
        if (!r.ok) throw new Error(r.error || 'The agent didn’t finish.');
        let s: any;
        try { s = JSON.parse(r.text); } catch { throw new Error('The agent’s answer wasn’t readable. Try again.'); }
        const [row] = await q(`INSERT INTO creator_styles (business_id, title, line, makes, inputs, tools, steps, asks, autonomous, est_cost_usd, source)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
        [bid, clean(s.title, 80), clean(s.line), s.makes || 'video', JSON.stringify(s.inputs ?? []), JSON.stringify(s.tools ?? []),
          JSON.stringify(s.steps ?? []), JSON.stringify(s.asks ?? []), !!s.autonomous, typeof s.est_cost_usd === 'number' ? s.est_cost_usd : null, path]);
        const dir = `creators/styles/${row.id}`;
        writeFile(bid, `${dir}/SKILL.md`, String(s.recipe ?? ''));
        writeFile(bid, `${dir}/source.md`, `<!-- condensed from ${path} -->\n${text}`);
        // The sample: what the creator named, else what the agent picked from the media the session mentions.
        const pick = [ctx.input?.sample, s.sample].map((x) => String(x ?? '')).find((f) => f && media.concat(String(ctx.input?.sample ?? '')).includes(f) && existsSync(f) && statSync(f).isFile());
        let sample = '';
        if (pick) { sample = `${dir}/sample${extname(pick).toLowerCase()}`; writeFile(bid, sample, ''); copyFileSync(pick, pathIn(bid, sample)); }
        await q('UPDATE creator_styles SET folder = $2, sample = $3 WHERE id = $1', [row.id, dir, sample]);
        return { summary: `Wrote the style “${clean(s.title, 80)}”`, output: { style: Number(row.id) } };
      },
    },
    // One turn of an order's job (lib/job.ts): the first, or the creator's reply. Runs in the creator's workspace.
    job: {
      label: 'Making an order', thinks: true, manual: true, anytime: true, lane: 'long', timeoutMs: 3 * 60 * 60_000,
      run: (ctx) => job.turn(ctx, Number(ctx.input?.order), String(ctx.input?.message ?? '')),
    },
  },

  async state(bid) {
    const mine = await q(`SELECT ${COLS} FROM creator_styles s WHERE s.business_id = $1 ORDER BY s.created_at DESC`, [bid]);
    const market = await q(`SELECT ${COLS}, b.name AS creator FROM creator_styles s JOIN businesses b ON b.id = s.business_id
      WHERE s.state = 'listed' AND s.business_id <> $1 ORDER BY s.updated_at DESC LIMIT 60`, [bid]);
    const incoming = await q(`SELECT o.*, s.title AS style, COALESCE(b.name, '@' || NULLIF(o.buyer_name, ''), 'a buyer') AS buyer FROM creator_orders o JOIN creator_styles s ON s.id = o.style_id
      LEFT JOIN businesses b ON b.id = o.buyer_id WHERE s.business_id = $1 ORDER BY o.created_at DESC LIMIT 50`, [bid]);
    const outgoing = await q(`SELECT o.*, s.title AS style, s.makes, b.name AS creator FROM creator_orders o JOIN creator_styles s ON s.id = o.style_id
      JOIN businesses b ON b.id = s.business_id WHERE o.buyer_id = $1 ORDER BY o.created_at DESC LIMIT 50`, [bid]);
    const [onb] = await q(`SELECT id, status FROM runs WHERE tool = 'creators' AND step = 'onboard' AND business_id = $1
      AND status IN ('queued', 'running') ORDER BY id DESC LIMIT 1`, [bid]);
    for (const o of outgoing) o.deliveredUrl = o.delivered ? mediaUrl(bid, o.delivered) : '';
    const [conn] = await q(`SELECT status, account, data FROM connectors WHERE business_id = $1 AND id = $2`, [bid, SITE_CONNECTOR]);
    const site = conn?.status === 'on' ? { on: true, account: conn.account, handle: conn.data?.handle ?? '', x: conn.data?.x ?? '' } : { on: false };
    return { mine: mine.map(withUrl), market: market.map(withUrl), incoming, outgoing, onboarding: onb ? Number(onb.id) : 0, site };
  },

  routes: {
    /** Styles FlashForward already makes that have a recipe for jobs (for "Add a style"). */
    recipes: async (bid) => {
      const have = await q(`SELECT origin FROM creator_styles WHERE business_id = $1`, [bid]);
      return { recipes: recipes().map((r) => ({ id: r.id, title: r.listing.title, line: r.listing.line, from: r.listing.from,
        added: have.some((h: any) => h.origin === `social:${r.listing.from}`) })) };
    },
    /** Add one as a style: its recipe, its listing, and a sample made with its own maker (free, about 10 s). */
    addRecipe: async (bid, b) => {
      const r = recipes().find((x) => x.id === String(b.id));
      if (!r) throw new Error('No such recipe.');
      const L = r.listing;
      const [biz] = await q('SELECT name FROM businesses WHERE id = $1', [bid]);
      const [row] = await q(`INSERT INTO creator_styles (business_id, title, line, makes, inputs, tools, steps, asks, autonomous, est_cost_usd, workspace, origin)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING id`,
      [bid, L.title, L.line, L.makes, JSON.stringify(L.inputs), JSON.stringify(L.tools), JSON.stringify(L.steps), JSON.stringify(L.asks),
        !!L.autonomous, L.est_cost_usd ?? null, config.root, `social:${L.from}`]);
      const dir = `creators/styles/${row.id}`;
      writeFile(bid, `${dir}/SKILL.md`, readFileSync(join(RECIPES, r.id, 'SKILL.md'), 'utf8'));
      let sample = '';
      const S = L.sample;
      if (S && existsSync(join(RECIPES, r.id, 'make.mjs'))) {
        sample = `${dir}/sample.mp4`;
        writeFile(bid, sample, '');
        try {
          await promisify(execFile)(process.execPath, [join(RECIPES, r.id, 'make.mjs'), '--clip', S.clip, '--hook', S.hook, ...(S.sub ? ['--sub', S.sub] : []),
            '--ending', S.ending, '--cta', S.cta, '--brand', String(biz?.name ?? 'Your brand'), '--color', S.color, '--out', pathIn(bid, sample)], { timeout: 120_000 });
        } catch (e: any) { sample = ''; console.error(`[creators] sample for ${r.id}: ${e.message}`); }
      }
      await q('UPDATE creator_styles SET folder = $2, sample = $3 WHERE id = $1', [row.id, dir, sample]);
      return { id: Number(row.id) };
    },
    /** The agent sessions on this computer, newest first (for "Add a style"). */
    sessions: async () => ({ sessions: listSessions(30) }),
    saveStyle: async (bid, b) => {
      await myStyle(bid, b.id);
      const price = b.price === '' || b.price == null ? null : Math.max(0, Math.round(Number(b.price)));
      if (price != null && !Number.isFinite(price)) throw new Error('The price should be a number of rupees.');
      await q(`UPDATE creator_styles SET title = $2, line = $3, price_inr = $4, delivery = $5, updated_at = now() WHERE id = $1`,
        [Number(b.id), clean(b.title, 80), clean(b.line), price, clean(b.delivery, 80)]);
      // A new sample: a picture, video or sound file on this computer (the creator's own), copied into the style's folder.
      const file = clean(b.sample, 1000);
      if (file) {
        if (!isAbsolute(file) || !MEDIA.test(file) || !existsSync(file) || !statSync(file).isFile()) throw new Error('The sample should be the full path of a video, picture or sound file on this computer.');
        const s = await myStyle(bid, b.id);
        const rel = `${s.folder}/sample${extname(file).toLowerCase()}`;
        writeFile(bid, rel, ''); copyFileSync(file, pathIn(bid, rel));
        await q('UPDATE creator_styles SET sample = $2 WHERE id = $1', [s.id, rel]);
      }
      return { ok: true };
    },
    listStyle: async (bid, b) => {
      const s = await myStyle(bid, b.id);
      if (b.on && (!s.title || s.price_inr == null)) throw new Error('Give it a name and a price before listing it.');
      await q(`UPDATE creator_styles SET state = $2, updated_at = now() WHERE id = $1`, [s.id, b.on ? 'listed' : 'paused']);
      return { ok: true };
    },
    deleteStyle: async (bid, b) => {
      const s = await myStyle(bid, b.id);
      const [busy] = await q(`SELECT 1 FROM creator_orders WHERE style_id = $1 AND state IN ('accepted', 'working', 'waiting', 'preview')`, [s.id]);
      if (busy) throw new Error('This style has an order in progress. Finish or cancel it first.');
      await q('DELETE FROM creator_styles WHERE id = $1', [s.id]);
      return { ok: true };
    },
    order: async (bid, b) => {
      const [s] = await q(`SELECT id, business_id, price_inr FROM creator_styles WHERE id = $1 AND state = 'listed'`, [Number(b.style)]);
      if (!s) throw new Error('That style isn’t available any more.');
      if (Number(s.business_id) === bid) throw new Error('That’s your own style.');
      const brief = clean(b.brief, 4000);
      if (brief.length < 10) throw new Error('Say a little about what you want made.');
      const [o] = await q(`INSERT INTO creator_orders (style_id, buyer_id, brief, price_inr) VALUES ($1, $2, $3, $4) RETURNING id`, [s.id, bid, brief, s.price_inr]);
      return { id: Number(o.id) };
    },
    answer: async (bid, b) => {
      const [o] = await q(`SELECT o.id, o.state, o.remote_id FROM creator_orders o JOIN creator_styles s ON s.id = o.style_id WHERE o.id = $1 AND s.business_id = $2`, [Number(b.id), bid]);
      if (!o) throw new Error('That request isn’t for one of your styles.');
      if (o.state !== 'requested') throw new Error('You’ve already answered this one.');
      // An order from flashforward.site: the buyer's page says it first (if the site can't be reached, nothing changes).
      if (o.remote_id) await siteCall(bid, 'state', { id: o.remote_id, state: b.accept ? 'accepted' : 'declined', note: clean(b.note, 600) });
      await q(`UPDATE creator_orders SET state = $2, note = $3, updated_at = now() WHERE id = $1`, [o.id, b.accept ? 'accepted' : 'declined', clean(b.note, 600)]);
      await store.setTask(bid, online.orderTask(Number(o.id)), 'done', b.accept ? 'Accepted' : 'Declined').catch(() => {});
      if (!b.accept) return { ok: true };
      // Accepting starts the job: its folder, then its first turn in the background.
      try { await job.prepare(bid, Number(o.id)); }
      catch (e: any) { await job.say(Number(o.id), 'note', e.message); return { ok: true, job: Number(o.id) }; }
      await startNow(bid, 'creators', 'job', { order: Number(o.id) }, 'You accepted an order');
      return { ok: true, job: Number(o.id) };
    },
    /** One order's job: the order, its chat, the run going now, and Allow / Deny cards waiting for the creator. */
    job: async (bid, b) => {
      const id = Number(b.id);
      const [o] = await q(`SELECT o.*, s.title AS style, s.business_id AS creator, s.est_cost_usd, COALESCE(bu.name, '@' || NULLIF(o.buyer_name, ''), 'a buyer') AS buyer FROM creator_orders o
        JOIN creator_styles s ON s.id = o.style_id LEFT JOIN businesses bu ON bu.id = o.buyer_id WHERE o.id = $1 AND s.business_id = $2`, [id, bid]);
      if (!o) throw new Error('That order isn’t for one of your styles.');
      const msgs = await q('SELECT id, who, text, at FROM creator_job_msgs WHERE order_id = $1 ORDER BY id', [id]);
      const [run] = await q(`SELECT id, status FROM runs WHERE tool = 'creators' AND step = 'job' AND business_id = $1 AND input->>'order' = $2
        AND status IN ('queued', 'running') ORDER BY id LIMIT 1`, [bid, String(id)]);
      const permits = await q(`SELECT * FROM permits WHERE business_id = $1 AND scope = $2 ORDER BY id DESC LIMIT 20`, [bid, job.scopeOf(id)]);
      return { order: { ...o, resultUrl: o.result ? mediaUrl(bid, o.result) : '', inbox: o.job_dir ? pathIn(bid, `${o.job_dir}/inbox`) : '' },
        msgs, run: run ? { id: Number(run.id), status: run.status } : null, permits: permits.reverse() };
    },
    /** The creator's reply in the job's chat: the next turn resumes the same session. */
    say: async (bid, b) => {
      const id = Number(b.id);
      const text = clean(b.text, 8000);
      const [o] = await q(`SELECT o.state FROM creator_orders o JOIN creator_styles s ON s.id = o.style_id WHERE o.id = $1 AND s.business_id = $2`, [id, bid]);
      if (!o) throw new Error('That order isn’t for one of your styles.');
      if (['delivered', 'cancelled', 'declined', 'requested'].includes(o.state)) throw new Error('This order isn’t being made.');
      if (!text) throw new Error('Write something first.');
      await job.say(id, 'creator', text);
      // Back to making it (from "ready to check" too: the creator asked for changes).
      if (o.state === 'preview') await q(`UPDATE creator_orders SET state = 'waiting', result = '' WHERE id = $1`, [id]);
      return { run: await startNow(bid, 'creators', 'job', { order: id, message: text }, 'You answered the job') };
    },
    /** Start (or restart) the job's first turn: for an order accepted before jobs existed, or one that couldn't start. */
    startJob: async (bid, b) => {
      const id = Number(b.id);
      const [o] = await q(`SELECT o.state, o.job_dir FROM creator_orders o JOIN creator_styles s ON s.id = o.style_id WHERE o.id = $1 AND s.business_id = $2`, [id, bid]);
      if (!o || o.state !== 'accepted') throw new Error('Only an accepted order that hasn’t started can be started.');
      if (!o.job_dir) await job.prepare(bid, id);
      return { run: await startNow(bid, 'creators', 'job', { order: id }, 'You started the job') };
    },
    stopJob: async (bid, b) => {
      const [run] = await q(`SELECT id FROM runs WHERE tool = 'creators' AND step = 'job' AND business_id = $1 AND input->>'order' = $2
        AND status IN ('queued', 'running') ORDER BY id LIMIT 1`, [bid, String(Number(b.id))]);
      if (!run) throw new Error('Nothing is running for this order.');
      await stopRun(Number(run.id), bid);
      return { ok: true };
    },
    deliver: async (bid, b) => { await job.deliver(bid, Number(b.id), clean(b.note, 600)); return { ok: true }; },
    /** Put a style on flashforward.site (or update it there): its public listing, sample and how people get it. */
    publish: async (bid, b) => online.publish(bid, await myStyle(bid, b.id), b),
    unpublish: async (bid, b) => {
      const s = await myStyle(bid, b.id);
      if (s.slug) await siteCall(bid, 'unpublish', { slug: s.slug });
      await q('UPDATE creator_styles SET online = false, updated_at = now() WHERE id = $1', [s.id]);
      return { ok: true };
    },
    cancel: async (bid, b) => {
      const n = await q(`UPDATE creator_orders SET state = 'cancelled', updated_at = now() WHERE id = $1 AND buyer_id = $2 AND state IN ('requested', 'accepted') RETURNING id`, [Number(b.id), bid]);
      if (!n.length) throw new Error('That order can’t be cancelled now.');
      return { ok: true };
    },
  },
};
