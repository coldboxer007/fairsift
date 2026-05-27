import { reddit, context } from '@devvit/web/server';
import type { T1 } from '@devvit/shared-types/tid.js';
import type { TriageItem } from '../../shared/types';
import { formatAuditNote, formatRemovalBanner } from './audit';
import { updateTriageItemStatus } from '../redis/triage-queue';
import { bump } from '../redis/analytics';

function asCommentId(id: string): T1 {
  return id.startsWith('t1_') ? (id as T1) : (`t1_${id}` as T1);
}

export type ModActionResult = {
  ok: boolean;
  message: string;
};

async function getSubredditName(): Promise<string | null> {
  if (context.subredditName) return context.subredditName;
  try {
    const sub = await reddit.getCurrentSubreddit();
    return sub.name;
  } catch (err) {
    console.error('[mod-actions] could not resolve subreddit name:', err);
    return null;
  }
}

async function safeAddModNote(args: {
  subreddit: string;
  user: string;
  note: string;
  label?: string;
}): Promise<void> {
  try {
    await reddit.addModNote(args as Parameters<typeof reddit.addModNote>[0]);
  } catch (err) {
    console.warn('[mod-actions] addModNote failed:', err);
  }
}

/**
 * KEEP — mark as not-a-problem, log a mod note for transparency, bump kept counter.
 * This is treated as a false positive in analytics (good — drives FPR metric).
 */
export async function keep(item: TriageItem): Promise<ModActionResult> {
  const subName = await getSubredditName();
  const subId = context.subredditId;

  if (subId) {
    await updateTriageItemStatus(subId, item.commentId, 'kept');
    await bump(subId, 'kept');
  }

  if (subName) {
    await safeAddModNote({
      subreddit: subName,
      user: item.authorName,
      note: formatAuditNote('kept', item.commentId, item.score),
    });
  }

  return { ok: true, message: `Kept (risk ${item.score.total}/100) — logged as false positive.` };
}

/**
 * FILTER — remove the comment, attach a structured removal note, bump filtered counter.
 */
export async function filter(item: TriageItem): Promise<ModActionResult> {
  const subName = await getSubredditName();
  const subId = context.subredditId;

  try {
    const comment = await reddit.getCommentById(asCommentId(item.commentId));
    if (!comment.removed) {
      await comment.remove();
    }
  } catch (err) {
    console.error('[mod-actions] remove failed:', err);
    return { ok: false, message: 'Failed to remove comment. It may have been deleted already.' };
  }

  if (subId) {
    await updateTriageItemStatus(subId, item.commentId, 'filtered');
    await bump(subId, 'filtered');
  }

  if (subName) {
    await safeAddModNote({
      subreddit: subName,
      user: item.authorName,
      note: formatAuditNote('filtered', item.commentId, item.score),
    });
  }

  return { ok: true, message: `Removed (risk ${item.score.total}/100). Audit note written.` };
}

/**
 * FLAG — keep the comment up, but write a SPAM_WARNING mod note on the user.
 * Used for "watch this account" decisions without immediate action.
 */
export async function flag(item: TriageItem): Promise<ModActionResult> {
  const subName = await getSubredditName();
  const subId = context.subredditId;

  if (subId) {
    await updateTriageItemStatus(subId, item.commentId, 'flagged');
    await bump(subId, 'flagged');
  }

  if (subName) {
    await safeAddModNote({
      subreddit: subName,
      user: item.authorName,
      note: formatAuditNote('flagged', item.commentId, item.score),
      label: 'SPAM_WARNING',
    });
  }

  return {
    ok: true,
    message: `Flagged u/${item.authorName} (risk ${item.score.total}/100). Mod note written.`,
  };
}

/**
 * AUTO-FILTER — invoked silently by the pipeline when autoFilterAboveScore is set
 * and the score meets the threshold. Removes the comment and emits a mod note.
 * The item still lands in the triage queue so mods can review and unfilter if needed.
 */
export async function autoFilter(item: TriageItem): Promise<void> {
  const subName = await getSubredditName();
  const subId = context.subredditId;

  try {
    const comment = await reddit.getCommentById(asCommentId(item.commentId));
    if (!comment.removed) {
      // Use remove (not ban). Auto-filter on score 80+ is a soft action; mods can approve later.
      await comment.remove();
    }
  } catch (err) {
    console.warn('[mod-actions] autoFilter remove failed (item may already be gone):', err);
    return;
  }

  if (subId) {
    await bump(subId, 'autoFiltered');
  }

  if (subName) {
    await safeAddModNote({
      subreddit: subName,
      user: item.authorName,
      note: formatAuditNote('auto-filtered', item.commentId, item.score),
    });
  }
}

/**
 * Render-friendly banner text for a removed item (used if you want to also
 * leave a public reply explaining the removal — currently unused, exposed for
 * future "transparency reply" feature).
 */
export function buildRemovalBanner(item: TriageItem): string {
  return formatRemovalBanner(item);
}
