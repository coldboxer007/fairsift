# Terms of Service — FairSift

**Last updated:** May 25, 2026

By installing or using the FairSift app ("the app"), you agree to these Terms of Service, Reddit's [User Agreement](https://www.redditinc.com/policies/user-agreement), Reddit's [Developer Terms](https://www.redditinc.com/policies/developer-terms), and the app's [Privacy Policy](https://github.com/coldboxer007/fairsift/blob/main/PRIVACY.md).

---

## 1. What the app is

FairSift is a third-party moderator tool built on Reddit's Devvit Web platform. It evaluates incoming comments through a three-tier composite-scoring pipeline (structural heuristics → account context → optional Gemini-powered semantic review) and presents the highest-risk items to subreddit moderators via a triage dashboard. Moderators take all final actions; the app never auto-bans, auto-locks, or auto-distinguishes a user.

The app is not affiliated with, endorsed by, or operated by Reddit, Inc., except insofar as it runs on Reddit's Developer Platform under Reddit's published terms.

---

## 2. Eligibility

The app is intended for use by:

- Subreddit moderators (for installation and dashboard use)
- Subreddit members (passively, as comment authors whose content may be scored)

You must be over 13 (Reddit's minimum age) to use Reddit, and therefore to interact with the app. The app does not target users under 18 for any feature.

---

## 3. Permitted use

You may use the app to:

- Install it on subreddits you moderate
- View the triage dashboard and take mod actions (Keep, Remove, Flag) on individual comments
- Configure per-subreddit thresholds, the optional Gemini tier, custom boilerplate phrases, and auto-filter behavior

---

## 4. Prohibited use

You may not:

- Use the app to harass, discriminate against, or target individual users in violation of [Reddit's Content Policy](https://www.redditinc.com/policies/content-policy) or the [Moderator Code of Conduct](https://www.redditinc.com/policies/moderator-code-of-conduct)
- Use the app's outputs (risk scores, flags) as standalone justification for bans or other punitive actions — these are advisory signals, not proof of misconduct
- Attempt to reverse-engineer, scrape, or extract data from the app's Redis storage, beyond what the dashboard surfaces
- Use the app to enforce any policy that violates Reddit's rules
- Resell, sublicense, or commercially redistribute the app or its outputs

---

## 5. Risk scoring is advisory

The risk scores produced by the app are based on heuristics, account metadata, and (optionally) the output of a large language model. They are **probabilistic indicators**, not judgments of fact. False positives will occur. Mods are expected to:

- Review each triage item before acting
- Treat low scores as low-confidence signals, not exonerations
- Use the "Keep" button liberally to log false positives — this drives the dashboard's false-positive-rate metric and helps you calibrate thresholds

The app's developer is not liable for any moderator decisions made on the basis of risk scores.

---

## 6. Third-party services

The app uses Google's Gemini API (model `gemini-3.1-flash-lite`) for Tier 3 semantic review when enabled. Your use of that feature is also governed by [Google's API Terms](https://ai.google.dev/gemini-api/terms). The Gemini API key is supplied by the app's installer/developer; usage costs are billed to that key holder by Google.

---

## 7. No warranty

The app is provided **"as is"** without warranty of any kind, express or implied. The developer does not warrant uninterrupted, error-free, or bug-free operation. Devvit's hosting platform may impose its own availability and rate limits which can affect the app's behavior.

---

## 8. Limitation of liability

To the maximum extent permitted by law, the developer of the app shall not be liable for any indirect, incidental, special, consequential, or punitive damages arising from your use of (or inability to use) the app, including but not limited to wrongful removals, missed escalations, mod-team disputes, or data loss.

---

## 9. Termination

You may uninstall the app from any subreddit you moderate at any time via Reddit's app management interface. Upon uninstall, all per-subreddit data stored in Devvit's Redis namespace becomes inaccessible and is purged by Devvit's platform.

The developer reserves the right to discontinue the app at any time with reasonable notice on the App Directory listing.

---

## 10. Changes to these terms

These Terms may be updated over time. Material changes will be reflected in this file and announced in the app's release notes on the App Directory listing. Continued use after a change constitutes acceptance.

---

## 11. Governing law

These Terms are governed by the laws applicable to Reddit's Developer Platform and the Devvit Rules. Disputes regarding the app's behavior should first be raised with the developer via modmail or r/Devvit, and only escalated to formal channels if unresolved.

---

## 12. Contact

For questions about these Terms:

- Modmail the project maintainer
- Open an issue on the app's source repository (link on the App Directory listing)
- Reach out via r/Devvit
