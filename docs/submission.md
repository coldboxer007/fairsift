# Devpost Submission Package

> Ready-to-paste copy for the [Reddit Mod Tools and Migrated Apps Hackathon](https://mod-tools-migration.devpost.com/) submission form. Deadline: **May 27, 2026 @ 6:00 PM PDT**.

---

## Category

**Best New Mod Tool**

---

## Project name

**FairSift**

---

## Tagline (one sentence)

A three-tier composite-scoring mod tool that surfaces only the riskiest comments to human moderators — augmenting judgment without ever replacing it.

---

## Tool Overview (what it does, who it's for, how it's used)

FairSift is a Devvit Web mod tool that runs every new comment through a three-tier pipeline:

- **Tier 1 — Local heuristics** (in-process, zero cost): structural fingerprints typical of low-effort AI-assistant output (boilerplate phrases, bullet density, em-dash density, section headers in comments, quote-only replies), plus a Redis-backed velocity check that catches accounts posting >3 comments in 60 seconds.
- **Tier 2 — Account context** (Reddit API only): account age, site-wide karma, subreddit-scoped karma via `getUserKarmaFromCurrentSubreddit`, and a fingerprint of the user's recent in-subreddit comment history (coefficient-of-variation of comment lengths + Tier-1 hit rate across history).
- **Tier 3 — Semantic review** (Google Gemini, optional, off-toggleable per subreddit): a JSON-mode prompt that scores value-add (0–10), tone organicism (0–10), and a "summary-only" flag. Cached per comment for 10 minutes via Devvit's `cache()` helper to dedupe repeated mod opens.

Tier scores are composited into a 0–100 **RiskScore**. Comments above the (mod-configurable) escalation threshold land in a **mod-only React triage dashboard** with one-click Keep / Remove / Flag actions. Every action writes a structured `[FairSift]` mod note for audit.

### What makes it different

1. **No auto-bans, ever.** Mods take every action. The tool only ranks and surfaces.
2. **Configurable per subreddit.** Mods tune three thresholds, toggle the Gemini tier, add custom boilerplate phrases, and optionally enable a soft auto-filter at very high scores (which sends content to ModQueue with the firewall's reasoning attached — but still leaves the mod the final call).
3. **Coordinated-attack detection.** SHA-1 fingerprints of normalized comment bodies in a rolling 1-hour Redis window. If 3+ accounts post the same fingerprint, all are auto-escalated regardless of individual scores. Critical against organized low-effort farming.
4. **Compliance-first.** `onCommentDelete` and `onPostDelete` triggers scrub Redis immediately; 30-day TTL backstop on every per-user key.
5. **Legible value.** The dashboard header shows 7-day rolling counts and an **estimated minutes-saved** metric so mods can see whether the tool is paying for the cognitive overhead.

### How mods use it

- Subreddit three-dot menu → **"Open Triage Queue"** → mod-only React dashboard
- Comment three-dot menu → **"Review Authenticity Score"** → manual re-evaluation
- Install Settings → tune thresholds, toggle Gemini, add custom phrases, enable auto-filter

---

## Project Impact (which communities benefit, why)

FairSift is built for large, comment-heavy subreddits where mods face high volumes of structurally similar low-effort content (often LLM-assisted) that current tools either ignore (because the text isn't toxic) or wrongly remove (because they're trying to be AI detectors).

### Three communities that would benefit immediately

1. **r/worldnews** — extremely high comment velocity with documented patterns of coordinated low-effort posting that follows global news cycles. The Tier 1 + coordinated-attack detection combo catches the structurally-templated content that mods spend hours filtering manually. Even a 20% reduction in time-per-triage is hours of mod labor per day.

2. **r/AskHistorians** — strict community where every comment must add substantive historical insight. Tier 3's "value-add score" against the post title surfaces summary-only and platitude-only comments that violate the sub's core rule. Mods already remove ~80% of top-level comments under their rule; the Firewall pre-sorts them by likelihood.

3. **r/explainlikeimfive** — heavy traffic of "explain X" prompts that attract LLM-paste responses where the comment merely restates the question with bullet points. Tier 1's bullet-density + boilerplate detectors are tuned exactly for this pattern.

### Quantified time savings

In the dashboard's own analytics, we conservatively credit:
- 90 seconds saved per **filter** action (mod doesn't have to scroll, read, judge)
- 120 seconds saved per **flag** action (mod doesn't have to assemble context for the audit note — we wrote it)
- 90 seconds saved per **auto-filtered** comment (it never reached the visible queue)

For a mid-sized subreddit processing ~30 actionable comments/day, that's **~50 minutes/day saved**, or ~25 hours/month per moderator. For a r/worldnews-scale community, multiply by ~10.

### Why "augment, never replace" matters for the ecosystem

Aggressive auto-banning AI tools cause community trust erosion when they false-positive — and they always do, eventually. By keeping the mod in the loop and exposing the false-positive rate prominently in the dashboard, FairSift is calibrated for long-term mod adoption rather than short-term mod-queue triumph.

---

## Team Reddit usernames

- **TODO:** add your u/username and any teammates' usernames here

---

## App listing

- **App slug:** fairsift
- **App Directory URL:** https://developers.reddit.com/apps/fairsift *(populate after `npx devvit publish`)*
- **Source repository:** *(add your repo URL here)*

---

## Demo materials

- **Demo video (60–90s):** *(upload to YouTube/Vimeo and link here)*
- **Screenshots:** see `docs/test-data.md` for the exact capture plan
  - Triage queue menu entry
  - Dashboard with analytics header
  - Expanded TriageCard with risk pill and tier bars
  - Optimistic UI after action
  - Mod note on user profile
  - Install settings page
- **Test subreddit for judges:** *(your playtest subreddit URL)*

---

## Tech stack

- **Platform:** Reddit Devvit Web (`@devvit/web` 0.12.24)
- **Server:** Hono on `@hono/node-server` (single CJS bundle, Node 22)
- **Client:** React 19, Tailwind v4
- **Build:** Vite 8 + `@devvit/start/vite`
- **Storage:** Devvit Redis (sorted sets for the triage queue, hashes for analytics, TTL keys for velocity + fingerprints + idempotency)
- **LLM:** Google Gemini 3.1 Flash Lite via the globally-allowlisted `generativelanguage.googleapis.com` (per Devvit's approved LLM list)
- **Language:** TypeScript 5.8 (strict mode, exactOptionalPropertyTypes on client/shared)

---

## Compliance + safety

- All HTTP fetch use cases documented in [README's Fetch Domains section](../README.md#fetch-domains).
- [PRIVACY.md](../PRIVACY.md) and [TERMS.md](../TERMS.md) provided, both linked from the app listing.
- `onCommentDelete` / `onPostDelete` triggers honor Devvit's deletion-compliance rule.
- 30-day TTL backstop on all per-user Redis keys.
- Mod-only access enforced via `forUserType: "moderator"` on menu items AND server-side `isCallerModerator()` check on every `/api/triage*` route (defense in depth).
- Gemini API key stored as a global `isSecret: true` setting; never logged, never sent to the client.
- App account never auto-acts; every removal/flag requires explicit mod click.

---

## Optional submissions (extra prize chances)

- **Developer Satisfaction Survey** → $200 Feedback Award shot. Submit honest feedback about the Devvit dev experience after shipping.
- **Devvit Helper Award** → if you've actively helped other hackathon participants in r/Devvit or the Discord, nominate yourself in the submission form's helper section.

---

## Ship runbook

```bash
nvm use 22
cd authenticity-firewall   # (folder name unchanged on disk; slug in devvit.json is `fairsift`)

# Step 0: Sanity check
npm run type-check
npm run build

# Step 1: Authenticate (first time only)
npx devvit login

# Step 2: Configure the Gemini API key in the app's global settings
# (only needed once; key is per-app, not per-install)
npx devvit settings set geminiApiKey
# Paste your key from https://aistudio.google.com/apikey

# Step 3: Upload/update the app in your developer portal
npm run deploy

# Step 4: Install on a test subreddit and verify with the test-data plan
npx devvit install <your-test-subreddit>
# Then walk through docs/test-data.md, capture screenshots + demo video

# Step 5: Publish for review (queues for Reddit admin approval)
npx devvit publish --bump patch

# Step 6: Submit on Devpost
# Paste the Tool Overview + Project Impact sections from this file
# Link the App Directory URL + screenshots + demo video + team usernames

# Step 7: After submission — fill out the Developer Satisfaction Survey
# for a chance at the Feedback Award
```
