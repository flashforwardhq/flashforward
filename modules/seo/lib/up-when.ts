// One row of the Overview's Next 5 and how its time reads (1.19.0). Used by the dashboard too, so it imports nothing:
// the list itself is worked out on the server (next-up.ts).
/** running · next (at the next check) · timed (`at`) · after (`after`: the step it waits for) · you (the owner's turn) */
export type Up = { title: string; detail: string; state: 'running' | 'next' | 'timed' | 'after' | 'you'; at?: string; after?: string;
  /** How far it got ("34 of 45 answers in"). */
  progress?: string };
/** When, in the owner's words. */
export function upWhen(x: Up, now = new Date()) {
  if (x.state === 'running') return 'Running now';
  if (x.state === 'next') return 'Up next';
  if (x.state === 'you') return 'Needs you';
  const d = x.at ? new Date(x.at) : null;
  const days = d ? Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 864e5) : 0;
  const day = !d ? '' : days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : d.toLocaleDateString('en-GB', { weekday: 'short', ...(days > 6 && { day: 'numeric', month: 'short' }) });
  if (x.state === 'after') return `${days > 0 ? `${day}, after` : 'After'} ${x.after || 'the step before'}`;
  const time = d!.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  // Part-way already: it carries on then, it doesn't start.
  return x.progress ? `Continues ${days < 2 ? day.toLowerCase() : day} at ${time}` : `${day} ${time}`;
}

/** The to-do list's status pill: what Flash is doing for SEO & AEO, or which other module it's busy with. `runs` is the
 *  dashboard's Activity; `job` the SEO job running now, in the list's words. */
export function flashNow(runs: { tool: string; status: string }[], o: { paused?: boolean; job?: string; cap?: { used: number; limit: number } | null; limit?: { until: string } | null } = {}): { tone: 'busy' | 'idle' | 'paused' | 'limit'; head: string; text: string } {
  if (o.paused) return { tone: 'paused', head: 'Paused', text: 'Nothing runs until you resume' };
  const queued = runs.filter((r) => r.tool === 'seo' && r.status === 'queued').length;
  const wait = queued ? `${queued} SEO job${queued === 1 ? '' : 's'} queued` : '';
  const running = runs.filter((r) => r.status === 'running');
  if (running.some((r) => r.tool === 'seo')) return { tone: 'busy', head: 'Working', text: o.job ?? 'SEO & AEO' };
  if (running.length) {
    const other = ({ social: 'Social posts', email: 'Email', business: 'Your business' } as Record<string, string>)[running[0].tool] ?? 'something else';
    return { tone: 'busy', head: `Working on ${other}`, text: wait || 'no SEO jobs queued' };
  }
  // The agent's own usage limit, then the day's runs (1.20.0): the same words and order as the top bar.
  if (wait && o.limit) return { tone: 'limit', head: 'Usage limit', text: `resets at ${new Date(o.limit.until).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} · ${wait}` };
  if (wait && o.cap) return { tone: 'limit', head: 'Daily limit used', text: `${o.cap.used} of ${o.cap.limit} runs · ${wait}` };
  return wait ? { tone: 'idle', head: 'On', text: wait } : { tone: 'idle', head: 'Idle', text: 'no SEO jobs queued' };
}
