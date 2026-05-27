import { Hono } from 'hono';
import type { MenuItemRequest, UiResponse } from '@devvit/web/shared';
import { context } from '@devvit/web/server';
import { reviewByCommentId } from '../pipeline/runner';

export const menu = new Hono();

/**
 * Mod menu action on a comment: "Review Authenticity Score".
 * Re-runs the full pipeline (bypasses dedupe by going through reviewByCommentId)
 * and returns a toast with the result. If escalated, the item also enters the
 * triage queue.
 */
menu.post('/review-comment', async (c) => {
  try {
    await c.req.json<MenuItemRequest>().catch(() => ({}));
    const { commentId } = context;
    if (!commentId) {
      return c.json<UiResponse>({ showToast: 'Run this action on a comment.' });
    }

    const outcome = await reviewByCommentId(commentId);
    if (!outcome) {
      return c.json<UiResponse>({ showToast: 'Pipeline failed. Check logs.' });
    }

    const risk = outcome.result.score.total;
    const reason = outcome.result.score.primaryReason.replace(/_/g, ' ');

    if (outcome.queued) {
      return c.json<UiResponse>({
        showToast: {
          text: `Flagged (risk ${risk}/100, signal: ${reason}). Added to triage queue.`,
          appearance: 'success',
        },
      });
    }
    return c.json<UiResponse>({
      showToast: {
        text: `Evaluated (risk ${risk}/100). Below escalation threshold — no action.`,
        appearance: 'neutral',
      },
    });
  } catch (err) {
    console.error('[menu/review-comment] error:', err);
    return c.json<UiResponse>({ showToast: 'Unexpected error during review.' });
  }
});

/**
 * Mod menu action on the subreddit: "Open Triage Queue".
 * Navigates the mod to the dashboard webview by creating (or reusing) a sticky
 * FairSift post.
 *
 * Implementation choice: rather than maintaining a separate dashboard route,
 * we navigate to a custom post that hosts the React triage UI. The post is
 * created lazily on first open and pinned by the app account.
 */
menu.post('/open-triage', async (c) => {
  try {
    await c.req.json<MenuItemRequest>().catch(() => ({}));
    const { subredditName } = context;

    if (!subredditName) {
      return c.json<UiResponse>({ showToast: 'Subreddit context missing.' });
    }

    // Lazy import to keep the menu route lean.
    const { ensureTriageHubPost } = await import('../core/triage-hub');
    const url = await ensureTriageHubPost(subredditName);

    return c.json<UiResponse>({
      navigateTo: url,
    });
  } catch (err) {
    console.error('[menu/open-triage] error:', err);
    return c.json<UiResponse>({ showToast: 'Could not open triage dashboard.' });
  }
});
