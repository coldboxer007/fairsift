import { Hono } from 'hono';
import type {
  SettingsValidationRequest,
  SettingsValidationResponse,
} from '@devvit/web/shared';

export const settingsRoutes = new Hono();

/**
 * Validates threshold settings (0-100 integer range).
 * Wired in devvit.json on tier1Threshold, escalationThreshold, autoFilterAboveScore.
 */
settingsRoutes.post('/validate-threshold', async (c) => {
  const body = await c.req.json<SettingsValidationRequest<number>>().catch(() => null);
  const value = Number(body?.value);

  if (!Number.isFinite(value)) {
    return c.json<SettingsValidationResponse>({
      success: false,
      error: 'Must be a number.',
    });
  }
  if (value < 0 || value > 100) {
    return c.json<SettingsValidationResponse>({
      success: false,
      error: 'Must be between 0 and 100.',
    });
  }
  return c.json<SettingsValidationResponse>({ success: true });
});
