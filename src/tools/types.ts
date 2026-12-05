// FROZEN 1.x MODULE CONTRACT — DO NOT BREAK OR REMOVE FIELDS (see AGENTS.md → Versions & RELEASING.md).
// Within 1.x, only additive optional fields are allowed; changes to existing contract behavior require 2.0.0.
//
// What a tool is. A tool (Social posts, SEO & AEO, Email) is a set of steps the heartbeat can run,
// plus a plan() that says which steps are due. Tools never loop on their own: the heartbeat owns time.
import type { ThinkOptions, ThinkResult } from '../brain.ts';
import type { Business } from '../store.ts';

export type StepContext = {
  /** The business this run is for, or null for work that belongs to none (like the agent CLI check). */
  business: number | null;
  /** This run's id. */
  run: number;
  input: any;
  /** Save what the step has done so far; the dashboard shows it live. Cheap to call often. */
  progress: (output: unknown) => void;
  signal: AbortSignal;
  /** Run the agent CLI. Counts against today's budget. */
  think: (o: ThinkOptions) => Promise<ThinkResult>;
  log: (msg: string) => void;
};

export type StepResult = {
  /** One line for Activity, e.g. "Wrote an Instagram carousel". */
  summary: string;
  output?: unknown;
};

export type Step = {
  /** Shown in Activity while it runs, e.g. "Writing a post". */
  label: string;
  /** Uses the agent CLI, so it counts against the daily budget and waits out quiet hours. */
  thinks?: boolean;
  /** Runs during quiet hours too (e.g. publishing a post scheduled for 7:30 am). */
  anytime?: boolean;
  timeoutMs?: number;
  /**
   * Which line it waits in. Quick jobs (seconds: posting, reading results) never wait behind long ones (minutes:
   * Claude, research, Reels). Default: `long` if it thinks or its time limit is over 5 minutes, else `quick`.
   * Added in 1.1.0.
   */
  lane?: 'quick' | 'long';
  /** The dashboard (or CLI) may start it with a button: POST /api/b/<id>/tools/<tool>/run/<step>. */
  manual?: boolean;
  run: (ctx: StepContext) => Promise<StepResult>;
};

export type Planned = {
  step: string;
  why: string;
  /** The same key is only ever queued once, e.g. "core.check:2026-11-25". */
  key: string;
  input?: unknown;
  runAt?: Date;
  /** The business it's for. Leave out for work that belongs to no business. */
  business?: number;
  /** How many times to try. Default 2 (one retry after 5 minutes); work you watch happen is tried once. */
  maxAttempts?: number;
};

/**
 * A connector a tool needs. Until one of `any` is connected, the business gets a Flash task (`task`) where
 * Flash walks the owner through setting it up (see src/connectors.ts).
 */
export type Need = {
  id: string;
  /** Connector ids that satisfy it; any one is enough (e.g. Gemini or OpenRouter for pictures). */
  any: string[];
  /** The Flash task's title, e.g. "Connect an image maker for Social posts". */
  task: string;
  /** Why, one or two sentences, shown on the task. */
  why: string;
  /** What it unlocks, short. */
  unblocks: string;
  mins?: number;
  /** The tool works without it, just with less. */
  optional?: boolean;
};

export type WorkChat = { context: string; dirs: string[]; tools: string; allow: string[]; actions?: string;
  act?: (k: string, o: any) => Promise<string | { text: string; run?: number } | void> };
export type Feedback = { kind: 'edit' | 'discard'; text: string; next: 'redo' | 'skip' | 'later' };
export type Tool = {
  id: string;
  name: string;
  /** The module's own version, "major.minor.patch". The major must be the app's (src/version.ts); the core tools use
   *  APP_VERSION. Bump it whenever the module changes (AGENTS.md → Versions). Recorded on every run and approval. */
  version: string;
  /** The oldest app version this module works with, e.g. "1.2.0" when it uses a hook added in 1.2. Default "<major>.0.0". */
  requires?: string;
  steps: Record<string, Step>;
  needs?: Need[];
  /**
   * The tool's own data for the dashboard, merged into GET /api/b/<id>/state as `mods.<tool id>`.
   * Keep it small: what the tool's pages show.
   */
  state?: (bid: number) => Promise<unknown>;
  /**
   * The tool's own API: POST /api/b/<id>/tools/<tool>/<name> with a JSON body. Return what the dashboard needs;
   * throw an Error with a plain message for a 400. Lets a module add endpoints without editing server.ts.
   */
  routes?: Record<string, (bid: number, body: any) => Promise<unknown>>;
  /** The owner asked for edits on one of this tool's approvals, or discarded it with a reason and what to do next.
   *  The item is already discarded; the tool decides what happens (redo it, drop the work, try later) and returns
   *  one sentence for the owner. A tool without it can't redo work: the dashboard offers Edit instead. */
  feedback?: (bid: number, item: any, fb: Feedback) => Promise<string>;
  /** Follow-ups (src/followup.ts): a comment the owner left on this tool's work becomes a task for Flash, which decides
   *  what it asks for and acts. The tool gives Claude the context of its work, the actions it can take on it (one line
   *  each, documented for the prompt), runs those actions, and undoes them. */
  followUp?: FollowUpHooks;
  /** Flash tasks of this tool (by flow) whose chat can do things: Claude Code works in `dirs`, uses `allow` freely, and
   *  asks the owner (an Allow / Deny card in the chat, src/permits.ts) before anything else. `act` runs the tool's own
   *  one-line actions Claude writes (e.g. TRY_PUBLISH {}) and returns what to tell the owner. */
  workChats?: Record<string, (bid: number, task: any) => Promise<WorkChat>>;
  /** One of this tool's items was approved: start its delivery (SEO & AEO publishes a page fix; Social posts schedules
   *  the post). `now`: the owner asked for it to go out now ("Post now"). `retry`: "Try again" on a failed one. Throw
   *  a plain message when it can't go out (with `now` or `retry`, the owner sees it). src/approvals.ts calls it. */
  approved?: (bid: number, item: any, opts?: { now?: boolean; retry?: boolean }) => Promise<void>;
  /** The owner moved one of this tool's items (approve, discard, restore, unapprove, posted) or asked for edits
   *  (`edit`), with their reason if they gave one: learn from it. Errors are logged, never shown. */
  decided?: (bid: number, item: any, action: string, reason?: string) => Promise<void>;
  /** Plain code, no model: which steps are due now. Called once per heartbeat with every business that isn't paused. */
  plan?: (ctx: { businesses: Business[] }) => Promise<Planned[]>;
  /**
   * For the Usage page's forecast: how many runs of each step this tool expects over the next 7 days, for one
   * business. Steps left out are forecast from the last 7 days.
   */
  expect?: (b: Business) => Promise<Record<string, number>>;
};

export type FollowUpAction = { k: string; o: any };
export type FollowUpHooks = {
  /** What Claude needs to know about the work the comment is on (the task, its plan, earlier feedback…), as text. */
  context: (bid: number, items: any[], ref?: any) => Promise<string>;
  /** Folders Claude may read for it (SEO & AEO: the site's code). */
  dirs?: (bid: number) => Promise<string[]>;
  /** The action lines this tool understands, as they should read in the prompt. */
  actions: string;
  /** Do one action. Return what was done in plain words, and what undoing it needs (null if it can't be undone here). */
  act: (bid: number, items: any[], a: FollowUpAction, comment: string, ref?: any) => Promise<{ did: string; undo?: unknown; link?: { label: string; href: string }; draft?: boolean } | null>;
  undo?: (bid: number, undo: any) => Promise<void>;
  /** The follow-up started / finished: the tool shows it where its work shows (SEO & AEO: a Game plan task). */
  started?: (bid: number, f: { id: number; title: string; comment: string; items: any[]; ref?: any }) => Promise<void>;
  finished?: (bid: number, f: { id: number; title: string }, r: { ok: boolean; short: string }) => Promise<void>;
};
