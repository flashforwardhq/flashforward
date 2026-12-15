// FlashForward's own tools for chats (app 1.16.2): Flash acts on the app's data through tools, then replies.
//
// Why: a chat used to answer once with the changes it wanted, and plain code then filtered or rewrote them without
// telling it, so Flash could say "I've moved it" when nothing moved (2026-12-15, the Mehbooba profile). Now:
//   1. A chat turn opens a session here with the kits it may use (today: `facts`, Your business).
//   2. The agent CLI gets them as MCP tools (src/app-tools-mcp.ts, started by the CLI; brain.ts wires it for Claude
//      Code, Codex and Antigravity). Each call comes back here (POST /api/app-tool, local, per-process token).
//   3. A tool does it or refuses out loud, and says which: the agent sees the real outcome before it writes its reply.
//   4. The session's receipts (what really changed, in the owner's words) are what the chat shows, not the agent's text.
// Rules live in the tools. Nothing here sends anything out of FlashForward: posting and publishing stay approvals.
import { randomBytes } from 'node:crypto';
import { q } from './db.ts';
import * as store from './store.ts';

export const APP_TOOLS_TOKEN = randomBytes(24).toString('hex');

export type ToolDef = { name: string; description: string; inputSchema: Record<string, unknown> };
export type Receipt = { op: 'add' | 'change' | 'move' | 'remove'; section: string; text: string; from?: string; before?: string };
export type Ask = { q: string; options: string[] };
type Session = { bid: number; kits: string[]; src: string; receipts: Receipt[]; asks: Ask[]; at: number };
type Tool = ToolDef & { kit: string; run: (s: Session, input: any) => Promise<string> };

const sessions = new Map<string, Session>();
const SECTIONS = store.SECTIONS.filter((s) => s !== 'competitors') as string[];
const NAMES: Record<string, string> = { about: 'What you do', sell: 'What you sell', buyers: 'Who buys', voice: 'How you sound',
  proof: 'Proof and stories', must: 'Must include', never: 'Never say', channels: 'Where to find you' };
const sectionName = (s: string) => NAMES[s] ?? s;

class Refused extends Error {}
const refuse = (why: string): never => { throw new Refused(why); };
const cleanText = (v: unknown) => {
  const t = typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '';
  if (!t) refuse('The fact’s text is empty.');
  if (t.length > 500) refuse('Keep a fact under 500 characters; split it into several.');
  return t;
};
const section = (v: unknown) => {
  const s = String(v ?? '');
  if (!SECTIONS.includes(s)) refuse(`Unknown section "${s}". Use one of: ${SECTIONS.join(', ')}.`);
  return s;
};
async function factOf(s: Session, id: unknown) {
  const n = Number(id);
  const [f] = Number.isInteger(n) ? await q('SELECT id, section, text, position FROM facts WHERE business_id = $1 AND id = $2', [s.bid, n]) : [];
  if (!f) refuse(`There is no fact #${String(id)} in this business’s profile. Use the ids listed in the profile you were given.`);
  if (f.section === 'competitors') refuse('Competitors are managed on the Competitors page, not here.');
  return f as { id: number; section: string; text: string; position: number };
}
const dupe = async (bid: number, sec: string, text: string, except = 0) =>
  (await q('SELECT 1 FROM facts WHERE business_id = $1 AND section = $2 AND lower(text) = lower($3) AND id <> $4', [bid, sec, text, except])).length > 0;

const TOOLS: Tool[] = [
  {
    kit: 'facts', name: 'add_fact',
    description: 'Save a new fact to the business profile (Your business). Use it for clear information the owner stated or confirmed. One fact per call: short, standalone, plain language.',
    inputSchema: { type: 'object', properties: { section: { type: 'string', enum: SECTIONS }, text: { type: 'string' } }, required: ['section', 'text'] },
    async run(s, a) {
      const sec = section(a.section), text = cleanText(a.text);
      if (await dupe(s.bid, sec, text)) return `Already saved in ${sectionName(sec)}: nothing to add.`;
      const [r] = await q(`INSERT INTO facts (business_id, section, text, src, learned, position)
        SELECT $1, $2, $3, $4, true, coalesce(max(position) + 1, 0) FROM facts WHERE business_id = $1 AND section = $2 RETURNING id`, [s.bid, sec, text, s.src]);
      s.receipts.push({ op: 'add', section: sec, text });
      return `Added fact #${r.id} to ${sectionName(sec)}.`;
    },
  },
  {
    kit: 'facts', name: 'change_fact',
    description: 'Correct a fact\'s text, or move it to another section (for example from Never say to Must include when the owner says it was put in the wrong list), or both. Give the fact\'s id from the profile.',
    inputSchema: { type: 'object', properties: { id: { type: 'integer' }, text: { type: 'string', description: 'The new text; leave out to keep it.' }, section: { type: 'string', enum: SECTIONS, description: 'The section to move it to; leave out to keep it.' } }, required: ['id'] },
    async run(s, a) {
      const f = await factOf(s, a.id);
      const text = a.text === undefined || a.text === null || a.text === '' ? f.text : cleanText(a.text);
      const sec = a.section ? section(a.section) : f.section;
      if (text === f.text && sec === f.section) return `Fact #${f.id} already says that, in ${sectionName(sec)}: nothing changed.`;
      if (await dupe(s.bid, sec, text, f.id)) {
        await q('DELETE FROM facts WHERE id = $1', [f.id]);
        s.receipts.push({ op: 'remove', section: f.section, text: f.text });
        return `${sectionName(sec)} already had that fact, so #${f.id} was removed as a duplicate.`;
      }
      const moved = sec !== f.section;
      await q(`UPDATE facts SET text = $2, section = $3, src = $4, guess = false, learned = true,
        position = CASE WHEN $5 THEN (SELECT coalesce(max(position) + 1, 0) FROM facts WHERE business_id = $6 AND section = $3) ELSE position END
        WHERE id = $1`, [f.id, text, sec, s.src, moved, s.bid]);
      s.receipts.push(moved ? { op: 'move', section: sec, text, from: f.section, ...(text !== f.text ? { before: f.text } : {}) } : { op: 'change', section: sec, text, before: f.text });
      return moved ? `Moved fact #${f.id} from ${sectionName(f.section)} to ${sectionName(sec)}${text !== f.text ? ', with the new text' : ''}.` : `Changed fact #${f.id} in ${sectionName(sec)}.`;
    },
  },
  {
    kit: 'facts', name: 'remove_fact',
    description: 'Remove a fact from the business profile: when the owner says it is wrong, no longer true, or was saved by mistake. Give the fact\'s id from the profile.',
    inputSchema: { type: 'object', properties: { id: { type: 'integer' } }, required: ['id'] },
    async run(s, a) {
      const f = await factOf(s, a.id);
      await q('DELETE FROM facts WHERE id = $1', [f.id]);
      s.receipts.push({ op: 'remove', section: f.section, text: f.text });
      return `Removed fact #${f.id} from ${sectionName(f.section)}.`;
    },
  },
  {
    kit: 'ask', name: 'ask_owner',
    description: 'Ask the owner a question with a few short answers to pick from: the chat shows it as a card with a button for each answer and a box for their own. Use it when they need to choose (for example which of two prices is right). Ask one question per turn, then end your reply briefly without repeating it.',
    inputSchema: { type: 'object', properties: { question: { type: 'string' }, options: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 5 } }, required: ['question', 'options'] },
    async run(s, a) {
      const q = typeof a.question === 'string' ? a.question.trim().slice(0, 300) : '';
      const options = (Array.isArray(a.options) ? a.options : []).map((o: unknown) => String(o ?? '').trim().slice(0, 80)).filter(Boolean).slice(0, 5);
      if (!q) refuse('The question is empty.');
      if (options.length < 2) refuse('Give at least two answers to pick from.');
      if (s.asks.length) refuse('You already asked a question this turn; ask one at a time.');
      s.asks.push({ q, options });
      return 'The owner sees the question with those answers and a box for their own. Their answer comes as their next message.';
    },
  },
];

/** What the agent is told about the business profile: every fact with the id the tools take, by section. */
export async function factsForTools(bid: number) {
  const rows = await q(`SELECT id, section, text, guess FROM facts WHERE business_id = $1 AND section <> 'competitors' ORDER BY section, position, id`, [bid]);
  return SECTIONS.map((sec) => {
    const list = rows.filter((r) => r.section === sec);
    return `${sectionName(sec)} (section ${sec}):\n${list.length ? list.map((r) => `- #${r.id} ${r.text}${r.guess ? ' (a guess, not confirmed)' : ''}`).join('\n') : '- (nothing yet)'}`;
  }).join('\n');
}

/** How a chat asks the owner to choose (the ask kit). */
export const ASK_RULES = `When the owner needs to choose between a few answers, call ask_owner with the question and 2 to 5 short answers instead of listing them in your text.`;

/** How a chat should use the tools: said once, in every prompt that gets them. */
export const TOOL_RULES = `You can change the business profile yourself with the tools add_fact, change_fact and remove_fact. Make every change the owner's message calls for with them before you write your answer, and in your answer say only what the tools confirmed: a tool's result says whether it worked. If a tool refused, say so plainly and what the owner can do. When the owner says something was put in the wrong place, move it with change_fact; when they say it's wrong or unwanted, remove it. Refer to facts by their text, never by their #id.`;

/** A chat turn starts: the tools it may use (for the agent CLI) and the session they act in. */
export function openSession(bid: number, kits: string[], src = 'Your answer to Flash') {
  for (const [id, s] of sessions) if (Date.now() - s.at > 30 * 60_000) sessions.delete(id); // a turn left behind
  const id = randomBytes(12).toString('hex');
  const s: Session = { bid, kits, src, receipts: [], asks: [], at: Date.now() };
  sessions.set(id, s);
  const tools = TOOLS.filter((t) => kits.includes(t.kit)).map(({ name, description, inputSchema }) => ({ name, description, inputSchema }));
  return { id, tools, receipts: () => s.receipts, asks: () => s.asks, close: () => { sessions.delete(id); return s.receipts; } };
}

/** A tool call from the MCP helper. Never throws: a refusal is an answer the agent reads. */
export async function callTool(session: string, name: string, input: unknown): Promise<{ text: string; isError: boolean }> {
  const s = sessions.get(session);
  if (!s) return { text: 'This chat turn has ended; nothing was changed.', isError: true };
  const t = TOOLS.find((x) => x.name === name && s.kits.includes(x.kit));
  if (!t) return { text: `The tool ${name} isn't available in this chat.`, isError: true };
  try { return { text: await t.run(s, input ?? {}), isError: false }; }
  catch (e: any) { return { text: e instanceof Refused ? `Not done: ${e.message}` : `Not done: something went wrong (${String(e?.message ?? e).slice(0, 200)}).`, isError: true }; }
}

/** A receipt in the owner's words, for the chat ("Moved to Must include · …"). */
export function receiptLine(r: Receipt) {
  const t = r.text.length > 90 ? `${r.text.slice(0, 88)}…` : r.text;
  if (r.op === 'add') return `Added to ${sectionName(r.section)} · ${t}`;
  if (r.op === 'remove') return `Removed from ${sectionName(r.section)} · ${t}`;
  if (r.op === 'move') return `Moved from ${sectionName(r.from ?? '')} to ${sectionName(r.section)} · ${t}`;
  return `Changed in ${sectionName(r.section)} · ${t}`;
}
