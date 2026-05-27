import type { TriageItem } from '../../shared/types';

type Props = { item: TriageItem };

function fmtAge(days: number): string {
  if (days < 1) return `${Math.round(days * 24)}h old`;
  if (days < 30) return `${Math.round(days)}d old`;
  if (days < 365) return `${Math.round(days / 30)}mo old`;
  return `${Math.round(days / 365)}y old`;
}

export function ContextSnapshot({ item }: Props) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zinc-600 dark:text-zinc-400">
      <span>
        <span className="font-medium text-zinc-800 dark:text-zinc-200">u/{item.authorName}</span>
      </span>
      <span>· {fmtAge(item.accountAgeDays)}</span>
      <span>· {item.subKarma} sub karma</span>
      {item.coordinatedSiblings && item.coordinatedSiblings.length > 0 && (
        <span className="rounded bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 px-1.5 py-0.5">
          coordinated · {item.coordinatedSiblings.length + 1} accounts
        </span>
      )}
    </div>
  );
}
