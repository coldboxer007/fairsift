import type { AnalyticsSnapshot } from '../../shared/types';

type Props = { stats: AnalyticsSnapshot; subreddit: string | null };

function fmtPct(n: number): string {
  return `${Math.round(n * 100)}%`;
}

function fmtMinutes(n: number): string {
  if (n < 60) return `${n} min`;
  const hrs = Math.floor(n / 60);
  const rem = n % 60;
  return rem === 0 ? `${hrs}h` : `${hrs}h ${rem}m`;
}

export function AnalyticsHeader({ stats, subreddit }: Props) {
  return (
    <div className="border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-4 py-3">
      <div className="flex items-baseline justify-between gap-2 mb-2">
        <h1 className="text-lg font-semibold tracking-tight">
          <span aria-hidden="true">🛡️</span> FairSift
        </h1>
        {subreddit && (
          <span className="text-xs text-zinc-500 dark:text-zinc-400">
            r/{subreddit} · last {stats.windowDays} days
          </span>
        )}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
        <Metric label="Pending" value={stats.pending} accent="amber" />
        <Metric label="Removed" value={stats.filtered} accent="rose" />
        <Metric label="Flagged" value={stats.flagged} accent="rose" />
        <Metric label="Kept" value={stats.kept} accent="emerald" />
      </div>
      <div className="mt-2 grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
        <Metric label="Auto-filtered" value={stats.autoFiltered} accent="indigo" />
        <Metric label="Coordinated clusters" value={stats.coordinatedClusters} accent="indigo" />
        <Metric label="Est. time saved" value={fmtMinutes(stats.estTimeSavedMinutes)} accent="emerald" />
      </div>
      {stats.kept + stats.filtered + stats.flagged > 0 && (
        <p className="mt-2 text-[11px] text-zinc-500 dark:text-zinc-400">
          False-positive rate (kept ÷ actioned): {fmtPct(stats.estimatedFalsePositiveRate)}
        </p>
      )}
    </div>
  );
}

function Metric({
  label,
  value,
  accent,
}: {
  label: string;
  value: number | string;
  accent: 'amber' | 'rose' | 'emerald' | 'indigo';
}) {
  const accentClass = {
    amber: 'text-amber-700 dark:text-amber-300',
    rose: 'text-rose-700 dark:text-rose-300',
    emerald: 'text-emerald-700 dark:text-emerald-300',
    indigo: 'text-indigo-700 dark:text-indigo-300',
  }[accent];
  return (
    <div className="rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-2 py-1.5">
      <div className="text-[10px] uppercase tracking-wide text-zinc-500 dark:text-zinc-400">{label}</div>
      <div className={`text-base font-semibold tabular-nums ${accentClass}`}>{value}</div>
    </div>
  );
}
