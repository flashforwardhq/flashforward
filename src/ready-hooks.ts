// Ready for you, from a chat (app 1.4.0): how a module's Flash tasks are finished. Flash proposes a step from what the
// owner typed, the owner says yes, then src/ready.ts calls the hook and closes the task. A module lists its hooks by
// task flow and src/tools/index.ts collects them (READY). Kept out of src/tools/types.ts, which is frozen with the loop.

/** What a hook tells the owner after it ran: the task's note (Ready for you → History) and one sentence in the chat. */
export type ReadyDone = { note?: string; text?: string };
export type ReadyHooks = {
  /** A question for the owner (or their decision): save the answer they confirmed. Throw a plain message if it can't. */
  save?: (bid: number, task: any, answer: string) => Promise<ReadyDone | void>;
  /** A task the owner does: they said it's done. */
  done?: (bid: number, task: any) => Promise<ReadyDone | void>;
};
/** One module's hooks, by the flow of its Flash tasks (e.g. seo_trust). */
export type ReadyHookMap = Record<string, ReadyHooks>;
