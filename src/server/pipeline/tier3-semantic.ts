import { cache } from '@devvit/web/server';
import type { Tier3Result } from '../../shared/types';
import { getGeminiApiKey } from '../core/config';

const GEMINI_MODEL = 'gemini-3.1-flash-lite';
const GEMINI_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
const REQUEST_TIMEOUT_MS = 12_000;
const CACHE_TTL_SECONDS = 600;

const NEUTRAL_FALLBACK: Tier3Result = {
  valueAddScore: 5,
  toneScore: 5,
  isSummaryOnly: false,
  reasoning: 'Tier 3 unavailable — score defaulted to neutral.',
};

function buildPrompt(commentBody: string, postTitle: string): string {
  // Truncate to keep prompt small + avoid token waste on huge comments.
  const truncatedComment = commentBody.length > 2000 ? commentBody.slice(0, 2000) + '…' : commentBody;
  const truncatedTitle = postTitle.length > 200 ? postTitle.slice(0, 200) + '…' : postTitle;

  return `You evaluate Reddit comments for authenticity signals. You DO NOT make accusations; you only score the comment's character.

Post title: "${truncatedTitle}"
Comment: "${truncatedComment}"

Return ONLY a JSON object with this exact shape, no prose, no code fences:
{
  "valueAddScore": <integer 0-10, where 10 = unique insight beyond restating the post; 0 = adds nothing>,
  "toneScore": <integer 0-10, where 10 = organic conversational human; 0 = sterile assistant template>,
  "isSummaryOnly": <true if the comment only restates or summarizes the post without adding new perspective>,
  "reasoning": "<one short sentence, max 20 words, describing the dominant signal>"
}`;
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function parseGeminiResponse(rawText: string): Tier3Result {
  try {
    // Strip code fences if model went rogue
    const cleaned = rawText
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    const parsed = JSON.parse(cleaned);

    return {
      valueAddScore: clampInt(parsed.valueAddScore, 0, 10, 5),
      toneScore: clampInt(parsed.toneScore, 0, 10, 5),
      isSummaryOnly: Boolean(parsed.isSummaryOnly),
      reasoning: typeof parsed.reasoning === 'string'
        ? parsed.reasoning.slice(0, 200)
        : 'No reasoning provided.',
    };
  } catch (err) {
    console.warn('[tier3] JSON parse failed, returning neutral:', err);
    return { ...NEUTRAL_FALLBACK, reasoning: 'Tier 3 parse error — manual review recommended.' };
  }
}

async function callGemini(
  apiKey: string,
  prompt: string
): Promise<Tier3Result> {
  const controller = new AbortController();
  const timeoutHandle = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(`${GEMINI_ENDPOINT}?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.1,
          maxOutputTokens: 256,
          responseMimeType: 'application/json',
        },
        safetySettings: [
          { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_ONLY_HIGH' },
          { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_ONLY_HIGH' },
          { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_ONLY_HIGH' },
          { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_ONLY_HIGH' },
        ],
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '<no body>');
      console.error(`[tier3] Gemini ${response.status}: ${errText.slice(0, 200)}`);
      return { ...NEUTRAL_FALLBACK, reasoning: `Tier 3 API error ${response.status}.` };
    }

    const data = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';
    return parseGeminiResponse(text);
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') {
      console.warn('[tier3] Gemini request timed out');
      return { ...NEUTRAL_FALLBACK, reasoning: 'Tier 3 timed out.' };
    }
    console.error('[tier3] fetch error:', err);
    return { ...NEUTRAL_FALLBACK, reasoning: 'Tier 3 network error.' };
  } finally {
    clearTimeout(timeoutHandle);
  }
}

/**
 * Run Tier 3 semantic review against Gemini.
 *
 * Cached per-comment for CACHE_TTL_SECONDS so repeated mod opens of the same
 * card don't re-bill the API. Returns null only if the API key is unset (so
 * callers can render a "configure Gemini" hint).
 */
export async function runTier3(
  commentId: string,
  commentBody: string,
  postTitle: string
): Promise<Tier3Result | null> {
  const apiKey = await getGeminiApiKey();
  if (!apiKey) {
    return null;
  }

  const prompt = buildPrompt(commentBody, postTitle);

  return cache<Tier3Result>(() => callGemini(apiKey, prompt), {
    key: `gemini:${commentId}`,
    ttl: CACHE_TTL_SECONDS,
  });
}
