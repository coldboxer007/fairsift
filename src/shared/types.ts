/**
 * Shared types for FairSift.
 * Safe to import from both client and server.
 */

export type Tier1Result = {
  structureFlags: string[];
  velocityFlag: boolean;
  velocityCount: number;
  suspectScore: number;
};

export type Tier2Result = {
  accountAgeDays: number;
  commentKarma: number;
  subKarma: number;
  inSubCount: number;
  inSubTier1HitRate: number;
  lengthVarianceSignal: number;
  suspectScore: number;
  flags: string[];
};

export type Tier3Result = {
  valueAddScore: number;
  toneScore: number;
  isSummaryOnly: boolean;
  reasoning: string;
};

export type RiskScore = {
  total: number;
  tier1Score: number;
  tier2Score: number;
  tier3Score: number;
  primaryReason: string;
  allFlags: string[];
  shouldEscalate: boolean;
  shouldAutoFilter: boolean;
};

export type TriageStatus = 'pending' | 'kept' | 'filtered' | 'flagged';

export type TriageItem = {
  commentId: string;
  postId: string;
  authorName: string;
  authorId: string;
  commentBody: string;
  permalink: string;
  postTitle: string;
  score: RiskScore;
  tier3: Tier3Result | null;
  accountAgeDays: number;
  subKarma: number;
  timestamp: number;
  status: TriageStatus;
  coordinatedSiblings?: string[];
};

export type AnalyticsSnapshot = {
  windowDays: number;
  totalQueued: number;
  kept: number;
  filtered: number;
  flagged: number;
  pending: number;
  autoFiltered: number;
  estimatedFalsePositiveRate: number;
  coordinatedClusters: number;
  estTimeSavedMinutes: number;
};

export type ActionRequest = {
  commentId: string;
  action: 'keep' | 'filter' | 'flag';
};

export type ActionResponse = {
  ok: boolean;
  message: string;
};

export type GetTriageResponse = {
  items: TriageItem[];
  stats: AnalyticsSnapshot;
};

export type ReviewPipelineResult = {
  score: RiskScore;
  tier1: Tier1Result;
  tier2: Tier2Result;
  tier3: Tier3Result | null;
};
