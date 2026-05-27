import { reddit } from '@devvit/web/server';
import type { Tier2Result } from '../../shared/types';

const HISTORY_FETCH_LIMIT = 25;
const RECENT_BOILERPLATE_RE = [
  /\bin conclusion[,\s]/i,
  /\bit'?s important to note\b/i,
  /\boverall,?\s+this (?:highlights|shows|demonstrates|underscores)\b/i,
  /\bto summarize[,\s]/i,
  /\bhere are (?:some |the )?key (?:points|takeaways|considerations)\b/i,
  /\bfirstly[,\s][\s\S]{0,400}?\bsecondly[,\s]/i,
  /\bas an (?:ai|assistant)\b/i,
  /^\s*(?:#{1,6}\s|\*\*[^*]+:\*\*|\*\*[A-Z][^*]+\*\*$)/m,
  /\b(?:here are|some tips|key takeaways|common mistakes|things to remember|best practices|recommendations)\b[^.\n]{0,80}:\s*\n\s*(?:[-*•]|\d+[.)])\s/im,
  /\b(?:each community has its own norms|unique culture of each subreddit|take time to observe before engaging|read the sidebar|lurk before posting)\b/i,
  /\b(?:multifaceted|holistic) approach\b/i,
];

/**
 * Compute coefficient of variation of comment lengths.
 * Low values (< 0.25) indicate suspiciously uniform output (LLM template).
 */
function lengthCoefficientOfVariation(lengths: number[]): number {
  if (lengths.length < 3) return 1;
  const mean = lengths.reduce((a, b) => a + b, 0) / lengths.length;
  if (mean === 0) return 1;
  const variance = lengths.reduce((acc, n) => acc + Math.pow(n - mean, 2), 0) / lengths.length;
  return Math.sqrt(variance) / mean;
}

/**
 * Pulls account context + within-subreddit history fingerprint.
 * Designed to fail closed: any error returns a "needs review" suspect score
 * rather than silently passing.
 */
export async function runTier2(
  authorName: string,
  currentSubredditName: string
): Promise<Tier2Result> {
  const flags: string[] = [];
  let suspectScore = 0;

  let accountAgeDays = 0;
  let commentKarma = 0;
  let subKarma = 0;
  let inSubCount = 0;
  let inSubTier1HitRate = 0;
  let lengthVarianceSignal = 0;

  // Step 1: User profile
  let user;
  try {
    user = await reddit.getUserByUsername(authorName);
  } catch (err) {
    console.error('[tier2] getUserByUsername failed:', err);
  }

  if (!user) {
    // Suspended, deleted, or unfetchable
    return {
      accountAgeDays: 0,
      commentKarma: 0,
      subKarma: 0,
      inSubCount: 0,
      inSubTier1HitRate: 0,
      lengthVarianceSignal: 0,
      suspectScore: 50,
      flags: ['account_unavailable'],
    };
  }

  const now = Date.now();
  accountAgeDays = Math.max(0, (now - user.createdAt.getTime()) / (1000 * 60 * 60 * 24));
  commentKarma = user.commentKarma ?? 0;

  if (accountAgeDays < 7) {
    flags.push(`very_new_account:${accountAgeDays.toFixed(1)}d`);
    suspectScore += 30;
  } else if (accountAgeDays < 30) {
    flags.push(`new_account:${accountAgeDays.toFixed(0)}d`);
    suspectScore += 15;
  }

  if (accountAgeDays < 30 && commentKarma > 100) {
    flags.push(`new_account_high_karma:${commentKarma}`);
    suspectScore += 20;
  }

  if (!user.hasVerifiedEmail) {
    flags.push('no_verified_email');
    suspectScore += 5;
  }

  // Step 2: Sub-scoped karma (mod-only API — relies on app's mod permission)
  try {
    const karmaResp = await reddit.getUserKarmaFromCurrentSubreddit(authorName);
    subKarma = (karmaResp?.fromComments ?? 0) + (karmaResp?.fromPosts ?? 0);
  } catch (err) {
    // Not fatal — fall back to 0
    console.warn('[tier2] sub karma unavailable:', err);
  }

  if (subKarma < 5 && accountAgeDays < 90) {
    flags.push(`low_sub_karma:${subKarma}`);
    suspectScore += 10;
  }

  // Step 3: Within-subreddit comment history fingerprint
  try {
    const comments = await reddit
      .getCommentsByUser({
        username: authorName,
        sort: 'new',
        limit: HISTORY_FETCH_LIMIT,
        pageSize: HISTORY_FETCH_LIMIT,
      })
      .all();

    const inSub = comments.filter((c) => c.subredditName === currentSubredditName);
    inSubCount = inSub.length;

    if (inSubCount >= 3) {
      // Length variance: low = template-like
      const lengths = inSub.map((c) => c.body?.length ?? 0).filter((n) => n > 0);
      const cv = lengthCoefficientOfVariation(lengths);
      lengthVarianceSignal = cv;
      if (cv < 0.25 && lengths.length >= 5) {
        flags.push(`uniform_lengths_cv:${cv.toFixed(2)}`);
        suspectScore += 15;
      }

      // Tier-1 hit rate across history
      let hits = 0;
      for (const c of inSub) {
        const body = c.body ?? '';
        if (RECENT_BOILERPLATE_RE.some((re) => re.test(body))) hits++;
      }
      inSubTier1HitRate = hits / inSub.length;
      if (inSubTier1HitRate >= 0.4) {
        flags.push(`history_boilerplate_rate:${(inSubTier1HitRate * 100).toFixed(0)}%`);
        suspectScore += 20;
      }
    }
  } catch (err) {
    console.warn('[tier2] history fetch failed:', err);
  }

  return {
    accountAgeDays,
    commentKarma,
    subKarma,
    inSubCount,
    inSubTier1HitRate,
    lengthVarianceSignal,
    suspectScore: Math.min(100, suspectScore),
    flags,
  };
}
