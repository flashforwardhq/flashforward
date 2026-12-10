// Flash tasks the Game plan puts in Ready for you (phase 5):
//   seo_ask   Flash needs a fact only the owner knows to do a task. The owner can answer, pick a choice, or ask back
//             ("what do you think?"): asking back returns false from say(), so Flash replies with Claude (its
//             recommendation, the reason, the trade-off) and nothing is saved. "Yes" after that discussion saves what was
//             agreed. The answer is saved (and in Your business), and the task starts again at once.
//   seo_task  A task only the owner can do (a host setting, a decision). They tell Flash when it's done.
//   seo_trust Trust (E-E-A-T): something only the owner can give (who signs the articles, the author, the company's
//             details, real reviews and figures). Flash shows its recommendation first; "Use your suggestion" takes it.
//             The answer is saved (and in Your business) and the trust tasks waiting for it run again.
//   seo_publish  An approved fix couldn't go live (a push failed, or the live page doesn't show it): the reason, and Try
//             again. It closes by itself once the fix is published or live.
/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Flow } from '../../frontend/lib/modules/index.ts';

// Every message in the chat goes to Flash (Claude), which reads the whole conversation: an answer, a question back, or
// something else entirely. When it reads an answer, it proposes saving it ("Here's what I'll do… OK?") and nothing is
// saved before the owner says yes; the core runs it (frontend/lib/dashboard/ready-chat.ts, src/ready.ts, and this
// module's `ready` hooks in module.ts). No word rules guess what a message is: a message can answer and ask at once.
// The buttons here are shortcuts to the same proposal.
const USE = 'Use your suggestion';
const suggestion = (t: any) => (t.recommend ? `\n\n**My suggestion:** ${t.recommend}` : '');
const HINT = 'Answer in your own words, take a choice, ask me anything about it first, or tell me to do it another day.';
const saveIt = (t: any, answer: string, h: any) => h.propose(t, [{ do: 'save', answer }], 'Save this as your answer and close this task');

const ask: Flow = {
  open(t, { h }) {
    h.tell(t, `**${t.title}**\n\n${t.sub ?? ''}${suggestion(t)}\n\n${HINT} I’ll show you what I’m saving before I save it.`, undefined, [...(t.recommend ? [USE] : []), ...(t.choices ?? []), ...(t.recommend ? [] : ['What do you suggest?'])]);
  },
  say(t, text, { h }) {
    if (t.status === 'done') return false; // after it's answered, the chat is a normal Flash chat
    const said = text.trim();
    if (said === USE && t.recommend) { saveIt(t, String(t.recommend), h); return true; }
    if ((t.choices ?? []).includes(said)) { saveIt(t, said, h); return true; }
    return false; // everything else: Flash replies with Claude, and proposes saving the answer when it reads one
  },
};

const trustAsk: Flow = {
  open(t, { h }) {
    h.tell(t, `**${t.title}**\n\n${t.sub ?? ''}${t.now ? `\n\nWhat I have now: “${t.now}”` : ''}${suggestion(t)}\n\n${HINT} I never make these up: whatever you say is what the site will show.`, undefined, [...(t.recommend ? [USE] : []), ...(t.choices ?? [])]);
  },
  say(t, text, { h }) {
    if (t.status === 'done') return false;
    const said = text.trim();
    if (said === USE && t.recommend) { saveIt(t, String(t.recommend), h); return true; }
    if ((t.choices ?? []).includes(said)) { saveIt(t, said, h); return true; }
    return false; // anything else: Flash replies with Claude, and proposes saving the answer when it reads one
  },
};

const yours: Flow = {
  open(t, { h }) {
    const steps = (t.todo ?? (Array.isArray(t.steps) ? t.steps : [])).map((s: string, i: number) => `${i + 1}. ${s}`).join('\n');
    h.tell(t, `**${t.title}**\n\n${t.sub ?? ''}${steps ? `\n\nWhat to do:\n${steps}` : ''}\n\nTell me when it’s done, ask me anything about it, or tell me to do it another day.`, undefined, ['It’s done', 'Not now']);
  },
  say(t, text, { h }) {
    if (t.status === 'done') return false;
    if (/^not now/i.test(text)) { h.tell(t, 'No problem. It stays in Ready for you. To come back to it another day, tell me when (“next Monday”, “in a week”).'); return true; }
    if (!/^(it[’']?s )?done\b|^i did it/i.test(text.trim())) return false; // anything else: Flash answers with Claude
    h.propose(t, [{ do: 'done' }], 'Mark this done on the Game plan and close this task');
    return true;
  },
};

const TRY = 'Try again', LATER = 'Not now';
const publishing: Flow = {
  open(t, { h }) {
    h.tell(t, `**${t.title}**\n\n${t.why ?? ''}\n\nWhen it’s sorted, press Try again: Flash publishes it again and checks the live page. You can also ask me about it.`, undefined, [TRY, LATER]);
  },
  say(t, text, { h }) {
    if (t.status === 'done') return false;
    if (text.trim() === LATER) { h.tell(t, 'Okay. It stays in Ready for you. To come back to it another day, tell me when (“next Monday”, “in a week”).'); return true; }
    if (text.trim() !== TRY) return false;
    h.call('seo', 'retryFix', { id: t.item })
      .then(async () => { h.finish(t, 'Trying again', 'Publishing it again; Flash checks the live page after. This closes by itself once it’s live, or comes back if it still isn’t.'); await h.refresh(); h.render(); })
      .catch((e: any) => h.tell(t, `I couldn’t try again: ${e.message}`));
    return true;
  },
};

// Publishing as a whole is blocked: a working chat. Flash looks into the site's repo with the owner and asks (an Allow /
// Deny card) before anything that changes it; when it's sorted it publishes. The talking is the dashboard's ask(), which
// sends this task with the chat (server: workChats.seo_unblock). Closes by itself once a publish goes through.
const unblock: Flow = {
  open(t, { h }) {
    h.tell(t, `**${t.title}**\n\n${t.why ?? ''}\n\nLet’s sort it out together. Tell me what you know about it, or say **“look into it”** and I’ll check the site’s folder and suggest a fix. I only look on my own: anything that changes your repo shows up here first, and runs only if you press Allow.`, undefined, ['Look into it']);
  },
  say() { return false; }, // every message goes to Flash (the working chat)
};

// The host didn't deploy what Flash pushed: the same working chat, about the deploy.
const deploy: Flow = {
  open(t, { h }) {
    h.tell(t, `**${t.title}**\n\n${t.why ?? ''}\n\nAsk me anything about it, or say **“what should I do?”**. When you’ve done something on your host (a redeploy, a deploy hook), say **“check again”** and I’ll look.`, undefined, ['What should I do?', 'Check again']);
  },
  say() { return false; },
};

export const taskFlows: Record<string, Flow> = { seo_ask: ask, seo_trust: trustAsk, seo_task: yours, seo_publish: publishing, seo_unblock: unblock, seo_deploy: deploy };
