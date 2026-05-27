import { useState } from 'react';
import { navigateTo } from '@devvit/web/client';
import type { TriageItem } from '../../shared/types';
import { RiskBreakdown } from './RiskBreakdown';
import { ContextSnapshot } from './ContextSnapshot';
import { ActionMatrix } from './ActionMatrix';
import { apiClient } from '../api';

type Props = {
  item: TriageItem;
  onActioned: (commentId: string) => void;
};

function riskLevel(total: number): 'low' | 'medium' | 'high' {
  if (total < 40) return 'low';
  if (total < 70) return 'medium';
  return 'high';
}

function fmtRelative(ts: number): string {
  const sec = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (sec < 60) return `${sec}s ago`;
  const min = Math.round(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr}h ago`;
  return `${Math.round(hr / 24)}d ago`;
}

export function TriageCard({ item, onActioned }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAction = async (action: 'keep' | 'filter' | 'flag') => {
    setBusy(true);
    setError(null);
    try {
      await apiClient.action({ commentId: item.commentId, action });
      onActioned(item.commentId);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  const handleOpen = () => {
    if (item.permalink) {
      navigateTo(`https://reddit.com${item.permalink}`);
    }
  };

  const level = riskLevel(item.score.total);

  return (
    <article className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 sm:p-4 shadow-sm">
      <header className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2">
          <span
            className={
              level === 'high'
                ? 'risk-pill risk-pill-high'
                : level === 'medium'
                  ? 'risk-pill risk-pill-medium'
                  : 'risk-pill risk-pill-low'
            }
            title="Composite risk score (0–100)"
          >
            {item.score.total}/100
          </span>
          <span className="text-xs text-zinc-500 dark:text-zinc-400">
            {item.score.primaryReason.replace(/_/g, ' ').replace(/:/g, ' · ')}
          </span>
        </div>
        <span className="text-[11px] text-zinc-500 dark:text-zinc-400">{fmtRelative(item.timestamp)}</span>
      </header>

      <blockquote className="text-sm leading-snug text-zinc-800 dark:text-zinc-200 border-l-2 border-zinc-300 dark:border-zinc-700 pl-3 mb-2 whitespace-pre-wrap break-words">
        {item.commentBody.length > 320 ? `${item.commentBody.slice(0, 320)}…` : item.commentBody}
      </blockquote>

      {item.postTitle && (
        <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mb-2 truncate">
          on: <span className="italic">{item.postTitle}</span>
        </p>
      )}

      <div className="mb-2">
        <ContextSnapshot item={item} />
      </div>

      {item.score.allFlags.length > 0 && (
        <div className="mb-3">
          {item.score.allFlags.slice(0, 8).map((flag) => (
            <span key={flag} className="flag-chip">
              {flag.replace(/_/g, ' ').replace(/:/g, ' · ')}
            </span>
          ))}
        </div>
      )}

      <div className="mb-3">
        <RiskBreakdown score={item.score} />
      </div>

      {item.tier3 && (
        <p className="mb-3 text-[11px] italic text-zinc-600 dark:text-zinc-400">
          Gemini: {item.tier3.reasoning}
        </p>
      )}

      <ActionMatrix onAction={handleAction} onOpen={handleOpen} disabled={busy} />

      {error && (
        <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">Action failed: {error}</p>
      )}
    </article>
  );
}
