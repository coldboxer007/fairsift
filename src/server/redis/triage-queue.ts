import { redis } from '@devvit/web/server';
import type { TriageItem, TriageStatus } from '../../shared/types';

const QUEUE_KEY_PREFIX = 'triage:queue';
const DETAIL_KEY_PREFIX = 'triage:item';
const STATUS_KEY_PREFIX = 'triage:status';
const QUEUE_TTL_SECONDS = 60 * 60 * 24 * 30; // 30-day backstop for Devvit Rules compliance

const MAX_QUEUE_SIZE = 200;

function queueKey(subredditId: string): string {
  return `${QUEUE_KEY_PREFIX}:${subredditId}`;
}
function detailKey(subredditId: string, commentId: string): string {
  return `${DETAIL_KEY_PREFIX}:${subredditId}:${commentId}`;
}
function statusKey(subredditId: string, commentId: string): string {
  return `${STATUS_KEY_PREFIX}:${subredditId}:${commentId}`;
}

/**
 * Push an item to the triage queue.
 *
 * Storage layout:
 *  - Sorted set `triage:queue:{sub}` — score = risk total (0-100), member = commentId
 *  - String `triage:item:{sub}:{commentId}` — full TriageItem JSON
 *  - String `triage:status:{sub}:{commentId}` — current TriageStatus
 *
 * Keeping the heavy JSON outside the sorted set makes top-N reads cheap.
 */
export async function pushToTriageQueue(subredditId: string, item: TriageItem): Promise<void> {
  await Promise.all([
    redis.zAdd(queueKey(subredditId), { score: item.score.total, member: item.commentId }),
    redis.set(detailKey(subredditId, item.commentId), JSON.stringify(item)),
    redis.set(statusKey(subredditId, item.commentId), item.status),
  ]);

  await Promise.all([
    redis.expire(queueKey(subredditId), QUEUE_TTL_SECONDS),
    redis.expire(detailKey(subredditId, item.commentId), QUEUE_TTL_SECONDS),
    redis.expire(statusKey(subredditId, item.commentId), QUEUE_TTL_SECONDS),
  ]);

  // Cap queue at MAX_QUEUE_SIZE by removing the LOWEST-score (rank 0) entries first
  // when we exceed the cap. Mods care about top items, not historical low-risk noise.
  try {
    const card = await redis.zCard(queueKey(subredditId));
    if (card > MAX_QUEUE_SIZE) {
      await redis.zRemRangeByRank(queueKey(subredditId), 0, card - MAX_QUEUE_SIZE - 1);
    }
  } catch (err) {
    console.warn('[triage-queue] zCard cap failed:', err);
  }
}

/**
 * Fetch top-N pending items ordered by score descending.
 */
export async function getTriageQueue(
  subredditId: string,
  limit: number = 50
): Promise<TriageItem[]> {
  // zRange with by:'rank' returns lowest-rank first; we want highest-score first.
  // Strategy: fetch all entries up to limit using zRange with negative-rank semantics.
  // Devvit Redis supports `by: 'score'` with LIMIT; query high→low by reversing.
  let entries: { score: number; member: string }[] = [];
  try {
    // Pull the entire set up to the cap; queue is bounded to MAX_QUEUE_SIZE so this is safe.
    const all = await redis.zRange(queueKey(subredditId), 0, -1, { by: 'rank' });
    entries = (all ?? []).slice(-limit).reverse(); // top scores last → reverse to put them first
  } catch (err) {
    console.warn('[triage-queue] zRange failed:', err);
    return [];
  }

  const items: TriageItem[] = [];
  for (const entry of entries) {
    try {
      const raw = await redis.get(detailKey(subredditId, entry.member));
      if (!raw) continue;
      const parsed = JSON.parse(raw) as TriageItem;
      const status = (await redis.get(statusKey(subredditId, entry.member))) as TriageStatus | null;
      items.push({ ...parsed, status: status ?? parsed.status });
    } catch (err) {
      console.warn(`[triage-queue] detail fetch failed for ${entry.member}:`, err);
    }
  }

  return items;
}

export async function getTriageItem(
  subredditId: string,
  commentId: string
): Promise<TriageItem | null> {
  try {
    const raw = await redis.get(detailKey(subredditId, commentId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as TriageItem;
    const status = (await redis.get(statusKey(subredditId, commentId))) as TriageStatus | null;
    return { ...parsed, status: status ?? parsed.status };
  } catch (err) {
    console.warn(`[triage-queue] getTriageItem failed for ${commentId}:`, err);
    return null;
  }
}

export async function updateTriageItemStatus(
  subredditId: string,
  commentId: string,
  status: TriageStatus
): Promise<void> {
  await redis.set(statusKey(subredditId, commentId), status);
  // Once actioned, remove from the visible queue but keep detail+status for audit.
  if (status !== 'pending') {
    try {
      await redis.zRem(queueKey(subredditId), [commentId]);
    } catch (err) {
      console.warn(`[triage-queue] zRem failed for ${commentId}:`, err);
    }
  }
}

export async function removeTriageItem(subredditId: string, commentId: string): Promise<void> {
  try {
    await Promise.all([
      redis.zRem(queueKey(subredditId), [commentId]),
      redis.del(detailKey(subredditId, commentId)),
      redis.del(statusKey(subredditId, commentId)),
    ]);
  } catch (err) {
    console.warn(`[triage-queue] removeTriageItem failed for ${commentId}:`, err);
  }
}

/**
 * Idempotency: returns true if we've processed this commentId in the last `ttlSeconds`.
 * Sets the seen marker as a side effect when missing.
 */
export async function checkAndMarkSeen(
  subredditId: string,
  commentId: string,
  ttlSeconds: number = 600
): Promise<boolean> {
  const key = `seen:${subredditId}:${commentId}`;
  try {
    const exists = await redis.exists(key);
    if (exists > 0) return true;
    await redis.set(key, '1');
    await redis.expire(key, ttlSeconds);
    return false;
  } catch (err) {
    console.warn('[triage-queue] checkAndMarkSeen failed (treating as unseen):', err);
    return false;
  }
}
