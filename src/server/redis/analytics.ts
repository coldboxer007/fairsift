import { redis } from '@devvit/web/server';
import type { AnalyticsSnapshot } from '../../shared/types';

const ANALYTICS_KEY_PREFIX = 'analytics:daily';
const ANALYTICS_TTL_SECONDS = 60 * 60 * 24 * 14; // 14-day retention
const WINDOW_DAYS = 7;
// Conservative estimate: each correctly flagged item saved ~90s of mod scrolling+context-building.
const SECONDS_SAVED_PER_FILTER = 90;
const SECONDS_SAVED_PER_FLAG = 120;
const SECONDS_SAVED_PER_AUTOFILTER = 90;

type Counter =
  | 'queued'
  | 'kept'
  | 'filtered'
  | 'flagged'
  | 'autoFiltered'
  | 'coordinatedClusters';

function dayBucket(now: number = Date.now()): string {
  const d = new Date(now);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

function key(subredditId: string, day: string): string {
  return `${ANALYTICS_KEY_PREFIX}:${subredditId}:${day}`;
}

export async function bump(
  subredditId: string,
  counter: Counter,
  by: number = 1
): Promise<void> {
  try {
    const k = key(subredditId, dayBucket());
    await redis.hIncrBy(k, counter, by);
    await redis.expire(k, ANALYTICS_TTL_SECONDS);
  } catch (err) {
    // Analytics failures must never break the pipeline.
    console.warn('[analytics] bump failed:', err);
  }
}

async function loadDay(subredditId: string, day: string): Promise<Record<string, number>> {
  try {
    const data = await redis.hGetAll(key(subredditId, day));
    if (!data) return {};
    const result: Record<string, number> = {};
    for (const [k, v] of Object.entries(data)) {
      const n = Number(v);
      result[k] = Number.isFinite(n) ? n : 0;
    }
    return result;
  } catch {
    return {};
  }
}

export async function getSnapshot(subredditId: string, pendingCount: number): Promise<AnalyticsSnapshot> {
  const now = Date.now();
  const days: string[] = [];
  for (let i = 0; i < WINDOW_DAYS; i++) {
    days.push(dayBucket(now - i * 24 * 60 * 60 * 1000));
  }

  const dayData = await Promise.all(days.map((d) => loadDay(subredditId, d)));

  type Totals = {
    queued: number;
    kept: number;
    filtered: number;
    flagged: number;
    autoFiltered: number;
    coordinatedClusters: number;
  };
  const initial: Totals = {
    queued: 0,
    kept: 0,
    filtered: 0,
    flagged: 0,
    autoFiltered: 0,
    coordinatedClusters: 0,
  };
  const totals: Totals = dayData.reduce<Totals>(
    (acc, day) => ({
      queued: acc.queued + (day['queued'] ?? 0),
      kept: acc.kept + (day['kept'] ?? 0),
      filtered: acc.filtered + (day['filtered'] ?? 0),
      flagged: acc.flagged + (day['flagged'] ?? 0),
      autoFiltered: acc.autoFiltered + (day['autoFiltered'] ?? 0),
      coordinatedClusters: acc.coordinatedClusters + (day['coordinatedClusters'] ?? 0),
    }),
    initial
  );

  const actioned = totals.kept + totals.filtered + totals.flagged;
  // Treat "kept" as a false positive against the flagging. If nothing actioned, leave at 0.
  const fpRate = actioned > 0 ? totals.kept / actioned : 0;

  const estTimeSavedSeconds =
    totals.filtered * SECONDS_SAVED_PER_FILTER +
    totals.flagged * SECONDS_SAVED_PER_FLAG +
    totals.autoFiltered * SECONDS_SAVED_PER_AUTOFILTER;

  return {
    windowDays: WINDOW_DAYS,
    totalQueued: totals.queued,
    kept: totals.kept,
    filtered: totals.filtered,
    flagged: totals.flagged,
    pending: pendingCount,
    autoFiltered: totals.autoFiltered,
    estimatedFalsePositiveRate: Number(fpRate.toFixed(3)),
    coordinatedClusters: totals.coordinatedClusters,
    estTimeSavedMinutes: Math.round(estTimeSavedSeconds / 60),
  };
}
