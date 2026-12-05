// FROZEN LOOP CORE — DO NOT EDIT WITHOUT EXPLICIT OWNER APPROVAL (see AGENTS.md → The loop & RELEASING.md).
//
// Is the computer really awake? FlashForward runs on the owner's laptop. With the lid closed, macOS still wakes it
// for ~30 seconds every 15–30 minutes ("dark wakes": mail, Wi-Fi, Find My). Without this, the heartbeat starts work in
// one of those wakes, the laptop sleeps mid-run, and the run's time limit counts the sleep as work.
//
// One light timer compares the clock every 15 seconds (no database, no Claude). A gap much longer than that means the
// computer was asleep. From that the heartbeat knows:
//   justWoke()       woke less than 2 minutes ago: don't start runs yet (a dark wake never lasts that long)
//   sleptMs(since)   how long it slept since a moment (a run's start): not counted against the run's time limit
//   onSleep(fn)      called on waking with the gap, e.g. to renew the leases of runs in progress
const CHECK_MS = 15_000;
const GAP_MS = 60_000; // a check this late means the computer slept
const SETTLE_MS = 2 * 60_000;

let last = Date.now();
let awakeSince = 0; // 0: no sleep seen since FlashForward started
const naps: { from: number; to: number }[] = [];
const listeners = new Set<(gapMs: number) => void>();
let timer: NodeJS.Timeout | null = null;

function check() {
  const now = Date.now(), gap = now - last;
  last = now;
  if (gap < GAP_MS) return;
  awakeSince = now;
  naps.push({ from: now - gap, to: now });
  while (naps.length > 50) naps.shift();
  console.log(`[wake] the computer slept ${Math.round(gap / 60_000)} min`);
  for (const fn of listeners) { try { fn(gap); } catch { /* a listener's problem isn't the watcher's */ } }
}

export function startWatch() {
  if (timer) return;
  last = Date.now();
  timer = setInterval(check, CHECK_MS);
  timer.unref();
}
export function stopWatch() { if (timer) clearInterval(timer); timer = null; }

/** Woke from sleep less than 2 minutes ago (checks the clock first, so a tick right after waking sees it). */
export function justWoke(): boolean {
  check();
  return awakeSince > 0 && Date.now() - awakeSince < SETTLE_MS;
}

/** How long the computer slept since `since` (epoch ms). */
export function sleptMs(since: number): number {
  check();
  return naps.reduce((n, p) => n + Math.max(0, p.to - Math.max(p.from, since)), 0);
}

export function onSleep(fn: (gapMs: number) => void) { listeners.add(fn); return () => listeners.delete(fn); }
