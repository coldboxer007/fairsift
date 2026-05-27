import { reddit, redis } from '@devvit/web/server';

const HUB_POST_KEY_PREFIX = 'hub:post';
const HUB_POST_TTL_SECONDS = 60 * 60 * 24 * 90; // 90 days

const HUB_TITLE = '🛡️ FairSift — Mod Triage Dashboard';

/**
 * Ensures a pinned custom post exists that hosts the triage dashboard webview.
 * Cached in Redis to avoid re-creating on every "Open Triage Queue" click.
 *
 * Returns a reddit.com URL the menu action can `navigateTo`.
 */
export async function ensureTriageHubPost(subredditName: string): Promise<string> {
  const key = `${HUB_POST_KEY_PREFIX}:${subredditName}`;

  const cached = await redis.get(key).catch(() => null);
  if (cached) {
    return `https://reddit.com/r/${subredditName}/comments/${cached.replace(/^t3_/, '')}`;
  }

  const post = await reddit.submitCustomPost({
    subredditName,
    title: HUB_TITLE,
    entry: 'default',
    userGeneratedContent: { text: 'FairSift — Mod-only triage dashboard.' },
  });

  // Best effort: pin the dashboard to the top of the subreddit so mods can find it.
  try {
    if ('sticky' in post && typeof post.sticky === 'function') {
      await (post as { sticky: (n: number) => Promise<void> }).sticky(1);
    }
  } catch (err) {
    console.warn('[triage-hub] could not sticky post:', err);
  }

  const id = post.id.replace(/^t3_/, '');
  await redis.set(key, id);
  await redis.expire(key, HUB_POST_TTL_SECONDS);

  return `https://reddit.com/r/${subredditName}/comments/${id}`;
}
