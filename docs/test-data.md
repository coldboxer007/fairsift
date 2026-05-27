# Test Data — FairSift

Use these comments verbatim in your playtest subreddit to demonstrate the full range of pipeline behavior in screenshots and the demo video. Each is tagged with the expected outcome.

---

## Setup

1. Create a test post in your playtest subreddit. Suggested title: **"What are the most common mistakes new Reddit users make?"** (gives the LLM something to reasonably respond to).
2. Post the comments below as different test accounts if possible. If you only have one alt, post them sequentially under different reply threads.
3. The `onCommentSubmit` trigger fires automatically. Open **"Open Triage Queue"** from the subreddit three-dot menu to see them land.

---

## 🔴 Group A — Should escalate (high risk, 70+)

### A1. Classic LLM boilerplate stack
Expected: Tier 1 fires hard on multiple patterns, escalates to Tier 3, scores 80+.

```
In conclusion, it is important to note that Reddit etiquette is a multifaceted approach to community engagement. Firstly, new users should familiarize themselves with the rules. Secondly, they should observe before contributing. Overall, this highlights the importance of patience.

To summarize:
- Read the sidebar
- Lurk before posting
- Use the search function
- Respect the community
- Be mindful of upvotes

It's worth mentioning that navigating the complex landscape of Reddit communities requires a holistic approach. Of paramount importance is the recognition that each subreddit has its own culture.
```

### A2. AI assistant frame
Expected: Tier 1 catches the `as an AI` phrase explicitly.

```
As an AI language model, I cannot provide personal opinions, but here are some key takeaways for new Reddit users: it's crucial to understand that each community has its own norms. Let's dive into the most common mistakes.
```

### A3. Section-header-in-comment
Expected: `markdown_section_header`, `section_header_in_comment`, `list_scaffold`, and `high_list_density` flags.

```
## Common Mistakes

**Lurking too little:**
- Not reading the sidebar
- Posting in the wrong sub
- Ignoring flair requirements

**Etiquette:**
- Using all caps
- Necroposting
- Cross-posting without attribution

In summary, awareness is key.
```

### A4. Em-dash spam
Expected: `high_em_dash_density` and `dash_clause_stack` flags — LLMs love repeated em-dash clauses.

```
The thing about new Reddit users — and this is something I've noticed time and again — is that they often jump into a thread without reading the room. They don't lurk — they don't observe — they just start typing. It's a habit worth breaking — early, deliberately, consistently.
```

---

## 🟡 Group B — Should partially flag (medium risk, 40–69)

### B1. Borderline structural — just enough flags
Expected: One boilerplate hit + list scaffold. Should escalate for newer/low-trust accounts; may stay soft for established accounts.

```
Honestly, in summary, the biggest mistake is not lurking. Some tips:
- Read the rules
- Check the FAQ
- Don't be afraid to ask
```

### B2. Coordinated-attack candidate
Expected: `coordinated_pattern` flag if posted by 3+ accounts within the hour. (Post this exact text from at least 3 accounts to trigger.)

```
Great question! The most common mistake new Redditors make is not understanding the unique culture of each subreddit. It's important to take time to observe before engaging.
```

---

## 🟢 Group C — Should NOT escalate (organic comments)

### C1. Casual conversational
Expected: 0 flags, never even reaches Tier 2.

```
honestly the worst one for me was thinking I could just crosspost from one sub to another. Got my comment removed and a snarky note from the mod lol. Live and learn.
```

### C2. Useful long-form, no boilerplate
Expected: Tier 1 clean, Tier 2 clean.

```
I see new users skip checking when the post was made all the time. They'll reply to a 4-year-old thread thinking it's current, then get downvoted into oblivion. The "posted X years ago" indicator is right there but easy to miss when you got there from a Google search.
```

### C3. Short reaction
Expected: Skipped entirely by Tier 1 normalization (too short for fingerprint, no patterns).

```
this. so much this.
```

### C4. Markdown but conversational
Expected: Headers? No. Bullets? A few but below density threshold for short comment.

```
my hot take: most "rules" people complain about are pretty reasonable once you've been on a sub long enough to see why they exist. r/askhistorians' top-level-comment rule sounds harsh until you've watched a thread devolve into "haha funny" jokes drowning out the actual historians.
```

---

## 🧪 Group D — Edge cases worth screenshotting

### D1. Quote-only reply
Expected: `quote_only_reply` flag.

```
> The thing about new Reddit users is that they often jump into a thread without reading the room.

> They don't lurk — they don't observe — they just start typing.

> It's a habit worth breaking.
```

### D2. Velocity flood (post 4 of these in 60 seconds from the same account)
Expected: `velocity:4_in_60s` flag after the 4th post.

```
yeah this is a good point
```

### D3. New-account high-karma simulation
This one requires a Reddit account created < 30 days ago with > 100 comment karma. Hard to fake in playtest; document the expected behavior in the demo video instead.

---

## What to capture for the Devpost submission

1. **Screenshot:** mod sees the "Open Triage Queue" menu in the subreddit three-dot menu.
2. **Screenshot:** the dashboard with the analytics header showing real counts (post Group A first so the queue isn't empty).
3. **Screenshot:** one expanded TriageCard with risk pill, per-tier bars, flag chips, and the Gemini reasoning line visible.
4. **Screenshot:** the same dashboard 30 seconds later with one card removed (proves optimistic UI works).
5. **Screenshot:** the mod's profile showing the structured `[FairSift]` mod note after a Remove action.
6. **Screenshot:** the Install Settings page showing the configurable thresholds and Gemini toggle.
7. **Short demo video (60–90s):** mod opens triage queue → reviews one A-group comment → clicks Remove → toast confirms → mod note appears on user → analytics header updates.
