import { settings } from '@devvit/web/server';

export type SubredditConfig = {
  tier1Threshold: number;
  escalationThreshold: number;
  enableGeminiTier: boolean;
  autoFilterAboveScore: number;
  customBoilerplatePatterns: string[];
};

const DEFAULTS: SubredditConfig = {
  tier1Threshold: 10,
  escalationThreshold: 35,
  enableGeminiTier: true,
  autoFilterAboveScore: 0,
  customBoilerplatePatterns: [],
};

function asNumber(value: unknown, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(100, n));
}

function asBoolean(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') return value.toLowerCase() === 'true';
  return fallback;
}

function parsePatterns(raw: unknown): string[] {
  if (typeof raw !== 'string' || raw.trim().length === 0) return [];
  return raw
    .split(/\r?\n|,/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && s.length < 200)
    .slice(0, 50);
}

/**
 * Load subreddit-tunable config. Falls back to defaults if any setting fails.
 * Designed to be cheap; called once per pipeline invocation.
 */
export async function loadSubredditConfig(): Promise<SubredditConfig> {
  try {
    const [tier1Threshold, escalationThreshold, enableGeminiTier, autoFilterAboveScore, customBoilerplatePatterns] =
      await Promise.all([
        settings.get('tier1Threshold').catch(() => undefined),
        settings.get('escalationThreshold').catch(() => undefined),
        settings.get('enableGeminiTier').catch(() => undefined),
        settings.get('autoFilterAboveScore').catch(() => undefined),
        settings.get('customBoilerplatePatterns').catch(() => undefined),
      ]);

    return {
      tier1Threshold: asNumber(tier1Threshold, DEFAULTS.tier1Threshold),
      escalationThreshold: asNumber(escalationThreshold, DEFAULTS.escalationThreshold),
      enableGeminiTier: asBoolean(enableGeminiTier, DEFAULTS.enableGeminiTier),
      autoFilterAboveScore: asNumber(autoFilterAboveScore, DEFAULTS.autoFilterAboveScore),
      customBoilerplatePatterns: parsePatterns(customBoilerplatePatterns),
    };
  } catch (err) {
    console.error('[config] Failed to load subreddit config, using defaults:', err);
    return DEFAULTS;
  }
}

export async function getGeminiApiKey(): Promise<string | null> {
  try {
    const key = await settings.get('geminiApiKey');
    if (typeof key === 'string' && key.trim().length > 0) return key.trim();
    return null;
  } catch {
    return null;
  }
}
