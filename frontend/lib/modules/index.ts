// Module pages. A tool's tabs (Social posts, SEO & AEO, Email…) can live in their own file here, so modules are
// built side by side without editing the dashboard. A module registers a view and, if it needs them, its own actions:
//
//   import { register } from './index.ts';
//   register('seo', { view: (c) => `…html for c.tab…`, actions: { seoCheck: (arg) => … } });
//
// Or, new in 1.0 (Phase 5), its pages as a React component (`ui`, in modules/<id>/ui/), drawn instead of `view`:
//
//   register('seo', { view: () => '', ui: SeoPage });   // function SeoPage({ c }: UiProps) { return <…/>; }
//
// A module can also run its own Flash tasks' chats (flows) and draw its own chat cards (cards): see Flow below.
//
// then add one import line to ./all.ts. The dashboard calls the view for #/tool/<id>/<tab>, with the tool's own data
// from the server (c.data = state.mods.<id>) and the helpers below. Buttons use data-act="<action>" data-arg="…".
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { ReactNode } from 'react';

export type Helpers = {
  esc: (s: string) => string;
  icon: (name: string, size?: number, cls?: string) => string;
  /** The live card for a run (what Claude is doing), as shown in Flash chats. */
  runCard: (c: { run: number; kind: string; title: string }) => string;
  toast: (msg: string, icon?: string) => void;
  render: () => void;
  /** Reload everything from the server (after a run finishes, say). */
  refresh: () => Promise<void>;
  /** Watch a run until it ends. */
  watchRun: (id: number, then?: (r: any) => void) => void;
  /** POST /api/b/<id>/tools/<tool>/run/<step>: start a `manual` step. */
  runStep: (tool: string, step: string, input?: Record<string, unknown>) => Promise<{ run: number }>;
  /** POST /api/b/<id>/tools/<tool>/<name>: one of the tool's own routes. */
  call: (tool: string, name: string, body?: unknown) => Promise<any>;
  /** Run one of the dashboard's own actions (approve, discard, copyCaption, markPosted…) as if its button was tapped. */
  act: (name: string, arg?: string) => void;
  /** A connector as the dashboard knows it ({ on, account } or undefined). */
  conn: (id: string) => any;
  /** Flash's markdown (headings, lists, bold, links) as HTML. */
  md: (src: string) => string;
  /** A document Flash wrote, loaded once and cached; undefined while loading (the page renders again when it arrives). */
  doc: (id: number) => any;
  /** Start a new Flash chat that opens with this message from Flash (so Flash has the context), in the side panel. */
  askFlash: (title: string, text: string) => void;
  /** Add a message from Flash (and, if given, a card) to a Flash task's chat, even when another page is open. */
  tell: (task: any, text: string, card?: any, chips?: string[]) => void;
  /** Add a "Done · …" line to a Flash task's chat. */
  did: (task: any, text: string) => void;
  /** Mark a Flash task done in its chat and offer the next task. */
  finish: (task: any, note: string, text: string) => void;
  /** Save where a Flash task is (on the task's payload), so a reload continues from there. */
  saveTask: (task: any, patch: Record<string, unknown>) => void;
  /** Ready for you (app 1.4.0): propose steps for a Flash task in its chat ("Use your suggestion", a choice, "It's
   *  done"). Flash shows "Here's what I'll do… OK?" and nothing runs before the owner says yes (lib/ready-kinds.ts). */
  propose: (task: any, steps: import('../ready-kinds.ts').Step[], say: string) => void;
  /** A task's own check button (app 1.6.0): runs the task's check at once (pressing it is the owner's yes); the task
   *  closes only if it passes, and the result comes into its chat. The module's server hook is ready `check`. */
  check: (task: any) => void;
  go: (hash: string) => void;
  /** Under an error (app 1.9.0): "Ask Flash about this" (Flash gets the error and a fresh look at this Mac) and "Copy a
   *  report for support". Use it wherever an error can leave the owner stuck. `place`: where it showed. */
  problem: (message: string, place: string) => string;
};
/** What a module adds to an approval in Ready for you, below its preview. */
export type Review = {
  html: string;
  /** Hide the dashboard's own Edit button. */
  noEdit?: boolean;
  /** True while the item is actively being edited/redrawn by the module (pauses Approve / Discard). */
  busy?: boolean;
  /** Plain-language explanation shown while `busy` is true. */
  busyLabel?: string;
  /** While editing (S.editing), the dashboard's Save calls this instead of saving the text itself. */
  save?: () => void;
};
export type ViewCtx = {
  /** The whole dashboard state (business, ready, tasks, activity, conns…). Read it; change it only through actions. */
  S: any;
  tool: any;
  tab: string;
  /** The tool's own data from the server (`state()` in src/tools/<id>.ts). */
  data: any;
  /** Ready-made HTML: the tool's "What it needs" rows and "How it works" steps. */
  needs: string;
  steps: string;
  h: Helpers;
};
/** What a module's task chats and chat cards get. */
export type FlowCtx = { S: any; data: any; h: Helpers };
/**
 * A module's own Flash task, by its `flow` (the task's payload.flow, set when the server made the task). The dashboard
 * hands the task's chat to it: `open` when it's first opened, `say` when the owner types (return true if handled;
 * otherwise Flash answers with Claude), `restore` when the chat is opened again (after a reload, say).
 */
export type Flow = {
  open: (task: any, c: FlowCtx) => void;
  say?: (task: any, text: string, c: FlowCtx) => boolean;
  restore?: (task: any, c: FlowCtx) => void;
  /** @deprecated since app 1.4.0, and no longer called. Flash now proposes saving the owner's answer and the owner says
   *  yes first; give the task's tool a `ready.save` hook (src/tools/types.ts) instead. Kept so older modules still build. */
  heard?: (task: any, answer: string, c: FlowCtx) => void;
};
/** What a module's React page gets: the same as `view` (c.S, c.data, c.tab, c.h…). It draws again whenever the
 *  dashboard does. Buttons can still use data-act with the module's `actions`. */
export type UiProps = { c: ViewCtx };
export type Module = {
  view: (c: ViewCtx) => string;
  /** The module's pages as a React component, drawn instead of `view` (which can return ''). */
  ui?: (p: UiProps) => ReactNode;
  /** Buttons: data-act="<name>" data-arg="…". Inputs: data-input="<name>" (each keystroke or slider move) or data-change="<name>". */
  actions?: Record<string, (arg: string, el: HTMLElement) => void>;
  /** Forms: <form data-form="<name>">, called on submit with the form. */
  forms?: Record<string, (f: HTMLFormElement) => void>;
  /** An approval of this tool's, open in Ready for you (`c.tab` is 'review'). */
  review?: (item: any, c: ViewCtx) => Review | null;
  /** The tool's own Flash tasks, by flow (see Flow). */
  flows?: Record<string, Flow>;
  /** Cards in Flash chats: a message's card { type: 'mod', mod: '<module id>', card: '<name>', … } is drawn by cards[name]. */
  cards?: Record<string, (card: any, c: FlowCtx) => string>;
  /** How one of the tool's own kinds of approval looks in Ready for you, by item kind (the item is the item). */
  previews?: Record<string, (item: any, c: FlowCtx) => string>;
  /** Approvals being made right now (its live runs that end in one), shown with a loader at the top of Ready for you
   *  → To approve. `title`: what it is ("Your first posts: GIF Reel"). Since app 1.17. */
  making?: (c: FlowCtx) => Making[];
};
/** One approval being made: the run that makes it. When the run is done, its `output.item` is the approval. */
export type Making = { run: number; title: string };

export const MODULES: Record<string, Module> = {};
export const register = (id: string, m: Module) => { MODULES[id] = m; };
