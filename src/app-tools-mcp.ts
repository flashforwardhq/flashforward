// The MCP helper that gives a chat's agent FlashForward's own tools (src/app-tools.ts). Started by the agent CLI
// (stdio), one per run, from the config src/brain.ts writes (Claude Code, Codex and Antigravity alike). It lists the
// tools it was given (FF_TOOLS_DEFS) and forwards each call to FlashForward (POST /api/app-tool on 127.0.0.1, with the
// per-process token and the turn's session), which does it or refuses and says which.
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { ListToolsRequestSchema, CallToolRequestSchema } from '@modelcontextprotocol/sdk/types.js';

const { FF_TOOLS_URL = '', FF_TOOLS_TOKEN = '', FF_TOOLS_SESSION = '', FF_TOOLS_DEFS = '[]' } = process.env;
const defs: { name: string; description: string; inputSchema: Record<string, unknown> }[] = (() => { try { return JSON.parse(FF_TOOLS_DEFS); } catch { return []; } })();

const server = new Server({ name: 'ff', version: '1.0.0' }, { capabilities: { tools: {} } });

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: defs }));

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  try {
    const r = await fetch(FF_TOOLS_URL, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-ff-tools': FF_TOOLS_TOKEN },
      body: JSON.stringify({ session: FF_TOOLS_SESSION, name: req.params.name, input: req.params.arguments ?? {} }),
      signal: AbortSignal.timeout(60_000),
    });
    const d: any = await r.json();
    return { content: [{ type: 'text' as const, text: String(d.text ?? 'No answer from FlashForward.') }], isError: !!d.isError };
  } catch (e: any) {
    return { content: [{ type: 'text' as const, text: `Not done: couldn’t reach FlashForward (${e.message}).` }], isError: true };
  }
});

await server.connect(new StdioServerTransport());
