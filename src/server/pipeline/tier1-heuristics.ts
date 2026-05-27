import { redis } from '@devvit/web/server';
import type { Tier1Result } from '../../shared/types';

/**
 * Built-in boilerplate patterns characteristic of low-effort AI-assistant output.
 * Subreddits can extend this via the `customBoilerplatePatterns` setting.
 */
const BUILTIN_PATTERNS: { name: string; re: RegExp }[] = [
  { name: 'in_conclusion', re: /\bin conclusion[,\s]/i },
  { name: 'important_to_note', re: /\bit(?:'s| is) (?:important|crucial|essential|worth noting) to note\b/i },
  { name: 'overall_highlights', re: /\boverall,?\s+this (?:highlights|shows|demonstrates|underscores)\b/i },
  { name: 'to_summarize', re: /\bto summarize[,\s]/i },
  { name: 'worth_mentioning', re: /\bit(?:'s| is) worth (?:mention|noting)/i },
  { name: 'firstly_secondly', re: /\bfirstly[,\s][\s\S]{0,400}?\bsecondly[,\s]/i },
  { name: 'in_summary', re: /\bin summary[,\s]/i },
  { name: 'as_an_ai', re: /\bas an (?:ai|assistant|ai (?:language )?model)\b/i },
  { name: 'i_cannot_provide', re: /\bI (?:cannot|can'?t) (?:provide|generate|create) (?:content|information|responses)\b/i },
  { name: 'here_are_key_points', re: /\bhere are (?:some |the )?key (?:points|takeaways|considerations)\b/i },
  { name: 'lets_dive_into', re: /\blet'?s (?:dive into|explore|delve into)\b/i },
  { name: 'great_question', re: /\b(?:that'?s a |what a )?great question\b/i },
  { name: 'i_hope_this_helps', re: /\bI hope this (?:helps|answers|clarifies)\b/i },
  { name: 'when_it_comes_to', re: /\bwhen it comes to\b.{0,80}\bit'?s important\b/i },
  { name: 'remember_that', re: /\bremember(?:,| that)\s+\w+\s+is (?:a |an )?(?:complex|nuanced|multifaceted)/i },
  { name: 'navigating_landscape', re: /\bnavigat(?:e|ing) (?:the )?(?:complex |evolving |modern )?landscape\b/i },
  { name: 'tapestry_of', re: /\b(?:rich |intricate |vibrant )?tapestry of\b/i },
  { name: 'paramount_importance', re: /\bof (?:paramount|utmost) importance\b/i },
  { name: 'crucial_to_understand', re: /\bit'?s crucial to (?:understand|recognize|acknowledge)\b/i },
  { name: 'multifaceted_approach', re: /\b(?:multifaceted|holistic|comprehensive) approach\b/i },
];

const BULLET_DENSITY_THRESHOLD = 0.08; // bullets per word
const EM_DASH_DENSITY_THRESHOLD = 0.025; // em-dashes per word (LLMs love em-dashes)
const MARKDOWN_HEADER_PATTERN = /^\s*(?:#{1,6}\s|\*\*[^*]+:\*\*|\*\*[A-Z][^*]+\*\*$)/m;
const TITLE_CASE_HEADER_PATTERN =
  /^\s*(?:Common Mistakes|Key Takeaways|Summary|Conclusion|Etiquette|Best Practices|Recommendations|Important Notes)\s*:?\s*$/im;
const NUMBERED_LIST_PATTERN = /^\s*\d+[.)]\s+\S/gm;
const LIST_INTRO_PATTERN =
  /\b(?:here are|some tips|key takeaways|common mistakes|things to remember|best practices|recommendations)\b[^.\n]{0,80}:\s*\n\s*(?:[-*•]|\d+[.)])\s/im;
const FORMAL_TRANSITION_PATTERN =
  /\b(?:moreover|furthermore|additionally|therefore|thus|consequently|in essence|ultimately)\b/i;
const GENERIC_ADVICE_PATTERN =
  /\b(?:each community has its own norms|unique culture of each subreddit|take time to observe before engaging|read the sidebar|lurk before posting)\b/i;

const VELOCITY_KEY_PREFIX = 'vel';
const VELOCITY_WINDOW_MS = 60_000;
const VELOCITY_TTL_SECONDS = 300;
const VELOCITY_THRESHOLD = 3;

/**
 * Records a submission timestamp and returns the count within the rolling window.
 * Uses a Redis JSON-encoded array with TTL auto-cleanup.
 */
async function recordVelocity(userId: string, subredditId: string): Promise<number> {
  const key = `${VELOCITY_KEY_PREFIX}:${userId}:${subredditId}`;
  const now = Date.now();
  const cutoff = now - VELOCITY_WINDOW_MS;

  let timestamps: number[] = [];
  try {
    const raw = await redis.get(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        timestamps = parsed.filter((t): t is number => typeof t === 'number' && t > cutoff);
      }
    }
  } catch {
    // Redis miss or parse error — treat as fresh.
    timestamps = [];
  }

  timestamps.push(now);
  // Cap stored history to prevent unbounded growth in pathological cases.
  const trimmed = timestamps.slice(-20);

  try {
    await redis.set(key, JSON.stringify(trimmed));
    await redis.expire(key, VELOCITY_TTL_SECONDS);
  } catch (err) {
    console.error('[tier1] velocity persist failed:', err);
  }

  return trimmed.length;
}

function escapeForRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Compile custom user-supplied phrases into case-insensitive boundary-aware patterns.
 */
function compileCustomPatterns(phrases: string[]): { name: string; re: RegExp }[] {
  return phrases.map((p, i) => ({
    name: `custom_${i + 1}`,
    re: new RegExp(`\\b${escapeForRegex(p)}\\b`, 'i'),
  }));
}

export async function runTier1(
  body: string,
  userId: string,
  subredditId: string,
  customPhrases: string[] = []
): Promise<Tier1Result> {
  const flags: string[] = [];
  const normalized = body ?? '';

  if (normalized.trim().length === 0) {
    return { structureFlags: [], velocityFlag: false, velocityCount: 0, suspectScore: 0 };
  }

  // Structural pattern scan
  const allPatterns = [...BUILTIN_PATTERNS, ...compileCustomPatterns(customPhrases)];
  for (const pattern of allPatterns) {
    if (pattern.re.test(normalized)) {
      flags.push(`boilerplate:${pattern.name}`);
    }
  }

  // Word + bullet + em-dash density
  const words = normalized.split(/\s+/).filter(Boolean).length;
  const bullets = (normalized.match(/^\s*[-*•]\s/gm) ?? []).length;
  const numberedItems = (normalized.match(NUMBERED_LIST_PATTERN) ?? []).length;
  const listItems = bullets + numberedItems;
  const emDashes = (normalized.match(/[—–]/g) ?? []).length;

  if (words >= 12 && listItems >= 2) {
    flags.push(`list_scaffold:${listItems}_items`);
  }
  if (words >= 20 && listItems / words > BULLET_DENSITY_THRESHOLD) {
    flags.push(`high_list_density:${listItems}/${words}`);
  }
  if (words >= 30 && emDashes / words > EM_DASH_DENSITY_THRESHOLD) {
    flags.push(`high_em_dash_density:${emDashes}/${words}`);
  }
  if (words >= 25 && emDashes >= 3) {
    flags.push(`dash_clause_stack:${emDashes}`);
  }
  if (MARKDOWN_HEADER_PATTERN.test(normalized)) {
    flags.push('markdown_section_header');
  }
  if (TITLE_CASE_HEADER_PATTERN.test(normalized)) {
    flags.push('section_header_in_comment');
  }
  if (LIST_INTRO_PATTERN.test(normalized)) {
    flags.push('llm_list_intro');
  }
  if (FORMAL_TRANSITION_PATTERN.test(normalized) && words >= 30) {
    flags.push('formal_transition_stack');
  }
  if (GENERIC_ADVICE_PATTERN.test(normalized)) {
    flags.push('generic_reddit_advice');
  }

  // Reddit-specific: comments that are only quoted text (likely paraphrasing/parroting)
  const lines = normalized.split('\n').filter((l) => l.trim().length > 0);
  if (lines.length >= 2 && lines.every((l) => /^\s*&?gt;|^\s*>/.test(l))) {
    flags.push('quote_only_reply');
  }

  // Velocity check
  const velocityCount = await recordVelocity(userId, subredditId);
  const velocityFlag = velocityCount > VELOCITY_THRESHOLD;
  if (velocityFlag) {
    flags.push(`velocity:${velocityCount}_in_60s`);
  }

  // Score assembly: moderation-relevant structures are weighted differently.
  // A single weak signal (one em dash) should not flood the queue, but a section
  // header + list scaffold should surface even from an established account.
  const flagScore = flags.reduce((score, flag) => score + weightFlag(flag), 0);
  const velocityScore = velocityFlag ? 30 : 0;
  const suspectScore = Math.min(100, flagScore + velocityScore);

  return { structureFlags: flags, velocityFlag, velocityCount, suspectScore };
}

function weightFlag(flag: string): number {
  if (flag.startsWith('velocity:')) return 0;
  if (flag.startsWith('boilerplate:as_an_ai')) return 45;
  if (flag.startsWith('boilerplate:i_cannot_provide')) return 35;
  if (flag.startsWith('boilerplate:')) return 18;
  if (flag.startsWith('high_list_density')) return 28;
  if (flag.startsWith('list_scaffold')) return 22;
  if (flag === 'llm_list_intro') return 26;
  if (flag === 'markdown_section_header') return 25;
  if (flag === 'section_header_in_comment') return 22;
  if (flag.startsWith('dash_clause_stack')) return 34;
  if (flag.startsWith('high_em_dash_density')) return 24;
  if (flag === 'formal_transition_stack') return 16;
  if (flag === 'generic_reddit_advice') return 14;
  if (flag === 'quote_only_reply') return 20;
  return 12;
}
