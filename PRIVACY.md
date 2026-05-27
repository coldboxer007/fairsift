# Privacy Policy — FairSift

**Last updated:** May 25, 2026

This Privacy Policy describes what data the FairSift app ("the app", "we", "our") collects, how it uses that data, and what controls you have. The app is a moderator tool built on Reddit's Devvit Web platform and operates only inside subreddits that have installed it.

We are not Reddit. Use of the app is subject to Reddit's [User Agreement](https://www.redditinc.com/policies/user-agreement) and [Privacy Policy](https://www.reddit.com/policies/privacy-policy) in addition to this document.

---

## 1. What the app processes

When a comment is submitted in a subreddit where the app is installed, the app processes the following content:

- **Comment text and metadata** — body, comment ID, post ID, subreddit ID, author username and ID, timestamp, permalink. Read from the standard Reddit `CommentSubmit` trigger payload.
- **Comment author profile** — account age (from `createdAt`), site-wide comment karma, subreddit-scoped karma, verified-email flag. Fetched on demand from Reddit's API via `reddit.getUserByUsername` and `reddit.getUserKarmaFromCurrentSubreddit`.
- **Author's recent in-subreddit comment history** — up to the 25 most recent comments by the same user, used only to compute structural similarity (length distribution and boilerplate hit rate). The body text is read but never stored.

We do NOT collect: email addresses, IP addresses, browsing history, private messages, subscribed subreddits, voted/saved content, follows/friends, payment information, or any other private user data.

---

## 2. What we send to third parties

The app calls **one** external service when the moderator has enabled Tier 3 (the `enableGeminiTier` setting, on by default):

- **Google Gemini API** (`generativelanguage.googleapis.com`)
  - **What we send:** the post title and the comment body, both truncated (post title ≤ 200 chars, comment body ≤ 2000 chars), inside a structured prompt asking the model to score "value-add" and "tone organicism" and return a JSON object.
  - **When we send it:** only when the combined Tier 1 + Tier 2 score is ≥ 30, indicating the comment is suspect enough to warrant a semantic check.
  - **What we cache:** the model's JSON response, keyed by Reddit comment ID, in Devvit's `cache()` helper for 10 minutes to avoid duplicate billing on repeated mod opens.
  - **What Google does with it:** governed by [Google's API Terms](https://ai.google.dev/gemini-api/terms) and the API key holder's account configuration. We have no separate data-sharing agreement with Google. By default, Google's Gemini API does not use your content to train models when accessed through the paid tier. For free-tier keys, Google may use prompts for product improvement — see Google's documentation.

The Gemini API key is configured by the developer/installer via `npx devvit settings set geminiApiKey` and is stored encrypted in Devvit's settings system. The key is never sent to the client and never logged.

No other external services receive any data. No analytics, no error reporting, no telemetry.

---

## 3. What we store

All storage is in the per-subreddit-installation Redis namespace provided by Devvit. There is **no cross-subreddit data leakage**; each install of the app is fully isolated.

| Key pattern | What it holds | Retention |
|---|---|---|
| `vel:{userId}:{subId}` | Last 20 comment timestamps per user, for velocity detection | 5 minutes TTL |
| `triage:queue:{subId}` | Sorted set of comment IDs by risk score (max 200) | 30 days TTL |
| `triage:item:{subId}:{cid}` | Full triage record (comment text, score, flags, timestamp) | 30 days TTL |
| `triage:status:{subId}:{cid}` | Status (pending/kept/filtered/flagged) | 30 days TTL |
| `analytics:daily:{subId}:{date}` | Aggregate counts only (no usernames, no text) | 14 days TTL |
| `fp:{subId}:{hash}` | Coordinated-attack fingerprint → set of author IDs | 1 hour TTL |
| `seen:{subId}:{cid}` | Idempotency marker | 10 minutes TTL |
| `hub:post:{subName}` | Pinned dashboard post ID | 90 days TTL |
| `gemini:{cid}` (in Devvit `cache()`) | Cached Gemini response | 10 minutes TTL |

All keys carry an explicit TTL. None are stored indefinitely.

---

## 4. Honoring deletions

Per Devvit Rules, the app honors all user-deletion events:

- **`onCommentDelete` trigger:** scrubs `triage:queue`, `triage:item:{cid}`, and `triage:status:{cid}` for the deleted comment immediately.
- **`onPostDelete` trigger:** scrubs all triage items linked to the deleted post.
- **Account deletion:** all per-user records (velocity, triage items authored by the deleted account) expire within 30 days via TTL, in addition to any explicit scrub when Reddit fires a deletion trigger.

If you (as an author of a comment) want all data tied to your username scrubbed immediately, please contact the moderators of the subreddit where the app is installed.

---

## 5. Who can see what

- **Subreddit moderators** (verified via `getModerators()`): can see the triage dashboard, which displays comment bodies, author usernames, account ages, and per-comment risk scores. This is the same information already visible to mods through normal Reddit moderation tools — the dashboard only re-presents and prioritizes it.
- **Subreddit members:** cannot access the dashboard. Attempted access returns a 403.
- **Developer of the app:** cannot access subreddit-specific data. The developer's only access is the Gemini API key configured via Devvit CLI, which is encrypted and not visible to anyone but the developer themselves.

---

## 6. Changes to this policy

We may update this policy as the app evolves. Any change that materially expands data collection (new fields, new third parties, etc.) will be reflected in this file and announced in the app's release notes on the App Directory listing.

---

## 7. Contact

For questions, deletion requests, or concerns:

- Open an issue on the app's source repository (link on the App Directory listing)
- Send a Reddit modmail to the project maintainer
- Reach out via r/Devvit
