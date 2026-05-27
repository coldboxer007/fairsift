import type { RiskScore, Tier1Result, Tier2Result, Tier3Result } from '../../shared/types';

/**
 * Translate Tier 3 (10-point scales for value-add + tone) into a 0-100 risk score.
 * Low value-add and low tone are both bad; isSummaryOnly adds a flat penalty.
 */
function tier3ToScore(t3: Tier3Result | null): number {
  if (!t3) return 0;
  const valueGap = (10 - t3.valueAddScore) * 5; // 0..50
  const toneGap = (10 - t3.toneScore) * 4; // 0..40
  const summaryPenalty = t3.isSummaryOnly ? 10 : 0;
  return Math.min(100, valueGap + toneGap + summaryPenalty);
}

/**
 * Combine the three tier scores into a final RiskScore.
 *
 * Weights chosen for a moderation queue, not a courtroom:
 *  - Tier 1 is the strongest signal because the tool's core job is surfacing
 *    low-effort structural patterns for a human mod to review.
 *  - Tier 2 is useful context, but old accounts can still paste LLM boilerplate.
 *  - Tier 3 resolves borderline structural cases rather than gatekeeping them.
 */
export function assembleScore(
  t1: Tier1Result,
  t2: Tier2Result,
  t3: Tier3Result | null,
  escalationThreshold: number,
  autoFilterAboveScore: number
): RiskScore {
  const tier3Score = tier3ToScore(t3);

  const total = Math.round(
    Math.min(
      100,
      t1.suspectScore * 0.45 + t2.suspectScore * 0.2 + tier3Score * 0.35
    )
  );

  const allFlags: string[] = [
    ...t1.structureFlags,
    ...t2.flags,
  ];
  if (t1.velocityFlag) allFlags.push('extreme_posting_velocity');
  if (t3?.isSummaryOnly) allFlags.push('summary_only_comment');

  // Pick the most "interesting" flag as the headline. Prefer composite signals
  // over single-pattern matches.
  const headlineOrder = [
    /^very_new_account/,
    /^new_account_high_karma/,
    /^history_boilerplate_rate/,
    /^uniform_lengths_cv/,
    /^velocity:/,
    /^low_sub_karma/,
    /^section_header_in_comment/,
    /^quote_only_reply/,
    /^markdown_section_header/,
    /^llm_list_intro/,
    /^high_list_density/,
    /^list_scaffold/,
    /^dash_clause_stack/,
    /^high_em_dash_density/,
    /^boilerplate:/,
  ];
  let primaryReason = allFlags[0] ?? 'low_risk';
  for (const pattern of headlineOrder) {
    const match = allFlags.find((f) => pattern.test(f));
    if (match) {
      primaryReason = match;
      break;
    }
  }

  return {
    total,
    tier1Score: t1.suspectScore,
    tier2Score: t2.suspectScore,
    tier3Score: Math.round(tier3Score),
    primaryReason,
    allFlags,
    shouldEscalate:
      total >= escalationThreshold ||
      t1.suspectScore >= 75 ||
      (t1.suspectScore >= 45 && tier3Score >= 45) ||
      (t1.suspectScore >= 10 && t2.suspectScore >= 30),
    shouldAutoFilter: autoFilterAboveScore > 0 && total >= autoFilterAboveScore,
  };
}
