import { Hono } from 'hono';
import type {
  OnAppInstallRequest,
  OnCommentSubmitRequest,
  OnCommentDeleteRequest,
  OnPostDeleteRequest,
  TriggerResponse,
} from '@devvit/web/shared';
import { context } from '@devvit/web/server';
import { runPipeline } from '../pipeline/runner';
import { checkAndMarkSeen, removeTriageItem } from '../redis/triage-queue';

export const triggers = new Hono();

triggers.post('/on-app-install', async (c) => {
  try {
    const input = await c.req.json<OnAppInstallRequest>();
    console.log(`[install] FairSift installed by ${input.installer?.name ?? 'unknown'} on ${context.subredditName ?? 'unknown'}`);
    return c.json<TriggerResponse>({}, 200);
  } catch (err) {
    console.error('[install] handler error:', err);
    return c.json<TriggerResponse>({}, 200);
  }
});

/**
 * onCommentSubmit — fires for every new comment in the subreddit.
 *
 * Behavior:
 *  - Idempotency-guarded (Devvit may deliver the same trigger more than once).
 *  - Runs the full pipeline silently. No toasts — those don't work in triggers.
 *  - Returns 200 quickly even on failure; we never want to retry-spam ourselves.
 */
triggers.post('/on-comment-submit', async (c) => {
  try {
    const input = await c.req.json<OnCommentSubmitRequest>();
    const comment = input.comment;
    const author = input.author;
    const post = input.post;
    const sub = input.subreddit;

    if (!comment?.id || !comment.body || !author?.id || !author.name || !sub?.id || !sub.name) {
      return c.json<TriggerResponse>({}, 200);
    }

    // Skip our own app account's comments (defensive — Devvit Rules forbid recursive triggers).
    if (author.name?.toLowerCase().endsWith('-bot') && author.name?.toLowerCase().includes('fairsift')) {
      return c.json<TriggerResponse>({}, 200);
    }

    // Idempotency: Devvit may redeliver — only process each commentId once per 10 min window.
    const alreadySeen = await checkAndMarkSeen(sub.id, comment.id);
    if (alreadySeen) {
      return c.json<TriggerResponse>({}, 200);
    }

    const outcome = await runPipeline({
      commentId: comment.id,
      body: comment.body,
      authorId: author.id,
      authorName: author.name,
      subredditId: sub.id,
      subredditName: sub.name,
      postId: comment.postId ?? post?.id ?? '',
      ...(post?.title ? { postTitle: post.title } : {}),
      ...(comment.permalink ? { permalink: comment.permalink } : {}),
    });

    console.log(
      `[trigger] ${comment.id} reason=${outcome.reason} risk=${outcome.result.score.total} queued=${outcome.queued} autoFiltered=${outcome.autoFiltered}`
    );

    return c.json<TriggerResponse>({}, 200);
  } catch (err) {
    console.error('[on-comment-submit] error:', err);
    return c.json<TriggerResponse>({}, 200);
  }
});

/**
 * onCommentDelete — Devvit Rules: scrub all stored data for deleted comments.
 */
triggers.post('/on-comment-delete', async (c) => {
  try {
    const input = await c.req.json<OnCommentDeleteRequest>();
    const subId = input.subreddit?.id ?? context.subredditId;
    const commentId = input.commentId;

    if (subId && commentId) {
      await removeTriageItem(subId, commentId);
      console.log(`[delete-compliance] scrubbed ${commentId}`);
    }
    return c.json<TriggerResponse>({}, 200);
  } catch (err) {
    console.error('[on-comment-delete] error:', err);
    return c.json<TriggerResponse>({}, 200);
  }
});

/**
 * onPostDelete — scrub any triage items linked to this post.
 *
 * Note: Devvit currently has no efficient "find by postId" index in our schema.
 * We scan the queue (bounded to 200 items) and remove any matching. Acceptable
 * cost given the cap.
 */
triggers.post('/on-post-delete', async (c) => {
  try {
    const input = await c.req.json<OnPostDeleteRequest>();
    const subId = input.subreddit?.id ?? context.subredditId;
    const postId = input.postId;

    if (!subId || !postId) {
      return c.json<TriggerResponse>({}, 200);
    }

    // Lazy import to avoid a circular dep with the queue module.
    const { getTriageQueue, removeTriageItem: drop } = await import('../redis/triage-queue');
    const items = await getTriageQueue(subId, 200);
    const matches = items.filter((it) => it.postId === postId);
    await Promise.all(matches.map((m) => drop(subId, m.commentId)));

    console.log(`[delete-compliance] post ${postId} → scrubbed ${matches.length} items`);
    return c.json<TriggerResponse>({}, 200);
  } catch (err) {
    console.error('[on-post-delete] error:', err);
    return c.json<TriggerResponse>({}, 200);
  }
});
