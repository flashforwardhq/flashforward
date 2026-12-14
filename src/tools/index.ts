// Every tool FlashForward knows. Adding a tool = one file in this folder plus one line here.
// A module that doesn't fit this app's version (src/version.ts) is skipped, with the reason, instead of loaded.
import { business } from './business.ts';
import { core } from './core.ts';
import { seo, seoReady, seoDrafts } from '../../modules/seo/module.ts';
import { social, socialDrafts } from '../../modules/social/module.ts';
import { creators } from '../../modules/creators/module.ts';
import { MODULES, misfit } from '../version.ts';
import type { Tool } from './types.ts';
import type { FollowUpDrafts, ReadyHookMap } from '../ready-hooks.ts';

const CORE = new Set(['core', 'business']);
const ALL: Tool[] = [core, business, social, seo, creators];

for (const t of ALL) {
  const why = misfit(t);
  MODULES.push({ id: t.id, name: t.name, version: t.version, requires: t.requires ?? '', core: CORE.has(t.id), loaded: !why, why });
  if (why) console.error(`[modules] skipped ${t.id}: ${why}`);
}

export const TOOLS: Tool[] = ALL.filter((t) => MODULES.find((m) => m.id === t.id)?.loaded);
export const toolById = (id: string) => TOOLS.find((t) => t.id === id);
/** Steps of every module, loaded or skipped: a skipped module's queued runs wait for it instead of failing. */
export const KNOWN_STEPS = ALL.flatMap((t) => Object.keys(t.steps).map((s) => `${t.id}.${s}`));

/** Ready for you (app 1.4.0): each loaded tool's hooks for finishing its Flash tasks from a chat, by tool id. */
export const READY: Record<string, ReadyHookMap> = Object.fromEntries(
  Object.entries({ seo: seoReady } as Record<string, ReadyHookMap>).filter(([id]) => !!toolById(id)));
/** Follow-ups (app 1.7.0): each loaded tool's actions that make a new draft, done at once; the rest are offered first. */
export const FOLLOWUP_DRAFTS: Record<string, FollowUpDrafts> = Object.fromEntries(
  Object.entries({ seo: seoDrafts, social: socialDrafts } as Record<string, FollowUpDrafts>).filter(([id]) => !!toolById(id)));
