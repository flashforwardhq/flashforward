/* eslint-disable @typescript-eslint/no-explicit-any */
// The end of setting up with Flash (the profile, then competitors kept or skipped): each tool starts its first work
// at once (POST /onboarded; Social posts makes the first 3 posts), and the chat shows it happening, one tile per post
// with a loader that turns into the post (components/MakingCard.tsx). The same posts show in Ready for you as they're
// made. Asked once per business: the server remembers, so asking again just returns the same runs.
import * as api from '../api.ts';
import { S, render, toast } from './store.ts';
import { refresh, tpush, watchRun } from './tasks.ts';
import { clock } from './util.ts';

export async function startFirstWork(t: any) {
  if (t.firstWork) return;
  let runs: { run: number; title: string; tool: string }[] = [];
  try { ({ runs } = await api.onboarded()); } catch { return; }
  t.firstWork = true;
  if (!runs.length) return;
  // The task's last message offered the next task; that offer moves below the new card so it stays at the bottom.
  const c = S.chats.find((x: any) => x.id === t.chat);
  const last = c?.msgs.at(-1);
  const chips = last?.chips ?? [];
  if (last) last.chips = [];
  const names = runs.map((r) => r.title.replace(/^Your first posts: /, ''));
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];
  tpush(t, { from: 'flash', time: clock(),
    text: `Now the fun part. I have what I need, so I’m making your first ${runs.length === 1 ? 'post' : `${runs.length} posts`} right now: ${list}. Watch them come together here. Each one lands in **Ready for you**, and nothing goes out without your OK.`,
    card: { type: 'making', runs: runs.map((r) => ({ run: r.run, title: r.title, tool: r.tool })) }, chips });
  for (const r of runs) {
    watchRun(r.run, (done) => {
      void refresh().then(() => {
        if (done.status === 'done' && S.chatId !== t.chat) toast(`Your ${r.title.replace(/^Your first posts: /, '')} is ready. <a href="#/ready/${done.output?.item ?? ''}">Review it</a>`, 'edit');
        render();
      });
    });
  }
  render();
}
