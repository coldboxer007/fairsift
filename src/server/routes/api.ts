import { Hono } from 'hono';
import { context, reddit } from '@devvit/web/server';
import { getTriageQueue, getTriageItem } from '../redis/triage-queue';
import { getSnapshot } from '../redis/analytics';
import { keep, filter, flag } from '../mod/actions';
import type {
  ActionRequest,
  ActionResponse,
  GetTriageResponse,
} from '../../shared/types';

type ErrorResponse = { status: 'error'; message: string };

export const api = new Hono();

/**
 * Verifies the calling user is a moderator of the current subreddit.
 * Returns true if mod, false otherwise.
 *
 * NOTE: `forUserType: "moderator"` in devvit.json already gates the menu items,
 * but client-side API routes need their own check (defense in depth).
 */
async function isCallerModerator(): Promise<boolean> {
  try {
    const username = await reddit.getCurrentUsername();
    if (!username) return false;
    if (!context.subredditName) return false;

    const sub = await reddit.getCurrentSubreddit();
    const mods = await sub.getModerators({ username, limit: 1 }).all();
    return mods.length > 0;
  } catch (err) {
    console.warn('[api] mod check failed:', err);
    return false;
  }
}

/**
 * GET /api/triage — top-N pending triage items + analytics snapshot.
 */
api.get('/triage', async (c) => {
  const isMod = await isCallerModerator();
  if (!isMod) {
    return c.json<ErrorResponse>({ status: 'error', message: 'Moderators only.' }, 403);
  }

  const subId = context.subredditId;
  if (!subId) {
    return c.json<ErrorResponse>({ status: 'error', message: 'Subreddit context missing.' }, 400);
  }

  const items = await getTriageQueue(subId, 50);
  const pendingCount = items.filter((it) => it.status === 'pending').length;
  const stats = await getSnapshot(subId, pendingCount);

  return c.json<GetTriageResponse>({ items, stats });
});

/**
 * POST /api/triage/action — apply a mod decision (keep / filter / flag).
 */
api.post('/triage/action', async (c) => {
  const isMod = await isCallerModerator();
  if (!isMod) {
    return c.json<ErrorResponse>({ status: 'error', message: 'Moderators only.' }, 403);
  }

  const subId = context.subredditId;
  if (!subId) {
    return c.json<ErrorResponse>({ status: 'error', message: 'Subreddit context missing.' }, 400);
  }

  const body = await c.req.json<ActionRequest>().catch(() => null);
  if (!body?.commentId || !body?.action) {
    return c.json<ErrorResponse>({ status: 'error', message: 'commentId and action required.' }, 400);
  }

  const item = await getTriageItem(subId, body.commentId);
  if (!item) {
    return c.json<ErrorResponse>({ status: 'error', message: 'Item not found in queue.' }, 404);
  }

  let result;
  switch (body.action) {
    case 'keep':
      result = await keep(item);
      break;
    case 'filter':
      result = await filter(item);
      break;
    case 'flag':
      result = await flag(item);
      break;
    default:
      return c.json<ErrorResponse>({ status: 'error', message: 'Unknown action.' }, 400);
  }

  return c.json<ActionResponse>(result);
});

/**
 * GET /api/me — minimal init endpoint so the client can confirm mod status
 * before rendering the dashboard.
 */
api.get('/me', async (c) => {
  try {
    const [username, isMod] = await Promise.all([
      reddit.getCurrentUsername(),
      isCallerModerator(),
    ]);
    return c.json({
      username: username ?? null,
      isModerator: isMod,
      subreddit: context.subredditName ?? null,
    });
  } catch (err) {
    console.error('[api/me] error:', err);
    return c.json<ErrorResponse>({ status: 'error', message: 'init failed' }, 500);
  }
});
