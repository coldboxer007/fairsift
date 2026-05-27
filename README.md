# 🛡️ FairSift

> *Sift through the noise. Mods make every call.*
>
> A three-tier composite-scoring moderation tool that surfaces the riskiest comments to moderators — without ever auto-banning. Built on Reddit's Devvit Web platform for the [Mod Tools & Migrated Apps Hackathon](https://mod-tools-migration.devpost.com/) (May 2026).

**The philosophy: augment the moderator, never replace them.**

---

## What it does

When a new comment lands in your subreddit, FairSift runs it through three tiers:

1. **Tier 1 — Local heuristics** (instant, zero cost): structural fingerprints typical of low-effort AI-assistant output (rigid bullets, em-dash density, classic LLM phrases), plus a Redis-backed velocity check.
2. **Tier 2 — Account context** (Reddit API only): account age, site-wide karma, subreddit-scoped karma, and a fingerprint of the user's recent in-sub comment history (uniformity of length, hit-rate of boilerplate patterns).
3. **Tier 3 — Semantic review** (optional, via Gemini): JSON-mode prompt that scores value-add and tone organicism, plus a "summary-only" flag. Cached per comment for 10 minutes to dedupe repeated mod opens.

Each tier's score is composited into a 0–100 **RiskScore**. Comments above the (mod-configurable) escalation threshold land in a webview **triage dashboard** with one-click Keep / Remove / Flag actions. Every decision writes a structured **mod note** for audit.

### Plus, beyond the original plan:

- **Coordinated-attack detection** — SHA-1 fingerprints of normalized comment bodies in a 1-hour Redis window. If 3+ accounts post the same fingerprint, all are auto-escalated regardless of individual scores.
- **Analytics dashboard header** — 7-day rolling counts of queued / kept / removed / flagged items, false-positive rate, coordinated clusters caught, and an estimated minutes-saved figure.
- **Auto-filter mode** (off by default) — at a mod-set threshold (e.g., 80+) the tool soft-removes the comment to the Mod Queue with a transparency note, while still appearing in triage for mod review.
- **Compliance triggers** — `onCommentDelete` and `onPostDelete` scrub Redis to honor Devvit's user-data-deletion rules.
- **30-day Redis TTL backstop** on all per-user data.

---

## Install

1. Visit the [App Directory listing](https://developers.reddit.com/apps/fairsift) (TODO: link after publish).
2. Click **Install on a community** and pick the subreddit you moderate.
3. Optional: set your Gemini API key (see [Configuration](#configuration)).
4. Done. FairSift starts scoring new comments immediately.

---

## How to use it

### As a moderator

- **Open the triage queue** from the subreddit's three-dot menu → **"Open Triage Queue"**. Auto-pins a custom post that hosts the dashboard.
- **Re-evaluate any comment** from the comment's three-dot menu → **"Review Authenticity Score"**. Runs the full pipeline on demand.
- Use **Keep / Remove / Flag** buttons in the dashboard. Every action writes a `[FairSift]` mod note on the user.

### Recommended thresholds

| Subreddit shape | tier1Threshold | escalationThreshold | autoFilterAboveScore |
|---|---|---|---|
| Default (mixed content) | 10 | 35 | 0 (disabled) |
| High-volume / bot-heavy (r/news, r/worldnews) | 8 | 32 | 70 |
| Niche / quality-curated (r/AskHistorians) | 15 | 45 | 70 |
| Memes / low-text | 20 | 50 | 0 |

---

## Configuration

### Per-subreddit settings (mods configure in Install Settings)

| Setting | Default | What it does |
|---|---|---|
| `tier1Threshold` | 10 | Minimum Tier 1 score to escalate to Tier 2. Lower = more comments get full evaluation |
| `escalationThreshold` | 35 | Composite RiskScore at or above this lands in the triage queue |
| `enableGeminiTier` | true | Disable to skip the external Gemini call |
| `autoFilterAboveScore` | 0 | Auto-soft-remove at this composite score (0 = off) |
| `customBoilerplatePatterns` | empty | Subreddit-specific phrases to flag, one per line |

### Global secret (developer sets via CLI)

```bash
npx devvit settings set geminiApiKey
# paste your key from https://aistudio.google.com/apikey
```

The key is stored encrypted and is never sent to the client or exposed in logs.

---

## Fetch Domains

This app fetches from the following external domains. Each is documented here per Devvit's policy.

| Domain | Why | Globally allowed |
|---|---|---|
| `generativelanguage.googleapis.com` | Tier 3 Gemini semantic review (`gemini-3.1-flash-lite`). Sends post title + comment body; receives a JSON score. | ✅ Yes |

The fetch is wrapped in Devvit's `cache()` helper (TTL 10 min, keyed by `gemini:{commentId}`) and gated behind the `enableGeminiTier` per-subreddit setting.

---

## Privacy and data

See **[PRIVACY.md](PRIVACY.md)** for the full Privacy Policy and **[TERMS.md](TERMS.md)** for Terms of Service.

Summary:

- Comment text and post title are sent to Google Gemini only when Tier 1/Tier 2 show a meaningful review signal **and** a mod has enabled the Gemini tier.
- Per-comment Redis records are scrubbed automatically on `CommentDelete`/`PostDelete` triggers, with a 30-day TTL backstop.
- Analytics counts are aggregate-only — no usernames, no comment text, no PII.
- We don't sell, share, or train models on Reddit data. We can't — Devvit forbids it and we wouldn't.

---

## Architecture

```
┌──────────────────────┐                    ┌─────────────────────────┐
│  onCommentSubmit     │ ─── automatic ──>  │  Pipeline runner        │
│  trigger             │                    │                         │
└──────────────────────┘                    │  Tier 1 (regex+velocity)│
┌──────────────────────┐                    │       │                 │
│  "Review Authenticity│ ─── manual    ──>  │  Tier 2 (reddit API)    │
│  Score" menu action  │                    │       │                 │
└──────────────────────┘                    │  Tier 3 (Gemini cached) │
                                            │       │                 │
                                            │  Scorer + Fingerprint   │
                                            └───────┬─────────────────┘
                                                    │
                          ┌─────────────────────────┼────────────────────┐
                          ▼                         ▼                    ▼
                    Sorted-set            Analytics hash        Optional auto-filter
                    triage queue          (7-day rolling)       (mod-set threshold)
                          │
                          ▼
                ┌─────────────────────┐
                │  React webview      │
                │  dashboard          │ ──> addModNote audit
                │  (mod-only)         │ ──> comment.remove
                │  Keep/Remove/Flag   │ ──> SPAM_WARNING flag
                └─────────────────────┘
```

### Layout

```
src/
  client/         React 19 + Tailwind v4 dashboard
    App.tsx
    api.ts
    components/   TriageDashboard, TriageCard, RiskBreakdown,
                  ContextSnapshot, ActionMatrix, AnalyticsHeader
  server/         Hono on @hono/node-server (Devvit Web serverless)
    index.ts                Entry: routes + global error guard
    pipeline/
      tier1-heuristics.ts   Local structural + velocity
      tier2-context.ts      Reddit API account + history
      tier3-semantic.ts     Gemini (cached, JSON-mode)
      scorer.ts             Weighted composite
      fingerprint.ts        Coordinated-attack detection
      runner.ts             Orchestrator
    redis/
      triage-queue.ts       Sorted set keyed by score
      analytics.ts          Daily hash, 7-day window
    mod/
      actions.ts            Keep / filter / flag / autoFilter
      audit.ts              Structured mod-note format
    routes/
      api.ts                /api/me, /api/triage, /api/triage/action
      menu.ts               /internal/menu/* (review, open-triage)
      triggers.ts           /internal/triggers/* (submit, deletes)
      forms.ts              /internal/form/*
      settings.ts           /internal/settings/validate-threshold
    core/
      config.ts             Loads subreddit settings + Gemini key
      triage-hub.ts         Creates/reuses the pinned dashboard post
  shared/
    types.ts                Client+server type contracts
```

---

## Development

```bash
nvm use 22                       # Devvit needs Node ≥ 22.2
npm install
npm run dev                      # vite build --watch + devvit playtest
```

The plugin builds client+server in one step. On a fresh checkout `npm run dev` will prompt you to log in to Devvit and pick a playtest subreddit.

To stream server logs in another terminal:

```bash
npx devvit logs <your-test-subreddit> --since=10m --verbose
```

For client-side console logs, append `?playtest=fairsift` to the subreddit URL in your browser.

### Type-check only

```bash
npm run type-check
```

### Production build (CI / pre-publish)

```bash
npm run build
```

Produces `dist/client/` (web view) and `dist/server/index.cjs` (single CJS bundle).

---

## Ship

```bash
npx devvit login
npm run deploy
npx devvit publish --bump patch
```

Then submit on Devpost with the Tool Overview and Project Impact sections from the hackathon guide.

---

## Submission credits

- **Stack:** Devvit Web (`@devvit/web` 0.12.24) · TypeScript 5.8 · React 19 · Hono · Tailwind v4 · Vite 8 · Google Gemini 3.1 Flash Lite
- **License:** BSD-3-Clause
- **Built for:** Reddit Mod Tools and Migrated Apps Hackathon, May 2026
- **Track:** Best New Mod Tool
