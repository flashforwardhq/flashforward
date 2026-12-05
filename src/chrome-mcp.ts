import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { agentChrome } from './chrome.ts';
import { chromeSession, chromeTools, chromeUrl, type ChromeInteraction } from './chrome-session.ts';

const probe = process.env.FF_CHROME_PROBE;
const interaction = process.env.FF_CHROME_INTERACTION ? JSON.parse(process.env.FF_CHROME_INTERACTION) as ChromeInteraction : undefined;
const tools = chromeTools(interaction);
const session = interaction && chromeSession(interaction, probe, process.env.FF_CHROME_TAB_FILE);
const server = new Server({ name: 'flash_chrome', version: '1.0.0' }, { capabilities: { tools: {} } });
server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools }));
// Do browser actions in order even when the CLI dispatches tool calls concurrently.
let pending: Promise<unknown> = Promise.resolve();
server.setRequestHandler(CallToolRequestSchema, ({ params }) => {
  const answer = (text: string, isError = false) => ({ content: [{ type: 'text' as const, text }], isError });
  const next = pending.then(async () => {
    try {
      if (!tools.some((tool) => tool.name === params.name)) throw new Error('This browser action is unavailable for the task.');
      const args = params.arguments ?? {};
      if (session) {
        const out: any = await session.call(params.name, args);
        if (out?.__image) { const { __image, ...rest } = out; return { content: [{ type: 'image' as const, data: __image.data, mimeType: __image.mimeType }, { type: 'text' as const, text: JSON.stringify(rest) }], isError: false }; }
        return answer(JSON.stringify(out));
      }
      if (!(await agentChrome.alive())) throw new Error('Open the FlashForward Chrome window from Settings → Agent and Chrome.');
      return answer(JSON.stringify(await agentChrome.readPage(chromeUrl(args.url, probe).href)));
    } catch (e: any) { return answer(e.message, true); }
  });
  pending = next;
  return next;
});

server.onclose = () => { void pending.finally(() => session?.close()); };
await server.connect(new StdioServerTransport());
