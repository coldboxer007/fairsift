# Walkthrough for Judges

> Read this first — it's a 5-minute tour of what makes FairSift worth your scoring time.

---

## The 30-second pitch

Reddit's biggest moderation problem in 2026 isn't toxic content — that's already well-handled. It's the rising tide of structurally-templated low-effort comments (often LLM-assisted) that aren't quite spammy enough to remove individually but collectively drown out signal. Mods either let it through or carpet-bomb removals and false-positive real humans using ChatGPT to fix their grammar.

FairSift is a **three-tier composite scoring tool with a human-in-the-loop triage dashboard**. It never auto-bans. It ranks risk, surfaces the worst, and lets mods click.

---

## What to look at, in order

### 1. The pipeline (`src/server/pipeline/`)

The composite scorer is the technical heart. Each tier is independently testable:

- **`tier1-heuristics.ts`** — local heuristic pass with built-in boilerplate phrases, list scaffolds, markdown/title-case section headers, em-dash clause stacks, generic Reddit advice, and Redis velocity TTL.
- **`tier2-context.ts`** — Reddit API only. Account age, sub-scoped karma, recent in-sub comment history fingerprint (length coefficient-of-variation + Tier-1 hit rate across past 25 comments).
- **`tier3-semantic.ts`** — Gemini via JSON-mode (`responseMimeType: 'application/json'`), 12-second timeout, BLOCK_ONLY_HIGH safety filters so it doesn't refuse to score legitimate content, wrapped in `cache()` with 10-minute TTL per comment ID.
- **`scorer.ts`** — weighted composite (T1×0.45 + T2×0.2 + T3×0.35), with direct escalation for strong structure, structure + semantic agreement, or new-account/context deterrence.
- **`fingerprint.ts`** — SHA-1 of normalized body → hash field per author with 1-hour TTL → coordinated-attack detection at 3+ distinct accounts.
- **`runner.ts`** — orchestrator with a cheap early exit for clean comments, Tier 3 review once T1/T2 has any meaningful signal, and force-escalation when coordinated attack is detected even if individual scores are clean.

### 2. The trigger flow (`src/server/routes/triggers.ts`)

This is where most "Devvit Rules" comments get tripped up. We:

- Mark every commentId in Redis with a 10-min TTL to handle Devvit's at-least-once trigger delivery (`checkAndMarkSeen`)
- Skip our own app account's comments to prevent recursion
- Return 200 on every code path — never let a trigger fail and retry-spam ourselves
- Implement `onCommentDelete` and `onPostDelete` scrub handlers to honor user-data-deletion rules

### 3. The dashboard (`src/client/components/`)

The UX is intentionally restrained. Five components:

- `AnalyticsHeader` — 7-day rolling stats, prominently exposing the false-positive rate so mods can calibrate
- `TriageDashboard` — sorted by score, auto-polls every 30s, filter pills (All / High / Coordinated), sticky toolbar
- `TriageCard` — comment preview, primary signal callout, per-tier risk bars, flag chips, Gemini reasoning, action matrix
- `RiskBreakdown` — three bars, color-coded
- `ActionMatrix` — Keep / Remove / Flag / Open-in-Reddit, with optimistic UI

Mobile-first (everything responsive, no inline scrolling), dark-mode aware via `prefers-color-scheme`.

### 4. The compliance surface

- **Permissions in `devvit.json`:** scoped to `reddit: moderator`, `redis: true`, `media: true`, `http: { domains: ["generativelanguage.googleapis.com"] }`. Nothing more.
- **Mod check on every `/api/triage*` route:** `isCallerModerator()` verifies the calling user is in the subreddit's mod list. `forUserType: "moderator"` on menu items is not enough; we check server-side.
- **Documents:** [PRIVACY.md](../PRIVACY.md) and [TERMS.md](../TERMS.md), with explicit data-flow tables.
- **TTL backstop:** every Redis key has an explicit TTL. Worst case data retention: 30 days for triage items, 14 days for daily analytics, 1 hour for fingerprints.

---

## Live demo (suggested, 90s)

1. Open the subreddit. Click **three-dot menu → "Open Triage Queue"**.
2. Dashboard loads. Header shows real counts: pending, removed, kept, flagged, time saved.
3. Top of queue: a high-risk card (Group A1 from [test-data.md](test-data.md)). Score 85/100. Three flag chips visible. Gemini reasoning: "Heavy boilerplate transitions and bullet-point summary structure suggest templated output."
4. Click **Remove**. Card disappears (optimistic UI). Toast: "Removed (risk 85/100). Audit note written."
5. Navigate to the user's profile → mod notes panel. See the structured `[FairSift] FILTERED | risk=85/100 | signal=boilerplate in_conclusion | ts=…` note.
6. Back to dashboard. Pending count decremented by 1. Removed count incremented by 1.

That's the whole loop. Mods can clear a queue of 20 in under a minute, each with an audited justification.

---

## What to scrutinize

If you want to stress-test the implementation:

1. **Trigger duplicate delivery:** post the same comment, manually re-fire the trigger. Should not double-queue. (`checkAndMarkSeen` in `triage-queue.ts`)
2. **Tier 3 graceful fallback:** clear the Gemini key, post a borderline comment. Should still score and queue based on Tier 1+2 only, no crashes. (`getGeminiApiKey` returns null → runner skips Tier 3)
3. **Deletion compliance:** post a comment, see it enter the queue, delete it from Reddit. Within seconds, the `on-comment-delete` trigger should scrub it from the dashboard.
4. **Subreddit isolation:** install on two test subs, post identical content in both. Triage queues should be fully independent (Devvit's per-install Redis namespace).
5. **Coordinated attack:** post the same B2 test comment from 3 alt accounts within 5 minutes. All three should appear in the queue with a `coordinated_with:2_others` flag, even if individual scores would have been below threshold.

---

## Where we'd take it next

If we win and ship to public installs:

- **Mod feedback loop:** after 100+ Keep/Remove decisions, surface "your current thresholds yield X% FPR — try tier1Threshold=Y for better balance" recommendations
- **Decision-derived patterns:** when a mod removes a card, extract its dominant text features and offer to add them to `customBoilerplatePatterns`
- **Daily mod-modmail digest:** scheduler cron at sub-local 9 AM with a 24h summary
- **`Filter()` integration (v0.12.21):** offer "send to ModQueue with reasoning" as a third tier of action, between Keep and Remove, for mods who want a softer landing
- **Cross-sub coordinated detection** (opt-in): if multiple installs see the same fingerprint within an hour, flag as a network-level attack
