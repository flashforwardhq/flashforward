// Ready for you, from a chat (app 1.4.0): how a module's Flash tasks are finished. Flash proposes a step from what the
// owner typed, the owner says yes, then src/ready.ts calls the hook and closes the task. A module lists its hooks by
// task flow and src/tools/index.ts collects them (READY). Kept out of src/tools/types.ts, which is frozen with the loop.

/** What a hook tells the owner after it ran: the task's note (Ready for you → History) and one sentence in the chat.
 *  App 1.7.0: `receipt`, the line the chat shows for it (default "Saved · Your business"), and `open`: a save that
 *  leaves the task open (one detail of several, or a job that closes it by itself once it works). */
export type ReadyDone = { note?: string; text?: string; receipt?: string; open?: boolean };
/** What a check found (app 1.6.0). `ok`: it works, and the task closes. Not ok: still not done, with what Flash saw and
 *  what's left. `later`: it can only be seen later (next week's report), so the task closes as done, to be confirmed
 *  then. `run`: the check is a job (the same one the task's button starts); `settle` reads it when it ends. */
export type ReadyVerdict = { ok: true; saw: string } | { ok: false; saw: string; next?: string } | { later: true; saw: string };
export type ReadyCheck = ReadyVerdict | { run: number; saw?: string };
/** A finished job, as `settle` gets it. */
export type ReadyRun = { id: number; status: string; error: string | null; summary: string | null; output: any };

export type ReadyHooks = {
  /** A question for the owner (or their decision): save the answer they confirmed. Throw a plain message if it can't. */
  save?: (bid: number, task: any, answer: string) => Promise<ReadyDone | void>;
  /** A task the owner does: they said it's done. */
  done?: (bid: number, task: any) => Promise<ReadyDone | void>;
  /** A task the owner does (app 1.6.0): is their part really done? The same check as the task's button, if it has one
   *  (pressing the button and saying "it's done" start the same thing). Throw a plain message if it can't be checked.
   *  App 1.7.0: `note`, what the owner said to do differently this time ("use my other email"), when they said it. */
  check?: (bid: number, task: any, note?: string) => Promise<ReadyCheck>;
  /** A check that started a job has ended: what does it show? Without this: the job worked, so done; it failed, not yet. */
  settle?: (bid: number, task: any, run: ReadyRun) => Promise<ReadyVerdict>;
  /** FlashForward needs it (a connection, a sign-in): it closes only when its check passes, never "close it anyway". */
  strict?: boolean | ((task: any) => boolean);
  /** The owner discarded the task, after saying yes (app 1.7.0): the module's part (a directory is skipped, so it isn't
   *  asked again). The core keeps the task in History → Discarded with the reason. */
  discard?: (bid: number, task: any, reason: string) => Promise<void>;
  /** What `save` and `check` mean for this task, in a few words Flash reads before it proposes (app 1.7.0): e.g. save
   *  "add the competitors they name (a name, a website or an @handle), keep the task open". `saveLabel`: how a save
   *  reads on the proposal card ("Add to your competitors"), instead of "Save as your answer". */
  hint?: (task: any) => { save?: string; check?: string; done?: string; saveLabel?: string };
};
/** One module's hooks, by the flow of its Flash tasks (e.g. seo_trust). */
export type ReadyHookMap = Record<string, ReadyHooks>;

/** A module's follow-up actions that make a new draft (app 1.7.0): Social posts' REMAKE, SEO & AEO's REDO. A follow-up
 *  does those at once, since the draft comes back to Ready for you for the owner's OK anyway. Every other action
 *  (skip a day, drop an idea or a task, save a fact or a rule) is only offered: the owner says yes first (owner's call,
 *  2026-12-10). A module that lists none has all of its actions offered. Listed in FOLLOWUP_DRAFTS in
 *  src/tools/index.ts. */
export type FollowUpDrafts = readonly string[];
