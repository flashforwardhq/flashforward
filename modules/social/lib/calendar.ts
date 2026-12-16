// Social posts: the calendar and everything else the dashboard shows (socialState).
import { logoOf } from './logo.ts';
import { statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as store from '../../../src/store.ts';
import { pathIn, readText, exists, mediaUrl, isoWeek, listDocs } from '../../../src/files.ts';
import { q } from '../../../src/db.ts';
import { loopState } from '../../../src/heartbeat.ts';
import { imageMaker, listPhotos } from '../../../src/media.ts';
import { PURPOSE, GOALS, planOf, weekCounts, mixOf, weekPattern, ymd, dateOf, addDays, mondayOf, weekNo } from './plan.ts';
import * as data from './data.ts';
import { canVideo, listMusic } from './reel.ts';
import { canIgAudio } from './audio.ts';
import { listStyles, stylesStamp, MAKERS, WAITING, GROUPS } from './styles.ts';
import { LESSONS } from './shared.ts';
import { normalizeTargets } from './browser-post.ts';
import { lessonsBody, lessonsParts } from './lessons.ts';

// ---------------------------------------------------------------- the calendar, for the dashboard
export const LIVE = ['queued', 'running'];
export async function liveRuns(bid: number) {
  return q(`SELECT id, step, status, input FROM runs WHERE business_id = $1 AND tool = 'social' AND status = ANY($2) ORDER BY id`, [bid, LIVE]);
}
export const brandHash = (p: ReturnType<typeof planOf>, name: string, bid: number) => createHash('sha1').update(JSON.stringify([p.brand, name, logoOf(bid)?.at ?? '', logoOf(bid)?.src ?? '', listStyles().filter((s) => s.usable).map((s) => s.id), stylesStamp()])).digest('hex').slice(0, 10);
export const previewPath = (id: string) => `social/styles/${id}.png`;

export async function socialState(bid: number) {
  const b = (await store.getBusinessRow(bid))!;
  const p = planOf(b.settings);
  const now = new Date();
  const todayS = ymd(now);
  let slots = await data.listSlots(bid, ymd(addDays(now, -45)), ymd(addDays(now, 95)));
  // Nothing planned ahead yet (a new business, or the tool just turned on): plan now rather than at the next heartbeat.
  if (!slots.some((s) => s.day > todayS) && b.settings.tools?.social !== false) {
    try { if (await data.ensureSlots(bid, p)) slots = await data.listSlots(bid, ymd(addDays(now, -45)), ymd(addDays(now, 95))); } catch (e: any) { console.error(`[social] planning the calendar: ${e.message}`); }
  }
  const [items, ideas, ideaStyles, notes, metrics, runs, docs, igAudio] = await Promise.all([ store.listItems(bid), store.listIdeas(bid, 200),
    data.ideaStylesMap(bid), data.listNotes(bid, 60), data.listMetrics(bid), liveRuns(bid), listDocs(bid, 'social', 80), canIgAudio(bid),
  ]);
  const posts = items.filter((i) => i.tool === 'social' && i.kind === 'post');
  const byItem = new Map(posts.map((i) => [i.id, i]));
  const byIdea = new Map(ideas.map((i) => [i.id, i]));
  const making = new Map<number, number>();
  for (const r of runs) if (r.step === 'write_post' && r.input?.slot) making.set(Number(r.input.slot), r.id);
  // A post waiting on the business's settings (quiet hours, paused, today's limit used) says so instead of "Making…".
  const held = new Map<number, { kind: string; reason: string }>();
  if (runs.some((r) => r.step === 'write_post' && r.status === 'queued')) {
    for (const w of (await loopState(bid))?.waiting ?? []) if (['quiet', 'paused', 'limit'].includes(w.kind)) held.set(w.id, { kind: w.kind, reason: w.reason });
  }
  const m: Record<string, Record<string, data.Metric>> = {};
  for (const x of metrics) (m[x.item_id] ??= {})[x.at] = x;
  const slotById = new Map(slots.map((s) => [s.id, s]));
  const missedOf = (i: store.Item) => {
    if (i.status !== 'approved' || !(i.missed as any)?.at) return null;
    if (new Date((i.missed as any).at).getTime() > now.getTime()) return null;
    const s = i.slot ? slotById.get(Number(i.slot)) : null;
    if (s && dateOf(s.day, s.at).getTime() > now.getTime() + 60_000) return null;
    return i.missed;
  };
  const postView = (i: store.Item) => ({
    id: i.id, status: i.status, title: i.title, images: i.images ?? [], permalink: i.permalink ?? '', style: i.style ?? '', styleName: i.styleName ?? '',
    purpose: i.purpose ?? '', ending: i.ending ?? '', format: i.format ?? '', text: i.text ?? '', video: i.video ?? '', seconds: i.seconds ?? null, when: i.when ?? '',
    run_at: i.run_at ?? null, done_at: i.done_at ?? null, error: i.error ?? '', missed: missedOf(i), check: i.check ?? null, slot: i.slot ?? null, igMedia: !!(i.ig as any)?.media,
    targets: normalizeTargets((i as any).targets), postedTargets: (i as any).postedTargets ?? null,
    audio: (i as any).audio ?? null,
  });
  const cal = slots.map((s) => ({
    ...s,
    idea: s.idea_id && byIdea.get(s.idea_id) ? (({ id, title, angle, why, source, notes: n }) => ({ id, title, angle, why, source, notes: n, style: ideaStyles[id] ?? '' }))(byIdea.get(s.idea_id)!) : null,
    item: s.item_id && byItem.get(s.item_id) ? postView(byItem.get(s.item_id)!) : null,
    making: making.get(s.id) ?? null,
    held: held.get(making.get(s.id) ?? 0) ?? null,
  }));
  const ahead = cal.filter((s) => s.day > todayS && s.state !== 'skipped');
  const soon = ahead.filter((s) => s.day <= ymd(addDays(now, 9)));
  const nextMake = ahead.find((s) => !s.item);
  const scheduled = posts.filter((i) => i.status === 'scheduled').sort((a, c) => String(a.run_at).localeCompare(String(c.run_at)))[0];
  const posted = posts.filter((i) => i.status === 'posted');
  const measured = posted.filter((i) => m[i.id]);
  // This week so far (from Monday on this computer's clock): what Flash did and what the owner did, for the Overview.
  const wk = mondayOf(now);
  const since = (t: unknown) => !!t && new Date(String(t)) >= wk;
  const [read] = await q(`SELECT count(*)::int AS n FROM competitor_posts WHERE business_id = $1 AND seen_at >= $2`, [bid, wk]);
  const thisWeek = {
    found: notes.filter((n) => n.week === isoWeek() && n.kind !== 'result').length,
    read: read?.n ?? 0,
    ideas: ideas.filter((i) => i.source !== 'you' && since(i.created_at)).length,
    made: posts.filter((i) => since(i.created_at)).length,
    approved: posts.filter((i) => ['approved', 'scheduled', 'posted', 'failed'].includes(i.status) && since(i.at)).length,
    posted: posts.filter((i) => i.status === 'posted' && since(i.done_at)).length,
  };
  // The latest lessons from results (or, before there are results, from competitors' posts), and what they changed in the Plan.
  const lessonsFrom = (kind: string) => { const l = notes.filter((n) => n.kind === kind); return l.filter((n) => n.week === l[0]?.week).slice(0, 3); };
  const resultLessons = lessonsFrom('result');
  const lessonNotes = resultLessons.length ? resultLessons : lessonsFrom('competitor');
  const lastDoc = (prefix: string) => docs.find((d: any) => String(d.title).startsWith(prefix))?.updated_at ?? null;
  const photos = listPhotos(bid);
  const styles = listStyles().map((s) => {
    const f = previewPath(s.id);
    return { id: s.id, name: s.name, desc: s.desc, maker: s.maker, makerName: s.usable ? MAKERS[s.maker] : WAITING[s.maker] ?? 'Coming later', purposes: s.purposes, format: s.format, pictures: s.pictures,
      kind: s.kind, group: s.group, need: s.need, next: s.next, example: s.example,
      honest: s.honest, usable: s.usable, on: !p.stylesOff.includes(s.id),
      preview: exists(bid, f) ? `${mediaUrl(bid, f)}?v=${Math.round(statSync(pathIn(bid, f)).mtimeMs)}` : '' };
  });
  return {
    purposes: PURPOSE, goals: Object.fromEntries(Object.entries(GOALS).map(([k, g]) => [k, { name: g.name, d: g.d, mix: g.mix }])),
    plan: p, counts: weekCounts(p), mix: mixOf(p), pattern: weekPattern(p, weekNo(mondayOf(addDays(now, 7)))),
    today: todayS, slots: cal, notes, styles, groups: GROUPS, ideaStyles, igAudio, live: runs.map((r) => ({ id: r.id, step: r.step, status: r.status, input: r.input ?? {} })),
    posts: posts.filter((i) => ['posted', 'scheduled', 'failed', 'approved'].includes(i.status)).map((i) => ({ ...postView(i), metrics: m[i.id] ?? {} })),
    logo: (() => { const l = logoOf(bid); return l ? { url: mediaUrl(bid, l.file), from: l.from, src: l.src, tone: l.tone ?? 'dark' } : null; })(),
    pictures: { photos: photos.length, list: photos.map((ph) => ({ file: ph.file, title: ph.title, src: ph.src, url: mediaUrl(bid, ph.file) })), maker: await imageMaker(bid) },
    lessons: readText(bid, LESSONS) || lessonsBody(lessonsParts(bid)),
    ffmpeg: canVideo(),
    music: listMusic().length,
    musicList: listMusic(),
    pipeline: {
      research: { last: lastDoc('Research for'), findings: notes.filter((n) => n.week === isoWeek()).length },
      plan: { planned: ahead.length, weeks: 4 },
      ideas: { ready: soon.filter((s) => s.idea || s.item).length, open: soon.filter((s) => !s.idea && !s.item).length },
      make: { next: nextMake ? { day: nextMake.day, at: nextMake.at } : null, live: cal.filter((s) => s.making).length },
      you: { waiting: posts.filter((i) => i.status === 'ready').length },
      post: { next: scheduled ? scheduled.run_at : null, posted: posted.length },
      measure: { measured: measured.length, posted: posted.length },
      learn: { last: lastDoc('What Flash learned'), from: resultLessons.length ? 'results' : lessonNotes.length ? 'competitors' : '',
        lessons: lessonNotes.map((n) => ({ text: n.text, week: n.week, evidence: n.evidence })), changed: p.nudgeWhy },
    },
    week: thisWeek,
  };
}
