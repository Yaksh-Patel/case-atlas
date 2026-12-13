# Review of the starting prototype (2026-12-13)

Yaksh shared a single-file HTML prototype he had been given for interview prep: a "case workbench"
with three marketplace cases (checkout conversion drop, return-claim abuse, promoted-listing
cannibalization). The file itself is **not** in this repo: it was framed around a real company's
name and an interview round, and this repo is public (see CLAUDE.md non-negotiables). This note
keeps what is worth keeping.

## What the prototype gets right (keep)

- **A query budget.** You get 4 "data cuts" out of 6–7 before you must commit to a diagnosis. That
  is the real interview skill: choosing the highest-signal cut, not reading every table.
- **Rule-out slices.** Some cuts are deliberately null (seasonality flat, seller supply flat).
  Spending a token on them is a lesson, not a bug.
- **Three-part synthesis**: statistical explanation, genuine root cause, recommended action.
- **A policy simulator** (case 2): a threshold slider with live trade-offs (fraud prevented vs.
  good-customer churn vs. chargebacks). This is the most distinctive idea in the file.
- **A model answer** written as a 30-second spoken summary.
- Case types worth having: metric diagnosis (mix shift vs. real regression), cost-sensitive
  threshold tuning, and experiment design under interference (SUTVA, cannibalization).

## What to do differently

1. **The numbers don't reconcile.** Checked 2026-12-13 for case 1:
   - stated platform shares × stated CVRs blend to **13.84 %**, not the headline 13.66 %;
   - per-platform session growth (+1.2 / +3.5 / +38 %) implies **+14.4 %** total, not +12.0 %;
   - with its own shares and rates, the mix effect is **−0.17 pp** and the within-platform effect
     −0.19 pp. The rubric rewards "~65 % of the drop is mix shift"; its own data says about a
     third, and the two effects don't sum to the headline −0.54 pp;
   - the funnel's payment-auth step drops 4.1 pp but completed orders drop only 0.54 pp.

   A practice site that teaches decomposition cannot have decompositions that don't add up.
   **Fix: every case's numbers come from a seeded generative model** (segments, rates, volumes,
   injected effects), and every slice, KPI and model answer is *computed* from it at build time.
   A check script asserts the identities (mix + rate = total, funnel monotone, shares sum to 100).
   This is the SQL Atlas lesson again: content is verified by the build, not by eye.

2. **The multiple choice gives itself away.** The right option is always the long, specific one;
   the distractors are strawmen ("launch a sitewide coupon"). Better question types:
   - **numeric answers with tolerance** ("how many pp of the drop is mix shift?"), gradeable and
     the actual skill;
   - **ranking** (order these five cuts by expected information);
   - MCQ only with plausible distractors of equal length, written to a known mistake each;
   - **free-text synthesis** scored by the reader against a rubric checklist (self-grade), shown
     beside the model answer. No pretend auto-grading of prose.

3. **Scoring rewards the "correct" slices by name**, not by information. Score slicing by whether
   the chosen cuts could have separated the hypotheses (each case lists its hypotheses and which
   cut discriminates between them).

4. **Content is HTML strings inside JS.** It should be data (one folder per case: YAML/MD + the
   model), rendered by a small set of components (table, funnel, stat tiles, distribution bars,
   simulator), so 50+ cases stay consistent and themable.

5. **Look and feel**: Tailwind CDN, indigo gradients, emoji-free but generic dark dashboard. Ours
   uses the shared Atlas theme (tokens copied from the personal site / ML Atlas / SQL Atlas).

6. **No real company names**, no "asked at X", no interview-round framing. Fictional companies
   per industry (a marketplace, a lender, a courier network…), described generically.
