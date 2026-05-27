import { reddit } from '@devvit/web/server';
import type { T1, T3 } from '@devvit/shared-types/tid.js';
import { loadSubredditConfig } from '../core/config';
import { runTier1 } from './tier1-heuristics';
import { runTier2 } from './tier2-context';
import { runTier3 } from './tier3-semantic';
import { assembleScore } from './scorer';
import { recordAndCheckFingerprint } from './fingerprint';
import { pushToTriageQueue, getTriageItem } from '../redis/triage-queue';
import { bump } from '../redis/analytics';
import { autoFilter } from '../mod/actions';
import type { ReviewPipelineResult, TriageItem } from '../../shared/types';

export type PipelineInput = {
  commentId: string;
  body: string;
  authorId: string;
  authorName: string;
  subredditId: string;
  subredditName: string;
  postId: string;
  postTitle?: string;
  permalink?: string;
};

export type PipelineOutcome = {
  result: ReviewPipelineResult;
  queued: boolean;
  autoFiltered: boolean;
  reason: 'clean' | 'soft' | 'escalated' | 'coordinated';
  item?: TriageItem;
};

/**
 * Run the full Tier 1 → Tier 2 → Tier 3 → Score pipeline for a comment.
 *
 * Used by:
 *  - onCommentSubmit trigger (automatic, silent)
 *  - "Review Authenticity Score" menu action (manual, mod-initiated)
 *
 * Side effects:
 *  - Pushes to triage queue if scored ≥ escalationThreshold
 *  - Auto-filters via Reddit API if autoFilterAboveScore is set and met
 *  - Records analytics counts
 */
export async function runPipeline(input: PipelineInput): Promise<PipelineOutcome> {
  const config = await loadSubredditConfig();

  // Tier 1
  const tier1 = await runTier1(
    input.body,
    input.authorId,
    input.subredditId,
    config.customBoilerplatePatterns
  );

  // Coordinated-attack detection runs in parallel with Tier 1 (cheap, Redis-only).
  const coordinatedPromise = recordAndCheckFingerprint(
    input.subredditId,
    input.commentId,
    input.authorId,
    input.body
  );

  // Below threshold and no boilerplate hit → cheap exit, no downstream calls.
  if (tier1.suspectScore < config.tier1Threshold) {
    const coordinated = await coordinatedPromise;
    if (!coordinated) {
      return {
        result: { score: assembleScore(tier1, emptyTier2(), null, config.escalationThreshold, config.autoFilterAboveScore), tier1, tier2: emptyTier2(), tier3: null },
        queued: false,
        autoFiltered: false,
        reason: 'clean',
      };
    }
    // If coordinated, force-escalate even if Tier 1 is clean.
    tier1.structureFlags.push(`coordinated_with:${coordinated.siblings.length}_others`);
  }

  // Tier 2
  const tier2 = await runTier2(input.authorName, input.subredditName);

  // Tier 3 — fire whenever any meaningful structural or context signal is present.
  // Cheap to call (cached + Gemini Flash Lite) and Gemini's vote often resolves
  // borderline established-account cases that otherwise slip through.
  const combinedEarly = tier1.suspectScore * 0.5 + tier2.suspectScore * 0.5;
  let tier3: ReviewPipelineResult['tier3'] = null;
  if (config.enableGeminiTier && combinedEarly >= 10) {
    tier3 = await runTier3(input.commentId, input.body, input.postTitle ?? '');
  }

  const score = assembleScore(
    tier1,
    tier2,
    tier3,
    config.escalationThreshold,
    config.autoFilterAboveScore
  );

  const coordinated = await coordinatedPromise;

  let reason: PipelineOutcome['reason'] = 'soft';
  let queued = false;
  let autoFiltered = false;
  let item: TriageItem | undefined;

  if (score.shouldEscalate || coordinated) {
    reason = coordinated ? 'coordinated' : 'escalated';

    item = {
      commentId: input.commentId,
      postId: input.postId,
      authorName: input.authorName,
      authorId: input.authorId,
      commentBody: input.body,
      permalink: input.permalink ?? '',
      postTitle: input.postTitle ?? '',
      score,
      tier3,
      accountAgeDays: tier2.accountAgeDays,
      subKarma: tier2.subKarma,
      timestamp: Date.now(),
      status: 'pending',
      ...(coordinated ? { coordinatedSiblings: coordinated.siblings } : {}),
    };

    // If this item already exists in the queue with a non-pending status, don't overwrite.
    const existing = await getTriageItem(input.subredditId, input.commentId);
    if (existing && existing.status !== 'pending') {
      reason = 'soft';
    } else {
      await pushToTriageQueue(input.subredditId, item);
      await bump(input.subredditId, 'queued');
      queued = true;
      if (coordinated) {
        await bump(input.subredditId, 'coordinatedClusters');
      }
    }
  } else {
    reason = score.total === 0 ? 'clean' : 'soft';
  }

  // Auto-filter (does NOT block — the item stays in queue for mod review)
  if (item && score.shouldAutoFilter) {
    try {
      await autoFilter(item);
      autoFiltered = true;
    } catch (err) {
      console.error('[runner] autoFilter failed:', err);
    }
  }

  return { result: { score, tier1, tier2, tier3 }, queued, autoFiltered, reason, ...(item ? { item } : {}) };
}

function emptyTier2(): ReturnType<typeof runTier2> extends Promise<infer T> ? T : never {
  return {
    accountAgeDays: 0,
    commentKarma: 0,
    subKarma: 0,
    inSubCount: 0,
    inSubTier1HitRate: 0,
    lengthVarianceSignal: 0,
    suspectScore: 0,
    flags: [],
  };
}

/**
 * Re-fetch comment + post via Reddit API. Used by the menu action when a mod
 * wants to manually re-evaluate a comment that may have been edited.
 */
export async function reviewByCommentId(commentId: string): Promise<PipelineOutcome | null> {
  try {
    const t1Id = (commentId.startsWith('t1_') ? commentId : `t1_${commentId}`) as T1;
    const comment = await reddit.getCommentById(t1Id);
    const postId = (comment.postId.startsWith('t3_') ? comment.postId : `t3_${comment.postId}`) as T3;
    const post = await reddit.getPostById(postId).catch(() => null);
    const subName = comment.subredditName;
    const sub = await reddit.getSubredditInfoByName(subName).catch(() => null);

    return runPipeline({
      commentId: comment.id,
      body: comment.body ?? '',
      authorId: comment.authorId ?? '',
      authorName: comment.authorName,
      subredditId: sub?.id ?? comment.subredditId,
      subredditName: subName,
      postId: comment.postId,
      ...(post?.title ? { postTitle: post.title } : {}),
      ...(comment.permalink ? { permalink: comment.permalink } : {}),
    });
  } catch (err) {
    console.error('[runner] reviewByCommentId failed:', err);
    return null;
  }
}
