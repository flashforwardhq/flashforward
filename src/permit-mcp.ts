// The MCP helper Claude Code calls when it needs permission (`--permission-prompt-tool mcp__flash__approve`).
// Started by Claude Code itself (stdio), one per run, from the MCP config src/brain.ts writes. It forwards the request
// to FlashForward (POST /api/permit on 127.0.0.1, with the per-process token and the run's scope), waits for the owner's
// answer, and returns it in the shape Claude Code expects:
//   {"behavior":"allow","updatedInput":{…unchanged…}}  or  {"behavior":"deny","message":"…"}
// Uses the official SDK (@modelcontextprotocol/sdk). See src/permits.ts for the whole flow.
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { ListToolsRequestSchema, CallToolRequestSchema } from '@modelcontextprotocol/sdk/types.js';

const { FF_PERMIT_URL = '', FF_PERMIT_TOKEN = '', FF_PERMIT_BID = '', FF_PERMIT_SCOPE = '' } = process.env;

const server = new Server({ name: 'flash', version: '1.0.0' }, { capabilities: { tools: {} } });

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [{
    name: 'approve',
    description: 'Asks the FlashForward owner whether Claude Code may use a tool.',
    inputSchema: { type: 'object', properties: { tool_name: { type: 'string' }, input: { type: 'object' }, tool_use_id: { type: 'string' } }, required: ['tool_name', 'input'] },
  }],
}));

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  const a: any = req.params.arguments ?? {};
  const answer = (o: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(o) }] });
  try {
    const r = await fetch(FF_PERMIT_URL, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-ff-permit': FF_PERMIT_TOKEN },
      body: JSON.stringify({ bid: Number(FF_PERMIT_BID), scope: FF_PERMIT_SCOPE, tool: a.tool_name, input: a.input ?? {} }),
      signal: AbortSignal.timeout(15 * 60_000),
    });
    const d: any = await r.json();
    return answer(d.allow ? { behavior: 'allow', updatedInput: a.input ?? {} } : { behavior: 'deny', message: d.note || 'The owner said no.' });
  } catch (e: any) {
    return answer({ behavior: 'deny', message: `Couldn’t reach FlashForward to ask the owner (${e.message}).` });
  }
});

await server.connect(new StdioServerTransport());
