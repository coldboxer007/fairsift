import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { GetTriageResponse, TriageItem } from '../../shared/types';
import { apiClient } from '../api';
import { AnalyticsHeader } from './AnalyticsHeader';
import { TriageCard } from './TriageCard';

type Filter = 'all' | 'high' | 'coordinated';

type Props = { subreddit: string | null };

const POLL_INTERVAL_MS = 30_000;

export function TriageDashboard({ subreddit }: Props) {
  const [data, setData] = useState<GetTriageResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const lastFetchedAt = useRef<number>(0);

  const load = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    try {
      const fresh = await apiClient.triage();
      setData(fresh);
      setError(null);
      lastFetchedAt.current = Date.now();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(true);
    const id = window.setInterval(() => void load(false), POLL_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [load]);

  const onActioned = useCallback((commentId: string) => {
    setData((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        items: prev.items.filter((it) => it.commentId !== commentId),
        stats: { ...prev.stats, pending: Math.max(0, prev.stats.pending - 1) },
      };
    });
  }, []);

  const visibleItems = useMemo<TriageItem[]>(() => {
    if (!data) return [];
    const pending = data.items.filter((it) => it.status === 'pending');
    if (filter === 'high') return pending.filter((it) => it.score.total >= 70);
    if (filter === 'coordinated')
      return pending.filter((it) => it.coordinatedSiblings && it.coordinatedSiblings.length > 0);
    return pending;
  }, [data, filter]);

  return (
    <div className="min-h-full flex flex-col">
      {data && <AnalyticsHeader stats={data.stats} subreddit={subreddit} />}

      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/95 dark:bg-zinc-950/95 backdrop-blur px-4 py-2 text-xs">
        <span className="text-zinc-500 dark:text-zinc-400">Filter:</span>
        {(
          [
            ['all', 'All pending'],
            ['high', 'High risk (≥70)'],
            ['coordinated', 'Coordinated'],
          ] as [Filter, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={
              filter === key
                ? 'rounded-full bg-zinc-900 dark:bg-zinc-100 text-zinc-100 dark:text-zinc-900 px-2.5 py-0.5'
                : 'rounded-full bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 px-2.5 py-0.5 hover:bg-zinc-300 dark:hover:bg-zinc-700'
            }
          >
            {label}
          </button>
        ))}
        <span className="ml-auto text-zinc-500 dark:text-zinc-400 tabular-nums">
          {visibleItems.length} shown
        </span>
        <button
          type="button"
          onClick={() => void load(true)}
          className="rounded-md bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 px-2 py-0.5"
          title="Refresh now"
        >
          ↻
        </button>
      </div>

      <main className="flex-1 px-3 sm:px-4 py-3 space-y-3">
        {loading && !data && <SkeletonList />}
        {error && (
          <div className="rounded-md border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-sm text-rose-800 dark:text-rose-300">
            Couldn't load triage queue: {error}
          </div>
        )}
        {!loading && !error && visibleItems.length === 0 && <EmptyState filter={filter} />}
        {visibleItems.map((item) => (
          <TriageCard key={item.commentId} item={item} onActioned={onActioned} />
        ))}
      </main>

      <footer className="border-t border-zinc-200 dark:border-zinc-800 px-4 py-2 text-[11px] text-zinc-500 dark:text-zinc-400 flex flex-wrap justify-between gap-2">
        <span>Auto-refreshes every 30s · {data ? `last update ${new Date(lastFetchedAt.current || Date.now()).toLocaleTimeString()}` : '—'}</span>
        <span>Augment, never replace. Mods make every call.</span>
      </footer>
    </div>
  );
}

function SkeletonList() {
  return (
    <div className="space-y-3" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <div
          key={i}
          className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 animate-pulse"
        >
          <div className="h-3 w-16 bg-zinc-200 dark:bg-zinc-800 rounded mb-3" />
          <div className="h-3 w-full bg-zinc-200 dark:bg-zinc-800 rounded mb-2" />
          <div className="h-3 w-2/3 bg-zinc-200 dark:bg-zinc-800 rounded mb-4" />
          <div className="h-8 w-full bg-zinc-200 dark:bg-zinc-800 rounded" />
        </div>
      ))}
    </div>
  );
}

function EmptyState({ filter }: { filter: Filter }) {
  return (
    <div className="rounded-lg border border-dashed border-zinc-300 dark:border-zinc-700 px-6 py-12 text-center">
      <div className="text-3xl mb-2" aria-hidden="true">
        ✓
      </div>
      <h2 className="text-base font-semibold mb-1">Queue is clear</h2>
      <p className="text-sm text-zinc-500 dark:text-zinc-400 max-w-md mx-auto">
        {filter === 'all'
          ? 'No comments currently meet the escalation threshold. The Firewall is running silently and will surface anything suspect here.'
          : filter === 'high'
            ? 'Nothing scoring 70+. Try the "All pending" filter.'
            : 'No coordinated-attack clusters detected in the last hour.'}
      </p>
    </div>
  );
}
