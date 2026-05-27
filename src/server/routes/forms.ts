import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';

export const forms = new Hono();

/**
 * Placeholder form submission handler. The current pipeline does not require a
 * mod-input form — the dashboard webview owns all triage actions. This route
 * exists so devvit.json's `forms.reviewForm` declaration resolves cleanly.
 *
 * Future use: optional "Add custom phrase" form, "Bulk action" form, etc.
 */
forms.post('/review-submit', async (c) => {
  await c.req.json().catch(() => ({}));
  return c.json<UiResponse>({
    showToast: { text: 'Form acknowledged.', appearance: 'neutral' },
  });
});
