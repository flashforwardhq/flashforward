/* eslint-disable @typescript-eslint/no-explicit-any */
import { current } from './actions.ts';
import { S, firstSel, openChat, render, selOk, tool } from './store.ts';
import { startTask } from './tasks.ts';

// ---------------------------------------------------------------- routing
/** Every screen (frontend/app/shell.tsx → SCREENS), and the links that lead to one; any other link opens Home. */
export const ROUTES = new Set(['home', 'ready', 'tool', 'usage', 'settings', 'connectors', 'marketplace', 'business', 'competitors', 'flash', 'task', 'knowledge', 'agent', 'activity']);
export function parse() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  S.route = ROUTES.has(parts[0]) ? parts[0] : 'home';
  S.params = parts.slice(1);
  if (S.route === 'knowledge') { location.replace(S.params[0] === 'competitors' ? '#/competitors' : '#/business'); return; }
  if (S.route === 'flash' && S.params[0]) openChat(S.params[0]);
  if (S.route === 'task') { startTask(S.params[0]); return; }
  S.chatsOpen = false;
  if (S.route === 'ready') {
    const id = S.params[0];
    if (id && selOk(id)) { if (S.sel !== id) resetItem(); S.sel = id; }
    else if (!selOk(S.sel)) S.sel = firstSel();
  }
}
export function resetItem() { S.editing = false; S.slide = 0; S.fb = ''; S.drawer = false; S.shareOpen = ''; }
export function go(hash: string) { if (location.hash === hash) render(); else location.hash = hash; }

// Which page Flash is looking at, for its suggestions and the dock header.
export function pageKey(): string {
  if (S.route === 'tool') return ['social', 'seo', 'creators'].includes(S.params[0]) ? S.params[0] : 'home';
  return ['flash', 'home', 'ready', 'business', 'competitors', 'connectors', 'marketplace', 'settings'].includes(S.route) ? S.route : 'home';
}
export function pageName(): string {
  if (S.route === 'tool') return tool(S.params[0])?.name ?? 'Home';
  if (S.route === 'ready') { const r = current(); return r ? `Ready for you · ${r.title}` : 'Ready for you'; }
  return ({ home: 'Home', business: 'Your business', competitors: 'Competitors', connectors: 'Connectors', marketplace: 'Marketplace', settings: 'Settings', flash: 'Flash', usage: 'Usage', agent: 'Agent and Chrome', activity: 'Activity' } as any)[S.route] ?? 'Home';
}

// ---------------------------------------------------------------- shell
export const isDark = () => document.documentElement.dataset.theme === 'dark' || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);

// What the heartbeat is doing for this business right now, from the runs this tab watches, then Activity.
export const STEP_NOW: Record<string, string> = { 'business.read_site': 'Flash is reading your website', 'business.find_competitors': 'Flash is finding your competitors', 'core.follow_up': 'Flash is looking into what you said' };
export function nowText(): string {
  if (S.paused) return 'Nothing runs until you resume';
  const run = Object.values(S.runs).find((x: any) => x.status === 'running') ?? S.activity.find((x: any) => x.status === 'running');
  if (run) return STEP_NOW[`${run.tool}.${run.step}`] ?? `Running ${tool(run.tool)?.name ?? run.tool}: ${run.step.replace(/_/g, ' ')}`;
  const queued = S.activity.filter((x: any) => x.status === 'queued').length;
  return queued ? `${queued} run${queued === 1 ? '' : 's'} queued` : 'Idle. Nothing is due.';
}
