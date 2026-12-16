// Social posts: posting on Instagram after you approve, and reading how each post did.
import { readFileSync } from 'node:fs';
import { q } from '../../../src/db.ts';
import { startNow, enqueue, nudge } from '../../../src/heartbeat.ts';
import { businessLoop, inQuiet } from '../../../src/loop-settings.ts';
import * as store from '../../../src/store.ts';
import * as conn from '../../../src/connectors.ts';
import { pathIn, exists, mediaUrl, today } from '../../../src/files.ts';
import { toJpeg, hostImage } from '../../../src/media.ts';
import { recordUse } from '../../../src/usage.ts';
import { addDays, dateOf, planOf, ymd, type Purpose } from './plan.ts';
import * as data from './data.ts';
import { findPlace, moveIdea } from './making.ts';
import { bakeReelAudio } from './audio.ts';
import { DAY } from './shared.ts';
import { normalizeTargets, publishBrowserTargets, resolvePublishPlan, TARGET_META } from './browser-post.ts';

// ---------------------------------------------------------------- posting on Instagram & browser destinations
/** The connectors posting needs: Instagram, and for pictures an image host (a Reel's video is uploaded to Instagram directly). */
export const canPost = async (bid: number, item?: store.Item) => (await conn.isOn(bid, ['instagram_api'])) && (item?.format === 'reel' || (await conn.isOn(bid, ['imgbb'])));
/** Whether a post has any automatic publishing destination (browser agent targets or Instagram API). */
export const hasPostDestination = async (bid: number, item?: store.Item) => normalizeTargets((item as any)?.targets).length > 0 || (await canPost(bid, item));

/** `base` is graph.facebook.com (Unified login: system-user token) or graph.instagram.com (Instagram login, older apps). */
export async function ig(method: 'GET' | 'POST', path: string, token: { key: string; base: string }, params: Record<string, string> = {}, signal?: AbortSignal) {
  const url = new URL(`${token.base}/${path}`);
  const body = new URLSearchParams(params);
  if (method === 'GET') for (const [k, v] of body) url.searchParams.set(k, v);
  const res = await fetch(url, { method, headers: { Authorization: `Bearer ${token.key}` }, body: method === 'POST' ? body : undefined,
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(60_000)]) : AbortSignal.timeout(60_000) });
  const j: any = await res.json().catch(() => ({}));
  if (!res.ok || j.error) throw new Error(`Instagram: ${j?.error?.error_user_msg || j?.error?.message || res.status}`);
  return j;
}
export async function igToken(bid: number) {
  const s = await conn.secretOf(bid, 'instagram_api');
  if (!s?.key || !s.data?.userId) return null;
  return { token: { key: s.key, base: s.data.api === 'unified' ? conn.FB : conn.IG }, user: String(s.data.userId) };
}
export const wait = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
  const t = setTimeout(resolve, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); reject(new Error('Stopped.')); }, { once: true });
});

/**
 * Post one approved item. Every id Instagram gives back is saved on the item at once, so a retry picks up where
 * this stopped and never publishes twice.
 */
export async function publishPost(bid: number, item: store.Item, signal: AbortSignal, step: (label: string) => any) {
  const t = await igToken(bid);
  if (!t) throw new Error('Instagram posting isn’t connected.');
  if (item.format === 'reel') return publishReel(bid, item, t, signal, step);
  const host = await conn.secretOf(bid, 'imgbb');
  if (!host?.key) throw new Error('No image host is connected (ImgBB).');
  const { token, user } = t;
  const files: string[] = Array.isArray(item.files) ? (item.files as string[]).slice(0, 10) : [];
  if (!files.length) throw new Error('This post has no pictures.');
  const caption = String(item.text ?? '').slice(0, 2200);
  const saved: any = { ...(item.ig as any ?? {}) };
  const save = (patch: Record<string, unknown>) => { Object.assign(saved, patch); return store.patchItem(bid, item.id, { ig: saved }); };

  // Already published on an earlier try? Then only the link is missing.
  if (saved.container && !saved.media) {
    const st = await ig('GET', saved.container, token, { fields: 'status_code' }, signal).catch(() => null);
    if (st?.status_code === 'PUBLISHED') {
      const last = await ig('GET', `${user}/media`, token, { fields: 'id,permalink', limit: '1' }, signal);
      const m = last.data?.[0];
      if (m) { await save({ media: m.id }); return { media: m.id, permalink: m.permalink ?? '' }; }
    }
    if (st?.status_code === 'EXPIRED' || st?.status_code === 'ERROR') { delete saved.container; delete saved.children; }
  }

  if (!saved.container) {
    // 1. JPEGs on a public address for an hour.
    let row = step(`Putting ${files.length} slide${files.length === 1 ? '' : 's'} online for Instagram`);
    const urls: string[] = [];
    for (const [i, f] of files.entries()) {
      const jpg = await toJpeg(bid, f, f.replace(/\.\w+$/, '.ig.jpg'));
      urls.push(await hostImage(host.key, readFileSync(pathIn(bid, jpg)), `${item.id}-${i + 1}.jpg`, signal));
    }
    row.status = 'ok';
    // 2. Containers: one per slide for a carousel, then the carousel with the caption.
    row = step(files.length > 1 ? 'Building the carousel on Instagram' : 'Sending the picture to Instagram');
    const ai: Record<string, string> = item.ai ? { is_ai_generated: 'true' } : {};
    if (urls.length === 1) {
      const c = await ig('POST', `${user}/media`, token, { image_url: urls[0], caption, ...ai }, signal);
      await save({ container: c.id });
    } else {
      const children: string[] = [];
      for (const u of urls) children.push((await ig('POST', `${user}/media`, token, { image_url: u, is_carousel_item: 'true' }, signal)).id);
      await save({ children });
      const c = await ig('POST', `${user}/media`, token, { media_type: 'CAROUSEL', children: children.join(','), caption, ...ai }, signal);
      await save({ container: c.id });
    }
    row.status = 'ok';
  }

  // 3. Wait until Instagram has fetched everything (usually seconds; Meta says check up to 5 minutes).
  let row = step('Waiting for Instagram to get the pictures');
  for (let i = 0; ; i++) {
    const st = await ig('GET', saved.container, token, { fields: 'status_code,status' }, signal);
    if (st.status_code === 'FINISHED') break;
    if (st.status_code === 'PUBLISHED') break;
    if (st.status_code === 'ERROR' || st.status_code === 'EXPIRED') { await save({ container: null, children: null }); throw new Error(`Instagram couldn’t use the pictures (${st.status || st.status_code}).`); }
    if (i >= 30) throw new Error('Instagram took more than 5 minutes to get the pictures. It tries again.');
    await wait(10_000, signal);
  }
  row.status = 'ok';
  // 4. Publish, and keep the id at once.
  row = step('Publishing');
  const pub = await ig('POST', `${user}/media_publish`, token, { creation_id: saved.container }, signal);
  await save({ media: pub.id });
  void recordUse({ service: 'instagram', units: 1, costKind: 'free', label: { business: bid } });
  const m = await ig('GET', pub.id, token, { fields: 'permalink' }, signal).catch(() => ({ permalink: '' }));
  row.status = 'ok';
  return { media: pub.id as string, permalink: String(m.permalink ?? '') };
}

/**
 * Post one approved Reel with Instagram's resumable upload: a REELS container, the MP4 sent straight to the address
 * Instagram gives back (no web host needed), then wait while Instagram processes it, then publish. As with posts,
 * every id is saved at once, so a retry never posts twice; an upload that didn't finish starts over with a new container.
 */
export async function publishReel(bid: number, item: store.Item, t: { token: { key: string; base: string }; user: string }, signal: AbortSignal, step: (label: string) => any) {
  const { token, user } = t;
  let file = Array.isArray(item.files) ? String(item.files[0] ?? '') : '';
  if (!/\.mp4$/i.test(file) || !exists(bid, file)) throw new Error('This Reel has no video file. Make it again.');
  const caption = String(item.text ?? '').slice(0, 2200);
  const saved: any = { ...(item.ig as any ?? {}) };
  const save = (patch: Record<string, unknown>) => { Object.assign(saved, patch); return store.patchItem(bid, item.id, { ig: saved }); };
  const hint = token.base === conn.FB ? '' : ' (Reels are tested with the token from “API setup with Unified login”.)';

  // Already published on an earlier try? Then only the link is missing.
  if (saved.container && !saved.media) {
    const st = await ig('GET', saved.container, token, { fields: 'status_code' }, signal).catch(() => null);
    if (st?.status_code === 'PUBLISHED') {
      const last = await ig('GET', `${user}/media`, token, { fields: 'id,permalink', limit: '1' }, signal);
      const m = last.data?.[0];
      if (m) { await save({ media: m.id }); return { media: m.id, permalink: m.permalink ?? '' }; }
    }
    if (st?.status_code === 'EXPIRED' || st?.status_code === 'ERROR' || !saved.uploaded) await save({ container: null, uploaded: false });
  }

  let row: any;
  if (!saved.container) {
    // Legacy Reels created before local audio baking get their Meta track mixed directly into the MP4 before upload,
    // because upload_type=resumable does not reliably attach server-side audio_configuration.
    const curAudio = (item as any).audio;
    if (curAudio?.audio_id && !curAudio?.baked) {
      row = step('Adding music to the Reel');
      const dryRel = String((item as any).dryVideo || file);
      const baked = await bakeReelAudio(bid, dryRel, file.replace(/\.mp4$/i, `-m${Date.now().toString(36)}.mp4`), curAudio, signal);
      file = baked.video;
      await store.patchItem(bid, item.id, { dryVideo: dryRel, files: [baked.video], video: mediaUrl(bid, baked.video), audio: baked.audio });
      row.status = 'ok';
    }
    // 1. A container for the Reel, and the address to send the video to.
    row = step('Sending the Reel to Instagram');
    const bytes = readFileSync(pathIn(bid, file));
    const ai: Record<string, string> = item.ai ? { is_ai_generated: 'true' } : {};
    const c = await ig('POST', `${user}/media`, token, { media_type: 'REELS', upload_type: 'resumable', caption, ...ai }, signal)
      .catch((e: any) => { throw new Error(`${e.message}${hint}`); });
    // The upload address comes back from Instagram (rupload.facebook.com); a local fake Instagram for tests is plain http.
    if (!c?.id || !/^(https:\/\/|http:\/\/(127\.0\.0\.1|localhost)[:/])/.test(String(c.uri ?? ''))) throw new Error(`Instagram didn’t give an address to upload the Reel to.${hint}`);
    await save({ container: c.id, uploaded: false });
    // 2. The video itself, in one go (Reels are a few MB).
    const res = await fetch(String(c.uri), { method: 'POST', body: bytes,
      headers: { Authorization: `OAuth ${token.key}`, offset: '0', file_size: String(bytes.length), 'Content-Type': 'application/octet-stream' },
      signal: AbortSignal.any([signal, AbortSignal.timeout(5 * 60_000)]) });
    const j: any = await res.json().catch(() => ({}));
    if (!res.ok || j.success === false || j.debug_info) throw new Error(`Instagram didn’t take the video: ${j?.debug_info?.message || j?.error?.message || res.status}${hint}`);
    await save({ uploaded: true });
    row.status = 'ok';
  }

  // 3. Instagram processes the video: usually under a minute, sometimes several.
  row = step('Waiting for Instagram to process the Reel');
  for (let i = 0; ; i++) {
    const st = await ig('GET', saved.container, token, { fields: 'status_code,status' }, signal);
    if (st.status_code === 'FINISHED' || st.status_code === 'PUBLISHED') break;
    if (st.status_code === 'ERROR' || st.status_code === 'EXPIRED') { await save({ container: null, uploaded: false }); throw new Error(`Instagram couldn’t use the video (${st.status || st.status_code}).`); }
    if (i >= 54) throw new Error('Instagram took more than 9 minutes to process the Reel. It tries again.');
    await wait(10_000, signal);
  }
  row.status = 'ok';
  // 4. Publish, and keep the id at once.
  row = step('Publishing');
  const pub = await ig('POST', `${user}/media_publish`, token, { creation_id: saved.container }, signal);
  await save({ media: pub.id });
  void recordUse({ service: 'instagram', units: 1, costKind: 'free', label: { business: bid } });
  const m = await ig('GET', pub.id, token, { fields: 'permalink' }, signal).catch(() => ({ permalink: '' }));
  row.status = 'ok';
  return { media: pub.id as string, permalink: String(m.permalink ?? '') };
}

/** How late a missed post still goes up on its own when FlashForward wakes up (outside quiet hours). */
export const MISS_AFTER_MS = 2 * 3600_000;
/** Past this lateness, waking up inside quiet hours holds the post instead of publishing during quiet hours. */
export const LATE_QUIET_MS = 5 * 60_000;

/** One publish run per scheduling (re-approving or rescheduling gets a fresh id so a stopped run never blocks it). */
export const publishKey = (it: store.Item) =>
  `social.publish:${it.id}:${it.publishId ? String(it.publishId) : (it.run_at ? new Date(it.run_at as any).getTime() : 0)}`;
/** When a post goes up: its calendar day and time when that's still ahead, else now. */
export async function postTime(bid: number, item: store.Item) {
  const slot = item.slot ? await data.getSlot(bid, Number(item.slot)) : null;
  const at = slot ? dateOf(slot.day, slot.at) : null;
  return at && at.getTime() > Date.now() + 60_000 ? at : undefined;
}
/** Why a scheduled post should wait for you instead of firing late, or null when it should publish now. */
export function missedReason(item: store.Item, settings: Record<string, any> = {}, now = new Date()): string | null {
  if (!item.run_at || (item.ig as any)?.container || (item.ig as any)?.media || Object.keys((item as any).postedTargets ?? {}).length > 0) return null;
  const scheduledAt = new Date(item.run_at as any).getTime();
  if (!Number.isFinite(scheduledAt)) return null;
  const lateMs = now.getTime() - scheduledAt;
  if (lateMs > MISS_AFTER_MS) return 'FlashForward wasn’t active within 2 hours of its scheduled time.';
  if (lateMs > LATE_QUIET_MS && inQuiet(businessLoop(settings), now)) return 'Quiet hours started before FlashForward could post it.';
  return null;
}
/** Hold a missed (or stopped) scheduled post in `approved` so the owner can post now, reschedule, or take back. */
export async function missPost(bid: number, item: store.Item, reason: string) {
  const scheduledAt = item.run_at ? new Date(item.run_at as any).getTime() : 0;
  const isFuture = Number.isFinite(scheduledAt) && scheduledAt > Date.now() + 60_000;
  if (!(await store.deliver(bid, item.id, 'approved'))) return false;
  await store.patchItem(bid, item.id, { missed: isFuture ? null : { at: item.run_at ? new Date(item.run_at as any).toISOString() : new Date().toISOString(), reason } });
  return true;
}
/** You approved a post: if browser targets or API posting are set, it's scheduled for its day and time (or now) and the loop posts it. */
export async function afterApprove(bid: number, item: store.Item, { now = false } = {}) {
  if (item.tool !== 'social' || item.kind !== 'post' || !(await hasPostDestination(bid, item))) return false;
  const at = now ? undefined : await postTime(bid, item);
  if (!(await store.deliver(bid, item.id, 'scheduled', { at }))) return false;
  await q(`UPDATE runs SET status = 'skipped', summary = 'Replaced by a newer schedule', ended_at = now()
           WHERE business_id = $1 AND tool = 'social' AND step = 'publish' AND status = 'queued' AND (input->>'item') = $2`, [bid, item.id]);
  const publishId = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  await store.patchItem(bid, item.id, { publishId, missed: null });
  const it = (await store.getItem(bid, item.id))!;
  await enqueue('social', {
    step: 'publish',
    why: `You approved “${item.title}”`,
    key: publishKey(it),
    business: bid,
    input: { item: item.id, ...(now ? { now: true } : {}) },
    runAt: at,
    maxAttempts: 2,
  });
  if (!at) nudge();
  return true;
}
/** Posting failed and you tapped Try again. */
export async function retryPost(bid: number, id: string) {
  if (!(await store.deliver(bid, id, 'scheduled'))) throw new Error('Only a post that failed can be tried again.');
  await store.patchItem(bid, id, { missed: null });
  return startNow(bid, 'social', 'publish', { item: id }, 'You tried again');
}
/** Move an approved/missed (or failed) post to the next open slot on the calendar and schedule it. */
export async function reschedulePost(bid: number, id: string) {
  const item = await store.getItem(bid, id);
  if (!item || item.tool !== 'social' || item.kind !== 'post') throw new Error('No such post.');
  if (!['approved', 'failed'].includes(item.status)) throw new Error('Take the post back or wait for it to finish before moving it.');
  const b = (await store.getBusinessRow(bid))!;
  const p = planOf(b.settings);
  const ideaId = item.idea ? Number(item.idea) : null;
  let pl = await findPlace(bid, String(item.purpose ?? ''), ideaId);
  let slot: data.Slot;
  if (pl) {
    if (pl.displace) await moveIdea(bid, pl.displace, pl.slot);
    slot = pl.slot;
  } else {
    const tomorrow = ymd(addDays(new Date(), 1));
    const purpose = (item.purpose as Purpose) || 'show';
    const ending = item.ending === 'sell' || item.ending === 'connect' || item.ending === 'show' ? item.ending : '';
    const sid = await data.addSlot(bid, { day: tomorrow, at: p.times[0], purpose, ending: ending === purpose ? '' : ending, source: 'you' });
    slot = (await data.getSlot(bid, sid))!;
  }
  const oldSlotId = item.slot ? Number(item.slot) : null;
  if (oldSlotId && oldSlotId !== slot.id) {
    const old = await data.getSlot(bid, oldSlotId);
    if (old && old.item_id === item.id) {
      await data.setSlot(bid, old.id, { item_id: null, state: old.day < today() ? 'skipped' : old.idea_id ? 'idea' : 'open' });
    }
  }
  await data.setSlot(bid, slot.id, { state: 'made', item_id: item.id, ...(ideaId ? { idea_id: ideaId } : {}) });
  await store.patchItem(bid, item.id, { slot: slot.id, when: `Goes up ${DAY(slot.day)}, ${slot.at}`, missed: null });
  const fresh = (await store.getItem(bid, item.id))!;
  if (await hasPostDestination(bid, fresh)) await afterApprove(bid, fresh);
  else if (fresh.status === 'failed') await store.deliver(bid, fresh.id, 'approved');
  return { item: (await store.getItem(bid, item.id))!, slot };
}

// ---------------------------------------------------------------- how a post did (Instagram insights)
export const num = (x: unknown) => (Number.isFinite(Number(x)) ? Number(x) : null);
export async function readInsights(bid: number, media: string, signal: AbortSignal) {
  const t = await igToken(bid);
  if (!t) throw new Error('Instagram posting isn’t connected.');
  const out: Partial<data.Metric> = {};
  // Likes and comments come with the post itself; the rest needs the insights permission.
  const f = await ig('GET', media, t.token, { fields: 'like_count,comments_count' }, signal).catch(() => null);
  if (f) { out.likes = num(f.like_count); out.comments = num(f.comments_count); }
  const tryMetrics = async (metrics: string) => {
    const r = await ig('GET', `${media}/insights`, t.token, { metric: metrics }, signal);
    for (const d of r.data ?? []) {
      const v = num(d.total_value?.value ?? d.values?.[0]?.value);
      if (d.name === 'reach') out.reach = v;
      if (d.name === 'views') out.views = v;
      if (d.name === 'saved') out.saves = v;
      if (d.name === 'shares') out.shares = v;
      if (d.name === 'likes' && v != null) out.likes = v;
      if (d.name === 'comments' && v != null) out.comments = v;
    }
  };
  try { await tryMetrics('reach,views,saved,shares,likes,comments'); } catch (e: any) {
    try { await tryMetrics('reach,saved,shares'); } catch { out.error = String(e.message).slice(0, 300); }
  }
  if (!f && out.error) throw new Error(out.error);
  return out;
}

/** Publish all selected destinations for an item: browser targets when selected (Instagram via browser if selected,
 *  else Instagram API automatically when connected) plus any other browser targets like X. */
export async function publishDestinations(
  ctx: Parameters<typeof publishBrowserTargets>[0],
  bid: number,
  item: store.Item,
  step: (label: string) => any,
) {
  const apiReady = await canPost(bid, item);
  const plan = resolvePublishPlan(item as any, apiReady);
  if (!plan.apiNeeded && !plan.browserTargets.length) {
    const hasDone = !!(item.ig as any)?.media || Object.keys((item as any).postedTargets ?? {}).length > 0;
    if (!hasDone) throw new Error('No posting destination is configured. Select Instagram or X, or connect Instagram posting.');
  }

  let igMedia = String((item.ig as any)?.media ?? '');
  let permalink = String((item as any).permalink ?? '');
  const postedTargets: Record<string, any> = { ...((item as any).postedTargets ?? {}) };

  if (plan.apiNeeded) {
    const r = await publishPost(bid, item, ctx.signal, step);
    igMedia = r.media;
    if (r.permalink) permalink = r.permalink;
    postedTargets.instagram = { ok: true, method: 'api', ...(r.permalink ? { url: r.permalink } : {}), at: new Date().toISOString() };
    await store.patchItem(bid, item.id, {
      ...(permalink ? { permalink } : {}),
      ig: { ...((await store.getItem(bid, item.id))?.ig ?? {}), media: igMedia },
      postedTargets,
    });
  }

  if (plan.browserTargets.length) {
    const fresh = (await store.getItem(bid, item.id)) ?? item;
    const { posted } = await publishBrowserTargets(ctx, bid, fresh, plan.browserTargets, step);
    Object.assign(postedTargets, posted);
    if (!permalink) {
      permalink = postedTargets.instagram?.url || postedTargets.x?.url || '';
    }
    if (permalink) await store.patchItem(bid, item.id, { permalink });
  }

  const names = [
    ...(postedTargets.instagram?.ok ? [TARGET_META.instagram.name] : []),
    ...(postedTargets.x?.ok ? [TARGET_META.x.name] : []),
  ];
  return { media: igMedia, permalink, postedTargets, names };
}
