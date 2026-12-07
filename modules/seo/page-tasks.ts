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
// something else entirely. When it reads an answer, it proposes it (Flow.heard) and the owner confirms it with a button;
// nothing is saved before that. No word rules guess what a message is: a message can answer and ask at once.
const SAVE = 'Save this answer', CHANGE = 'Change it', USE = 'Use your suggestion';
const suggestion = (t: any) => (t.recommend ? `\n\n**My suggestion:** ${t.recommend}` : '');

const ask: Flow = {
  open(t, { h }) {
    h.tell(t, `**${t.title}**\n\n${t.sub ?? ''}${suggestion(t)}\n\nAnswer in your own words, pick a choice, or ask me anything about it first. I’ll show you what I’m noting before I save it.`, undefined, [...(t.recommend ? [USE] : []), ...(t.choices ?? []), ...(t.recommend ? [] : ['What do you suggest?'])]);
  },
  heard(t, answer, { h }) {
    h.saveTask(t, { pending: answer });
    h.tell(t, `Here’s what I’ll note as your answer:\n\n> ${answer}\n\nSave it, or tell me what to change.`, undefined, [SAVE, CHANGE]);
  },
  say(t, text, c) {
    const { h } = c;
    if (t.status === 'done') return false; // after it's answered, the chat is a normal Flash chat
    if (text.trim() === SAVE && t.pending) {
      const answer = String(t.pending);
      h.call('seo', 'answerTask', { id: t.seoTask, answer })
        .then(async (r: any) => {
          h.saveTask(t, { pending: null });
          if (r?.followup) h.finish(t, 'You asked Flash back', 'That’s a question back, so I haven’t saved it as your answer. I’m looking into it now and I’ll come back with what I found and what I recommend, in Updates from Flash.');
          else h.finish(t, `Answered: ${answer.slice(0, 200)}`, 'Saved in Your business. I’m picking the task up again now; any change to your site comes back to Ready for you for your OK. You can keep chatting here.');
          await h.refresh(); h.render();
        })
        .catch((e: any) => h.tell(t, `I couldn’t save that: ${e.message}`));
      return true;
    }
    if (text.trim() === USE && t.recommend) { ask.heard!(t, String(t.recommend), c); return true; }
    if (text.trim() === CHANGE) { h.tell(t, 'Sure. Tell me what to change, or give the whole answer again.'); return true; }
    return false; // everything else: Flash replies with Claude, and proposes the answer when it reads one
  },
};

const trustAsk: Flow = {
  open(t, { h }) {
    h.tell(t, `**${t.title}**\n\n${t.sub ?? ''}${t.now ? `\n\nWhat I have now: “${t.now}”` : ''}${suggestion(t)}\n\nTake my suggestion, pick a choice, answer in your own words, or ask me about it first. I never make these up: whatever you say is what the site will show.`, undefined, [...(t.recommend ? [USE] : []), ...(t.choices ?? [])]);
  },
  heard(t, answer, { h }) {
    h.saveTask(t, { pending: answer });
    h.tell(t, `Here’s what I’ll save:\n\n> ${answer}\n\nSave it, or tell me what to change.`, undefined, [SAVE, CHANGE]);
  },
  say(t, text, c) {
    const { h } = c;
    if (t.status === 'done') return false;
    const said = text.trim();
    if (said === USE && t.recommend) { trustAsk.heard!(t, String(t.recommend), c); return true; }
    if (said === SAVE && t.pending) {
      const answer = String(t.pending);
      h.call('seo', 'answerTrust', { key: t.trustKey, answer })
        .then(async () => { h.saveTask(t, { pending: null }); h.finish(t, `Answered: ${answer.slice(0, 200)}`, 'Saved in Your business. Flash uses it in every draft from now on; any change to your site still comes to Ready for you for your OK.'); await h.refresh(); h.render(); })
        .catch((e: any) => h.tell(t, `I couldn’t save that: ${e.message}`));
      return true;
    }
    if (said === CHANGE) { h.tell(t, 'Sure. Tell me what to change, or give the whole answer again.'); return true; }
    if ((t.choices ?? []).includes(said)) { trustAsk.heard!(t, said, c); return true; }
    return false; // anything else: Flash replies with Claude, and proposes the answer when it reads one
  },
};

const yours: Flow = {
  open(t, { h }) {
    const steps = (t.todo ?? (Array.isArray(t.steps) ? t.steps : [])).map((s: string, i: number) => `${i + 1}. ${s}`).join('\n');
    h.tell(t, `**${t.title}**\n\n${t.sub ?? ''}${steps ? `\n\nWhat to do:\n${steps}` : ''}\n\nTell me when it’s done, or ask me anything about it.`, undefined, ['It’s done', 'Not now']);
  },
  say(t, text, { h }) {
    if (t.status === 'done') return false;
    if (/^not now/i.test(text)) { h.tell(t, 'No problem. It stays in Ready for you. To come back to it on another day, press **Later** above the message box, or tell me when.'); return true; }
    if (!/^(it[’']?s )?done\b|^i did it/i.test(text.trim())) return false; // anything else: Flash answers with Claude
    h.call('seo', 'taskDone', { id: t.seoTask })
      .then(async () => { h.finish(t, 'Done by you', 'Marked done on the Game plan. The next audit checks it.'); await h.refresh(); h.render(); })
      .catch((e: any) => h.tell(t, `I couldn’t mark it: ${e.message}`));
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
    if (text.trim() === LATER) { h.tell(t, 'Okay. It stays in Ready for you. To come back to it on another day, press **Later** above the message box, or tell me when.'); return true; }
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
