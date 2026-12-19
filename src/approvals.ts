// What happens after the owner decides on an item in Ready for you, the same for every module: the item's tool learns
// from the choice (`decided`) and, when it's approved, starts its delivery (`approved`). The server and the CLI both
// come through here, so no module is special-cased in the core.
import * as store from './store.ts';
import { toolById } from './heartbeat.ts';
import { capture } from './telemetry.ts';

const log = (where: string) => (e: any) => console.error(`[${where}] ${e?.message ?? e}`);

/**
 * The owner moved an item (approve, discard, restore, unapprove, posted…), or asked for edits on it. Its tool learns
 * from it and, on approve, starts delivery. A tool's error is logged, never thrown: the owner's move already happened.
 * Returns the item as it is now (delivery may have scheduled it).
 */
export async function afterMove(bid: number, item: store.Item, action: string, reason = '') {
  await decided(bid, item, action, reason);
  // The owner's call on a piece of work: which one, never what it says or why.
  if (['approve', 'discard', 'posted'].includes(action)) void capture(`item_${action === 'posted' ? 'posted_by_owner' : action + 'd'}`, { tool: item.tool, kind: item.kind, with_reason: reason ? true : undefined }, bid);
  if (action === 'approve') await toolById(item.tool)?.approved?.(bid, item)?.catch(log(`${item.tool}.approved`));
  return (await store.getItem(bid, item.id)) ?? item;
}

/** Tell the item's tool what the owner decided, so it can learn from it. Errors are logged, never thrown. */
export async function decided(bid: number, item: store.Item, action: string, reason = '') {
  await toolById(item.tool)?.decided?.(bid, item, action, reason)?.catch(log(`${item.tool}.decided`));
}

/** "Post now" on an approved item: deliver it now instead of at its time. Throws with a reason for the owner. */
export async function deliverNow(bid: number, id: string) {
  const item = await store.getItem(bid, id);
  if (!item || item.status !== 'approved') throw new Error('Only an approved item can go out now.');
  const t = toolById(item.tool);
  if (!t?.approved) throw new Error('This kind of work isn’t sent from here.');
  await t.approved(bid, item, { now: true });
  return (await store.getItem(bid, id)) ?? item;
}

/** "Try again" on an item whose delivery failed. Throws with a reason for the owner. */
export async function retryDelivery(bid: number, id: string) {
  const item = await store.getItem(bid, id);
  if (!item) throw new Error(`No item ${id}.`);
  const t = toolById(item.tool);
  if (!t?.approved) throw new Error('This kind of work can’t be tried again from here.');
  await t.approved(bid, item, { retry: true });
  return (await store.getItem(bid, id)) ?? item;
}
