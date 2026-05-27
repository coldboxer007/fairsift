import type { RiskScore } from '../../shared/types';

type Props = { score: RiskScore };

function tierBarColor(value: number): string {
  if (value < 40) return 'bg-emerald-500';
  if (value < 70) return 'bg-amber-500';
  return 'bg-rose-500';
}

function TierBar({ label, value }: { label: string; value: number }) {
  return (
    <div className="grid grid-cols-[80px_1fr_36px] items-center gap-2 text-xs">
      <span className="text-zinc-600 dark:text-zinc-400">{label}</span>
      <div className="tier-bar-track" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
        <div
          className={`h-full rounded-full transition-[width] ${tierBarColor(value)}`}
          style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
        />
      </div>
      <span className="text-right tabular-nums text-zinc-700 dark:text-zinc-300">{value}</span>
    </div>
  );
}

export function RiskBreakdown({ score }: Props) {
  return (
    <div className="space-y-1.5">
      <TierBar label="Structure" value={score.tier1Score} />
      <TierBar label="Context" value={score.tier2Score} />
      <TierBar label="Semantic" value={score.tier3Score} />
    </div>
  );
}
