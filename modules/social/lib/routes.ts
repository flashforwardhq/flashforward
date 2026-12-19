// Social posts: the dashboard’s routes (/api/b/<id>/social/...): the Plan, ideas, styles, music, pictures, metrics.
import { rmSync, readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import * as store from '../../../src/store.ts';
import * as conn from '../../../src/connectors.ts';
import { pathIn, writeFile, writeDoc, readText, exists, mediaUrl, today } from '../../../src/files.ts';
import { listPhotos, canRender, noRenderMessage, renderSlides } from '../../../src/media.ts';
import { type Tool } from '../../../src/tools/types.ts';
import { planOf, mergePlan, dateOf, type Ending, type Purpose } from './plan.ts';
import * as data from './data.ts';
import { listMusic, saveMusic, deleteMusic, canVideo, clipPoster } from './reel.ts';
import { canIgAudio, parseIgAudio, searchIgAudio, bakeReelAudio, type IgAudioTrack } from './audio.ts';
import { parseStyleSpec, nowHM } from './making.ts';
import { getStyle, styleRefs, STYLES_DIR, CLIP_MAKERS, clipCatalogFor, clipPathFor, clampTextScale, kitFor, layout, previewSample, draw, drawReel, sizeOf, withLogo } from './styles.ts';
import { saveLogo, removeLogo, prepareLogo } from './logo.ts';
import { startFirstPosts } from './first-posts.ts';
import { LESSONS, DAY, startSocial } from './shared.ts';
import { lessonsParts, saveLessons, noteChoice } from './lessons.ts';
import { afterApprove, hasPostDestination, reschedulePost } from './posting.ts';
import { normalizeTargets } from './browser-post.ts';
import { brandHash } from './calendar.ts';

export const routes: NonNullable<Tool['routes']> = {
  /** Change the Plan (goal, posts a week, purposes, endings, days, times, brand, styles). Days without an idea are planned again. */
  async plan(bid, body) {
    const b = (await store.getBusinessRow(bid))!;
    const patch = body && typeof body === 'object' ? body : {};
    const next = mergePlan(b.settings, patch);
    await store.setBizSettings(bid, { social: next });
    const replan = ['goal', 'perWeek', 'by', 'counts', 'endings', 'sellOn', 'times', 'days', 'nudges'].some((k) => k in patch);
    const added = replan ? await data.ensureSlots(bid, planOf({ ...b.settings, social: next }), { replan: true }) : 0;
    return { ok: true, added };
  },
  /** One day on the calendar: change its purpose, ending, day or time, skip it, or bring it back. */
  async slot(bid, body) {
    const s = await data.getSlot(bid, Number(body.id));
    if (!s) throw new Error('No such day on the calendar.');
    const item = s.item_id ? await store.getItem(bid, s.item_id) : null;
    if (body.skip === true) {
      if (item && ['scheduled', 'posted'].includes(item.status)) throw new Error('This post is already going up. Take it back in Ready for you first.');
      await data.setSlot(bid, s.id, { state: 'skipped' });
      return { ok: true };
    }
    if (body.skip === false) { await data.setSlot(bid, s.id, { state: s.item_id ? 'made' : s.idea_id ? 'idea' : 'open' }); return { ok: true }; }
    const lockedItem = item && ['scheduled', 'posted'].includes(item.status);
    if (lockedItem) throw new Error('This post is already scheduled or posted.');
    const nextDay = body.day !== undefined ? String(body.day) : s.day;
    if (body.day !== undefined && (!/^\d{4}-\d{2}-\d{2}$/.test(nextDay) || nextDay < today())) throw new Error('Pick today or a future day.');
    const at = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(body.at ?? '')) ? String(body.at) : s.at;
    if (s.item_id && s.state === 'made') {
      if (body.purpose !== undefined && body.purpose !== s.purpose) throw new Error('The post for this day is made. Discard it first to change what the day is for.');
      if (body.ending !== undefined && body.ending !== s.ending) throw new Error('The post for this day is made. Discard it first to change its ending.');
      if (body.style !== undefined && body.style !== s.style) throw new Error('The post for this day is made. Discard it first to change its style.');
      await data.setSlot(bid, s.id, { day: nextDay, at });
      if (item) {
        const futureSlot = dateOf(nextDay, at).getTime() > Date.now() + 60_000;
        await store.patchItem(bid, item.id, { when: `Goes up ${DAY(nextDay)}, ${at}`, ...(futureSlot ? { missed: null } : {}) });
        if (item.status === 'approved' && futureSlot && (await hasPostDestination(bid, item))) {
          await afterApprove(bid, (await store.getItem(bid, item.id))!);
        }
      }
      return { ok: true };
    }
    const purpose = body.purpose !== undefined ? (data.isPurpose(body.purpose) ? body.purpose : null) : s.purpose;
    if (!purpose) throw new Error('Unknown purpose.');
    let ending: Ending = body.ending !== undefined ? (data.isEnding(body.ending) ? body.ending : s.ending) : s.ending;
    if (ending === purpose) ending = '';
    const style = body.style !== undefined ? parseStyleSpec(body.style) : s.style;
    const note = body.note !== undefined ? String(body.note ?? '').trim().slice(0, 300) : s.note;
    // A new purpose needs a new idea: the old one goes back to the list.
    const changed = purpose !== s.purpose;
    await data.setSlot(bid, s.id, { day: nextDay, purpose, ending, style, note, at, ...(changed ? { idea_id: null, state: 'open' } : {}) });
    if (changed && s.idea_id) await store.setIdea(bid, s.idea_id, { status: 'new' });
    else if (s.idea_id) await data.setIdeaPurpose(bid, s.idea_id, { ending });
    return { ok: true };
  },
  /** Add a post to a day yourself (today or any future day; never limited by the weekly Plan). */
  async addSlot(bid, body) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(body.day)) || String(body.day) < today()) throw new Error('Pick today or a future day.');
    if (!data.isPurpose(body.purpose)) throw new Error('Pick what the post is for.');
    const ending: Ending = data.isEnding(body.ending) && body.ending !== body.purpose ? body.ending : '';
    const style = body.style !== undefined ? parseStyleSpec(body.style) : '';
    const note = body.note !== undefined ? String(body.note ?? '').trim().slice(0, 300) : '';
    const id = await data.addSlot(bid, { day: body.day, at: /^([01]\d|2[0-3]):[0-5]\d$/.test(String(body.at)) ? body.at : planOf((await store.getBusinessRow(bid))!.settings).times[0], purpose: body.purpose, ending, style, note, source: 'you' });
    return { id };
  },
  /** Your own idea, with what it's for, optionally for a day on the calendar. */
  async idea(bid, body) {
    const style = body.style !== undefined ? parseStyleSpec(body.style) : '';
    const id = await store.addIdea(bid, { title: body.title, angle: body.angle, purpose: body.purpose, ending: body.ending }, 'you');
    if (style) await data.setIdeaStyle(bid, id, style);
    if (body.slot) {
      const s = await data.getSlot(bid, Number(body.slot));
      if (s && !s.item_id) {
        if (s.idea_id) await store.setIdea(bid, s.idea_id, { status: 'new' });
        await data.setIdeaPurpose(bid, id, { purpose: s.purpose, ending: s.ending });
        await data.setSlot(bid, s.id, { idea_id: id, state: 'idea', ...(style && !s.style ? { style } : {}) });
      }
    }
    return { id };
  },
  /** Pin or clear the style/format constraint on an unmade idea. */
  async ideaStyle(bid, body) {
    const id = Number(body.id);
    if (!id) throw new Error('No such idea.');
    const style = parseStyleSpec(body.style);
    if (!(await data.setIdeaStyle(bid, id, style))) throw new Error('No such idea.');
    return { ok: true };
  },
  /** A research finding is wrong or not useful: drop it (or bring it back). */
  async note(bid, body) {
    const ok = await data.setNote(bid, Number(body.id), body.status === 'new' ? 'new' : 'dropped');
    if (!ok) throw new Error('No such finding.');
    return { ok };
  },
  /** Switch a style on or off for Flash's choices. */
  async style(bid, body) {
    const b = (await store.getBusinessRow(bid))!;
    const p = planOf(b.settings);
    if (!getStyle(String(body.id))?.usable) throw new Error('That style can’t be made yet.');
    const off = new Set(p.stylesOff);
    if (body.on) off.delete(String(body.id)); else off.add(String(body.id));
    await store.setBizSettings(bid, { social: mergePlan(b.settings, { stylesOff: [...off] }) });
    return { ok: true };
  },
  /** Edit the words on the slides (and the caption): drawn again at once, no Claude. */
  async rewrite(bid, body) {
    const item = await store.getItem(bid, String(body.item ?? ''));
    if (!item || item.tool !== 'social' || item.status !== 'ready') throw new Error('Only a post waiting for you can be edited.');
    const style = getStyle(String(item.style ?? ''));
    if (!style) throw new Error('This post was made before styles: edit its caption instead.');
    const b = (await store.getBusinessRow(bid))!;
    const p = planOf(b.settings);
    const assets = (Array.isArray(item.assets) ? item.assets : []).map(String);
    const content = body.content && typeof body.content === 'object' ? body.content : item.content;
    const textScale = body.textScale !== undefined ? clampTextScale(body.textScale) : clampTextScale((item as any).textScale);
    const kit = kitFor(b.name, p, (await conn.secretOf(bid, 'instagram_api'))?.data?.username ?? '', assets.map((a) => basename(a)), (item.ending ?? '') as Ending, textScale);
    const v = Date.now().toString(36);
    const drawn = await draw(bid, style, content, kit, assets, (i) => `${item.folder}/slide-${i + 1}-e${v}.png`);
    // A Reel is made again from the new screens (seconds, with ffmpeg; no Claude).
    const reel = style.kind === 'reel' ? await drawReel(bid, style, content, kit, drawn, `${item.folder}/reel-e${v}.mp4`) : null;
    const dryVideo = reel ? reel.video : '';
    let nextAudio = (item as any).audio;
    if (reel && nextAudio?.audio_id) {
      const baked = await bakeReelAudio(bid, dryVideo, `${item.folder}/reel-e${v}-mix.mp4`, nextAudio);
      reel.video = baked.video;
      nextAudio = baked.audio;
    }
    const text = typeof body.caption === 'string' && body.caption.trim() ? body.caption.trim().slice(0, 2200) : String(item.text ?? '');
    writeFile(bid, `${item.folder}/caption.txt`, `${text}\n`);
    await store.putItem(bid, { ...item, content, text, textScale, files: reel ? [reel.video] : drawn, images: (reel?.frames ?? drawn).map((f) => mediaUrl(bid, f)), format: reel ? 'reel' : drawn.length > 1 ? 'carousel' : 'single',
      ...(reel ? { video: mediaUrl(bid, reel.video), dryVideo, seconds: reel.length, ...(nextAudio !== undefined ? { audio: nextAudio } : {}) } : {}), edited: true });
    await noteChoice(bid, item, 'edit');
    return { item: await store.getItem(bid, item.id) };
  },
  /** Make the same post again with another style or ending. The new one replaces this one in Ready for you. */
  async redo(bid, body) {
    const item = await store.getItem(bid, String(body.item ?? ''));
    if (!item || item.tool !== 'social' || item.status !== 'ready') throw new Error('Only a post waiting for you can be made again.');
    if (body.style && !getStyle(String(body.style))?.usable) throw new Error('That style can’t be made yet.');
    const input: Record<string, unknown> = { slot: item.slot ?? undefined, idea: item.idea ?? undefined, replace: item.id };
    if (body.style) input.style = String(body.style); else if (body.ending === undefined) input.not = item.style;
    if (body.ending !== undefined) { if (!data.isEnding(body.ending)) throw new Error('Unknown ending.'); input.ending = body.ending; if (!body.style) input.style = item.style; }
    return { run: await startSocial(bid, 'write_post', input, body.style ? 'You asked for another style' : 'You asked for another ending') };
  },
  /** Make the post for one day now (instead of the day before), or for one idea from the list (with optional style). */
  async make(bid, body) {
    const style = body.style !== undefined ? parseStyleSpec(body.style) : '';
    const extra: Record<string, unknown> = {
      ...(style ? { style } : {}),
      ...(body.audio !== undefined ? { audio: body.audio } : {}),
    };
    if (!body.slot && body.idea) {
      const idea = await store.getIdea(bid, Number(body.idea));
      if (!idea || idea.status === 'used' || idea.status === 'dropped') throw new Error('That idea isn’t on the list any more.');
      return { run: await startSocial(bid, 'write_post', { idea: idea.id, ...extra }, 'You asked') };
    }
    if (!body.slot) return { run: await startSocial(bid, 'write_post', extra, 'You asked') };
    const s = await data.getSlot(bid, Number(body.slot));
    if (!s) throw new Error('No such day on the calendar.');
    if (s.item_id) { const it = await store.getItem(bid, s.item_id); if (it && it.status !== 'discarded') throw new Error('This day’s post is already made.'); }
    return { run: await startSocial(bid, 'write_post', { slot: s.id, ...extra }, 'You asked') };
  },
  /** Dedicated Create post workflow: combine idea, style, music, and schedule (today/custom/plan) without consuming weekly Plan caps. */
  async create(bid, body) {
    const style = body.style !== undefined ? parseStyleSpec(body.style) : '';
    // Style first (decided 2026-12-17): the idea and the purpose are optional for every style. Left out, Flash decides
    // them while making the post for this style (lib/compose.ts).
    const choose = !data.isPurpose(body.purpose);
    const purpose: Purpose = choose ? 'show' : body.purpose;
    // A clip the owner chose for a clip style (else one is picked at random when the post is made).
    const st = style && !style.startsWith('@') ? getStyle(style) : null;
    const clip = String(body.clip ?? '').trim();
    if (clip && !(st && clipCatalogFor(st.maker).some((c) => c.file === clip))) throw new Error('That clip isn’t in the library for this style.');
    const ending: Ending = !choose && data.isEnding(body.ending) && body.ending !== purpose ? body.ending : '';
    const note = String(body.note ?? '').trim().slice(0, 300);
    const when = body.when === 'now' || body.when === 'custom' ? body.when : 'plan';
    const day = when === 'now' ? today() : String(body.day ?? today());
    const at = when === 'now' ? nowHM() : (/^([01]\d|2[0-3]):[0-5]\d$/.test(String(body.at ?? '')) ? String(body.at) : planOf((await store.getBusinessRow(bid))!.settings).times[0]);
    if (when === 'custom' && (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < today())) throw new Error('Pick today or a future day.');

    const ideaIdParam = Number(body.ideaId) || 0;
    const ideaTitle = String(body.ideaTitle ?? '').trim().slice(0, 140);
    const ideaAngle = String(body.ideaAngle ?? '').trim().slice(0, 300);

    const audio = body.audio !== undefined ? body.audio : undefined;
    let ideaId = ideaIdParam;
    if (!ideaId && ideaTitle) {
      ideaId = await store.addIdea(bid, { title: ideaTitle, angle: ideaAngle, purpose: choose ? '' : purpose, ending }, 'you');
      if (style) await data.setIdeaStyle(bid, ideaId, style);
    }
    let slotId: number | undefined;
    if (when === 'now' || when === 'custom') {
      slotId = await data.addSlot(bid, { day, at, purpose, ending, style, note, source: 'you' });
      if (ideaId) await data.setSlot(bid, slotId, { idea_id: ideaId, state: 'idea' });
    }
    const input: Record<string, unknown> = {
      ...(slotId ? { slot: slotId } : {}),
      ...(ideaId ? { idea: ideaId } : {}),
      ...(style ? { style } : {}),
      ...(note ? { direction: note } : {}),
      ...(audio !== undefined ? { audio } : {}),
      ...(when === 'plan' ? {} : { purpose, ending }),
      ...(choose ? { choose: true } : {}),
      ...(clip ? { clip } : {}),
      // With no idea and no day of its own, it mustn't take the next planned day and that day's idea: it gets a day once made.
      ...(!ideaId && !slotId ? { noSlot: true } : {}),
    };
    return { run: await startSocial(bid, 'write_post', input, 'You created a post') };
  },
  /** Search Instagram's commercial-safe Audio API catalog by mood or keyword. */
  async searchMusic(bid, body) {
    const connected = await canIgAudio(bid);
    if (!connected) return { connected: false, tracks: [] };
    const tracks = await searchIgAudio(bid, String(body.query ?? ''), 15);
    return { connected: true, tracks };
  },
  /** Attach, swap, or clear the Instagram Audio API track on a Reel waiting in Ready for you (fast ffmpeg stream mix). */
  async setAudio(bid, body) {
    const item = await store.getItem(bid, String(body.item ?? ''));
    if (!item || item.tool !== 'social' || item.status !== 'ready' || item.format !== 'reel') throw new Error('Only a Reel waiting for you can change its music.');
    const dryVideo = String((item as any).dryVideo || (Array.isArray(item.files) ? item.files[0] : '') || '');
    if (!dryVideo || !exists(bid, dryVideo)) throw new Error('This Reel’s video file is missing. Make it again.');
    if (body.audio && typeof body.audio === 'object') {
      const parsed = parseIgAudio(body.audio, String(body.audio.mood ?? '').trim() || undefined);
      if (!parsed) throw new Error('Invalid audio track.');
      const nextAudio: IgAudioTrack = {
        ...parsed,
        audio_volume: Math.max(0, Math.min(100, Math.round(Number(body.audio.audio_volume ?? (item as any).audio?.audio_volume ?? 80)))),
        video_volume: Math.max(0, Math.min(100, Math.round(Number(body.audio.video_volume ?? ((item as any).hasClipAudio ? 50 : 0))))),
      };
      const v = Date.now().toString(36);
      const baked = await bakeReelAudio(bid, dryVideo, `${item.folder}/reel-m${v}.mp4`, nextAudio);
      await store.patchItem(bid, item.id, { dryVideo, files: [baked.video], video: mediaUrl(bid, baked.video), audio: baked.audio });
    } else {
      await store.patchItem(bid, item.id, { dryVideo, files: [dryVideo], video: mediaUrl(bid, dryVideo), audio: null });
    }
    return { item: await store.getItem(bid, item.id) };
  },
  /** Each style's reference posts (styles/<id>/refs/), as pictures for the style picker to cycle through. */
  async refs() {
    const out: Record<string, string[]> = {};
    for (const id of readdirSync(STYLES_DIR)) {
      const r = styleRefs(id).slice(0, 4);
      if (r.length) out[id] = r.map((x) => `data:image/${/\.png$/i.test(x.file) ? 'png' : /\.webp$/i.test(x.file) ? 'webp' : 'jpeg'};base64,${readFileSync(x.path).toString('base64')}`);
    }
    return { refs: out };
  },
  /** List available UGC or meme clips for the dashboard picker. */
  async clips(_bid, body) {
    const maker = String(body.maker ?? '');
    if (!CLIP_MAKERS.includes(maker)) return { clips: [] };
    const q = String(body.query ?? '').trim().toLowerCase();
    const all = clipCatalogFor(maker);
    const filtered = (q ? all.filter((c) => c.file.toLowerCase().includes(q) || c.mood.toLowerCase().includes(q) || c.desc.toLowerCase().includes(q)) : all).slice(0, 80);
    // A clip with no link (on this computer only, like the hooks) gets a still to show instead.
    const clips = await Promise.all(filtered.map(async (c) => {
      if (c.url || !canVideo()) return c;
      try {
        const path = await clipPathFor(maker, c.file);
        if (!path) return c;
        const still = await clipPoster(path, join(dirname(path), '.posters', `${basename(path)}.jpg`));
        return { ...c, poster: `data:image/jpeg;base64,${readFileSync(still).toString('base64')}` };
      } catch { return c; }
    }));
    return { clips };
  },
  /** Swap the background clip on a clip Reel in Ready for you (fast ffmpeg re-render, no Claude call). */
  async swapClip(bid, body) {
    const item = await store.getItem(bid, String(body.item ?? ''));
    if (!item || item.tool !== 'social' || item.status !== 'ready') throw new Error('Only a post waiting for you can swap its clip.');
    const style = getStyle(String(item.style ?? ''));
    if (!style || !CLIP_MAKERS.includes(style.maker)) throw new Error('This style doesn’t use a clip.');
    const clip = String(body.clip ?? '').trim();
    if (!clip) throw new Error('Choose a clip.');
    const b = (await store.getBusinessRow(bid))!;
    const p = planOf(b.settings);
    const assets = (Array.isArray(item.assets) ? item.assets : []).map(String);
    const content = { ...(item.content as any ?? {}), clip };
    const kit = kitFor(b.name, p, (await conn.secretOf(bid, 'instagram_api'))?.data?.username ?? '', assets.map((a) => basename(a)), (item.ending ?? '') as Ending, clampTextScale((item as any).textScale));
    const v = Date.now().toString(36);
    const drawn = await draw(bid, style, content, kit, assets, (i) => `${item.folder}/slide-${i + 1}-c${v}.png`);
    const reel = await drawReel(bid, style, content, kit, drawn, `${item.folder}/reel-c${v}.mp4`);
    const dryVideo = reel.video;
    const curAudio = (item as any).audio;
    let nextAudio = curAudio?.audio_id ? { ...curAudio, video_volume: reel.hasAudio ? 50 : 0 } : curAudio;
    if (nextAudio?.audio_id) {
      const baked = await bakeReelAudio(bid, dryVideo, `${item.folder}/reel-c${v}-mix.mp4`, nextAudio);
      reel.video = baked.video;
      nextAudio = baked.audio;
    }
    await store.putItem(bid, {
      ...item,
      content,
      files: [reel.video],
      images: reel.frames.map((f) => mediaUrl(bid, f)),
      video: mediaUrl(bid, reel.video),
      dryVideo,
      seconds: reel.length,
      hasClipAudio: reel.hasAudio,
      ...(nextAudio !== undefined ? { audio: nextAudio } : {}),
    });
    return { item: await store.getItem(bid, item.id) };
  },
  /** Save which sites the owner chose to post this post to with their browser agent (Instagram, X). */
  async targets(bid, body) {
    const item = await store.getItem(bid, String(body.item ?? ''));
    if (!item || item.tool !== 'social' || item.kind !== 'post') throw new Error('No such post.');
    if (['scheduled', 'posted'].includes(item.status)) throw new Error('This post is already scheduled or posted.');
    const targets = normalizeTargets(body.targets);
    await store.patchItem(bid, item.id, { targets });
    return { ok: true, targets, item: await store.getItem(bid, item.id) };
  },
  /** Why you discarded a post: it goes into the lessons. */
  async reason(bid, body) {
    const item = await store.getItem(bid, String(body.item ?? ''));
    if (!item || item.tool !== 'social') throw new Error('No such post.');
    const why = String(body.reason ?? '').trim().slice(0, 200);
    if (why) await noteChoice(bid, item, 'discard', why);
    return { ok: true };
  },
  /** Add or remove one of your rules in social/lessons.md, or save the whole file as edited. */
  async lessons(bid, body) {
    const rule = (x: unknown) => `- ${String(x ?? '').replace(/\s+/g, ' ').trim().slice(0, 280)}`;
    if (typeof body.add === 'string' && body.add.trim()) {
      const parts = lessonsParts(bid);
      const line = rule(body.add);
      if (!parts['Your rules'].includes(line)) parts['Your rules'] = [...parts['Your rules'], line].slice(-50);
      await saveLessons(bid, parts);
      return { lessons: readText(bid, LESSONS) };
    }
    if (typeof body.remove === 'string' && body.remove.trim()) {
      const parts = lessonsParts(bid);
      parts['Your rules'] = parts['Your rules'].filter((l) => l !== rule(body.remove));
      await saveLessons(bid, parts);
      return { lessons: readText(bid, LESSONS) };
    }
    const next = String(body.body ?? '').trim().slice(0, 12_000);
    if (!next) throw new Error('Lessons can’t be empty.');
    await writeDoc(bid, { module: 'social', kind: 'lessons', path: LESSONS, title: 'Lessons for Social posts', summary: 'Edited in dashboard', body: next });
    return { lessons: next };
  },
  /** Upload a product photo to library/ so Flash can use it in posts. */
  async uploadPhoto(bid, body) {
    const m = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(body.dataUrl ?? ''));
    if (!m) throw new Error('Choose a PNG, JPEG or WebP picture.');
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length < 1024 || buf.length > 8 * 1024 * 1024) throw new Error('Picture must be under 8 MB.');
    const ext = m[1] === 'jpeg' ? '.jpg' : `.${m[1]}`;
    const name = `custom-${Date.now().toString(36)}${ext}`;
    const file = `library/${name}`;
    writeFile(bid, file, buf);
    const photos = listPhotos(bid);
    const title = String(body.title ?? '').trim().slice(0, 90) || `Uploaded ${today()}`;
    photos.unshift({ file, title, src: 'Uploaded by you' });
    writeFile(bid, 'library/photos.json', JSON.stringify(photos, null, 2));
    return { photo: { file, title, src: 'Uploaded by you', url: mediaUrl(bid, file) } };
  },
  /** The owner finished setting up with Flash (POST /api/b/<id>/onboarded): make the first 3 posts, once. */
  async onboarded(bid) {
    return startFirstPosts(bid);
  },
  /** Upload the business's logo (replaces the one Flash found; Flash never swaps it back). */
  async uploadLogo(bid, body) {
    const m = /^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,([A-Za-z0-9+/=]+)$/.exec(String(body.dataUrl ?? ''));
    if (!m) throw new Error('Choose a PNG, JPEG, WebP or SVG picture.');
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length < 100 || buf.length > 5 * 1024 * 1024) throw new Error('The logo must be under 5 MB.');
    const ready = await prepareLogo(buf);
    const l = saveLogo(bid, ready.buf, 'Uploaded by you', 'you', { solid: ready.solid });
    await startSocial(bid, 'previews', {}, 'Your new logo').catch(() => null);
    return { logo: { ...l, url: mediaUrl(bid, l.file) } };
  },
  /** No logo on posts (the business name stands in); Flash doesn't put one back by itself. */
  async deleteLogo(bid) {
    removeLogo(bid);
    await startSocial(bid, 'previews', {}, 'You removed the logo').catch(() => null);
    return { ok: true };
  },
  /** Remove a photo from library/photos.json and delete its file. */
  async deletePhoto(bid, body) {
    const file = String(body.file ?? '');
    if (!file.startsWith('library/')) throw new Error('Invalid photo.');
    const photos = listPhotos(bid).filter((p) => p.file !== file);
    writeFile(bid, 'library/photos.json', JSON.stringify(photos, null, 2));
    try { rmSync(pathIn(bid, file), { force: true }); } catch { /* already gone */ }
    return { ok: true };
  },
  /** Draw all slides of a style's sample in the brand kit for the Styles preview modal. */
  async stylePreview(bid, body) {
    const s = getStyle(String(body.id ?? ''));
    if (!s || !s.usable || !s.sample) throw new Error('No sample for this style.');
    const b = (await store.getBusinessRow(bid))!;
    const p = planOf(b.settings);
    const h = brandHash(p, b.name, bid);
    const dir = `social/styles/samples/${s.id}-${h}`;
    const first = `${dir}/slide-1.png`;
    if (exists(bid, first)) {
      const imgs: string[] = [];
      for (let i = 1; i <= 12; i++) {
        const f = `${dir}/slide-${i}.png`;
        if (!exists(bid, f)) break;
        imgs.push(mediaUrl(bid, f));
      }
      if (imgs.length) return { images: imgs };
    }
    if (!canRender()) throw new Error(noRenderMessage('previews'));
    const handle = (await conn.secretOf(bid, 'instagram_api'))?.data?.username ?? '';
    const { kit, assets } = withLogo(bid, kitFor(b.name, p, handle, [], s.sample?.ending ? 'sell' : ''));
    const html = await layout(s, previewSample(s), kit);
    const files = await renderSlides(bid, html, assets, (i) => `${dir}/slide-${i + 1}.png`, sizeOf(s));
    return { images: files.map((f) => mediaUrl(bid, f)) };
  },
  /** Upload a royalty-free audio track into data/music/ for Reels. */
  async uploadMusic(_bid, body) {
    const m = /^data:audio\/[\w.+-]+;base64,([A-Za-z0-9+/=]+)$/.exec(String(body.dataUrl ?? ''));
    if (!m) throw new Error('Choose an MP3, M4A, AAC or WAV audio file.');
    const file = saveMusic(String(body.name ?? 'track.mp3'), Buffer.from(m[1], 'base64'));
    return { file, tracks: listMusic() };
  },
  /** Remove an audio track from data/music/. */
  async deleteMusic(_bid, body) {
    deleteMusic(String(body.file ?? ''));
    return { ok: true, tracks: listMusic() };
  },
  /** Move an approved/missed (or failed) post to the next open slot on the calendar and schedule it. */
  async reschedule(bid, body) {
    return reschedulePost(bid, String(body.item ?? ''));
  },
  /** Schedule an approved post for its calendar slot (when its slot time is ahead). */
  async schedule(bid, body) {
    const item = await store.getItem(bid, String(body.item ?? ''));
    if (!item || item.tool !== 'social' || item.kind !== 'post') throw new Error('No such post.');
    if (item.status !== 'approved') throw new Error('Only an approved post can be scheduled.');
    if (!(await hasPostDestination(bid, item))) throw new Error('Connect Instagram posting and an image host (ImgBB), or select Instagram or X under Post with Claude / Antigravity first.');
    await store.patchItem(bid, item.id, { missed: null });
    await afterApprove(bid, (await store.getItem(bid, item.id))!);
    return { item: await store.getItem(bid, item.id) };
  },
  /** Move an approved/scheduled/failed post back to Ready for you so it won't post. */
  async unapprove(bid, body) {
    const id = String(body.item ?? '');
    const r = await store.moveItem(bid, id, 'unapprove');
    if (r.error) throw new Error(r.error);
    if (r.item) await noteChoice(bid, r.item, 'unapprove', '');
    return { item: r.item };
  },
  /** Record numbers manually for a post you put up yourself (when Instagram API isn't connected). */
  async metric(bid, body) {
    const item = await store.getItem(bid, String(body.item ?? ''));
    if (!item || item.tool !== 'social' || item.status !== 'posted') throw new Error('Only a posted post can record numbers.');
    const at = body.at === '48h' ? '48h' : '7d';
    const n = (v: unknown) => (v === '' || v == null ? null : Math.max(0, Math.round(Number(v))));
    await data.saveMetric(bid, item.id, at, {
      reach: n(body.reach), views: n(body.views), likes: n(body.likes), saves: n(body.saves), shares: n(body.shares), comments: n(body.comments), error: '',
    });
    return { ok: true };
  },
};
