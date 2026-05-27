import type { RiskScore, TriageItem } from '../../shared/types';

const APP_NAME = 'FairSift';

/**
 * Compact, mod-readable note that fits Reddit's mod-note UI.
 * Used both in addModNote (user-scoped) and addRemovalNote (content-scoped).
 */
export function formatAuditNote(
  action: string,
  commentId: string,
  score: RiskScore
): string {
  const topFlags = score.allFlags.slice(0, 3).map((f) => f.replace(/_/g, ' ')).join(', ');
  return [
    `[${APP_NAME}] ${action.toUpperCase()}`,
    `risk=${score.total}/100`,
    `signal=${score.primaryReason.replace(/_/g, ' ')}`,
    topFlags ? `flags=${topFlags}` : '',
    `ts=${new Date().toISOString()}`,
    `cid=${commentId}`,
  ]
    .filter(Boolean)
    .join(' | ');
}

/**
 * Short summary suitable for the comment removal banner shown to the user.
 * Intentionally non-accusatory — we are scoring authenticity, not declaring guilt.
 */
export function formatRemovalBanner(item: TriageItem): string {
  return [
    `Removed by ${APP_NAME} (mod-approved).`,
    `Signals: ${item.score.allFlags.slice(0, 4).map((f) => f.replace(/_/g, ' ')).join('; ')}.`,
    `If you believe this was a mistake, contact the moderators via modmail.`,
  ].join(' ');
}
