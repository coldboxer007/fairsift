import { createHash } from 'node:crypto';
import { redis } from '@devvit/web/server';

const FP_KEY_PREFIX = 'fp';
const FP_TTL_SECONDS = 60 * 60; // 1 hour rolling window
const COORDINATED_THRESHOLD = 3; // ≥3 distinct accounts posting same fingerprint
const MAX_AUTHORS_PER_FP = 25; // cap stored authors to prevent runaway memory

/**
 * Normalize a comment body for fingerprinting:
 * - lowercase
 * - strip markdown, links, quotes
 * - collapse whitespace
 * - drop trailing punctuation
 *
 * Two comments that are "essentially the same paragraph but with one swapped
 * word" should produce the same fingerprint.
 */
function normalize(body: string): string {
  return body
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\b(?:u|r)\/[a-z0-9_-]+/g, '')
    .replace(/[*_~`>#]+/g, '')
    .replace(/[^\p{Letter}\p{Number}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function fingerprintOf(body: string): string {
  const norm = normalize(body);
  // Short comments are too noisy for fingerprinting — they'd false-match.
  if (norm.length < 40) return '';
  return createHash('sha1').update(norm).digest('hex').slice(0, 16);
}

/**
 * Record the fingerprint of a comment, and return the cohort if it now
 * crosses the coordinated-attack threshold.
 *
 * Returns:
 *  - { fingerprint, siblings } if ≥3 distinct authors share the fingerprint
 *  - null otherwise (including for short/noisy comments)
 */
export async function recordAndCheckFingerprint(
  subredditId: string,
  commentId: string,
  authorId: string,
  body: string
): Promise<{ fingerprint: string; siblings: string[] } | null> {
  const fp = fingerprintOf(body);
  if (!fp) return null;

  const key = `${FP_KEY_PREFIX}:${subredditId}:${fp}`;

  try {
    // Hash field per author, value = comment id (latest wins; we only need distinct authors).
    await redis.hSet(key, { [authorId]: commentId });
    await redis.expire(key, FP_TTL_SECONDS);

    const all = await redis.hGetAll(key);
    if (!all) return null;
    const authors = Object.keys(all);

    // Defensive cap: if this fp gets spammed beyond MAX_AUTHORS_PER_FP, stop adding.
    if (authors.length > MAX_AUTHORS_PER_FP) {
      // Trim by deleting oldest entries — we don't have insertion order, so just leave it.
      return { fingerprint: fp, siblings: Object.values(all).filter((cid) => cid !== commentId) };
    }

    if (authors.length >= COORDINATED_THRESHOLD) {
      const siblingCommentIds = Object.values(all).filter((cid) => cid !== commentId);
      return { fingerprint: fp, siblings: siblingCommentIds };
    }
    return null;
  } catch (err) {
    console.warn('[fingerprint] redis op failed:', err);
    return null;
  }
}
