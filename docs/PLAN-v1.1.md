# Plan v1.1: experiments in depth, pricing, capacity

> Drafted 2026-12-22. **Slate approved by Yaksh 2026-12-22, unchanged. Built 2026-12-22 (chunks 13–17).** Handoff log:
> `STATUS-v1.1.md`. Read only the current chunk. v1's open chunks (10 hostile review, 11 UI critique,
> 12 launch) stay in `PLAN.md`. Chunk numbers continue from there.

**Goal:** cover the analytics skills the first 15 cases don't, and open the Pricing (PRC) type, which
has no case yet.

**Rules that matter most here** (CLAUDE.md non-negotiables 1 and 2): only the *skill* comes from
outside. Company, story, numbers and wording are our own; every number is computed from a seeded
model; no real company names and no source notes in the repo.

## Coverage check (2026-12-22, against `cases/`)

| Skill | Today | New |
|---|---|---|
| Mix against rate, Simpson's paradox, weighted averages | covered: 0001, 0004, 0007, 0010 | none |
| Threshold from asymmetric costs, break-even rate | covered: 0002, 0008, 0011 | none |
| Abuse rules with carve-outs for good customers | covered: 0002 | none |
| Goal metric, input metrics, guardrails | covered: 0005, 0009 | none |
| Sample ratio, novelty, interference | covered: 0003, 0012, 0014 | none |
| Sample size, power, how long to run | missing | 0016 |
| Peeking and stopping early | missing | 0017 |
| Segment effects, interaction, many comparisons | missing | 0018 |
| Variance reduction with pre-period data | missing | 0019 |
| Difference-in-differences, parallel trends | missing | 0020 |
| Promotion return: pull-forward, cannibalisation, new customers | missing (0003 has cannibalised clicks only) | 0021 |
| Fee change with a volume response; who is at risk of leaving | missing | 0022 |
| Discount break-even, attach rate | missing | 0023 |
| Ranking by a score under a fixed capacity | missing (0002, 0008 and 0011 have no capacity) | 0024 |
| Judging a paid programme on short and long horizons | partial: 0003 | 0025 |

## The slate (10 cases: 5 EXP / 3 PRC / 1 POL / 1 MET; 2 easy, 5 medium, 3 hard)

| id | Industry | Type | Diff. | Story (one line) | Skill and trap |
|---|---|---|---|---|---|
| 0016 | saas | EXP | easy | Plan a trial-onboarding test before the quarter ends | Baseline, effect size, traffic and split set the length. Trap: a 90/10 split "to be safe" takes far longer than 50/50 |
| 0017 | ride-food | EXP | medium | A pickup-screen test looks won on day four | Daily looks inflate false positives; planned looks with a stricter bar. Trap: "just wait" isn't a stopping rule |
| 0018 | saas | EXP | hard | A flat pricing-page test "works" for one of twelve plan segments | Test the interaction, correct for twelve looks. Trap: significant in A and not in B isn't a difference between A and B |
| 0019 | logistics | EXP | hard | A route-planner test is too noisy to call | Adjusting each courier by their own pre-period narrows the interval. Trap: adjusting on something the treatment changed |
| 0020 | retail | EXP | hard | Self-checkout opened in one region only | Difference-in-differences; one of two comparison regions was already drifting. Trap: picking the comparison by size, not by pre-trend |
| 0021 | retail | PRC | medium | Was the supplier-funded multi-buy worth repeating? | Baseline with seasonality, pull-forward, cannibalised lines, new shoppers' later value, split funding. Trap: counting all promo sales as extra |
| 0022 | ride-food | PRC | medium | End the old commission deals, for which restaurants? | Fee × volume with a response; risk by size, local share and substitutes. Trap: one average response for every restaurant |
| 0023 | saas | PRC | easy | A discount on the add-on | Break-even volume from margin, then attach rate × margin. Trap: margin % held constant after a price cut |
| 0024 | saas | POL | medium | Sales can call one lead in ten | Rank by expected value, not probability alone; capacity sets the cut, not 0.5. Trap: lowering the threshold past what the team can call |
| 0025 | ads | MET | medium | Is the self-serve ads programme healthy? | Early signals (adoption, revenue) against slow ones (organic results, advertiser return, repeat spend). Trap: ad revenue as the only goal |

0022 also carries one question on share arithmetic (a segment grows and gains share while the total
falls), so weighted reasoning gets a pricing setting without a case of its own.

After it: **25 cases**, 8 EXP / 5 RCA / 4 POL / 3 PRC / 3 MET / 2 SIZ, across eight industries.

## Chunks

### Chunk 13: Approve the slate · ✅ DONE 2026-12-22 (all ten, no changes)
- Order decided: this batch is built **before** v1's chunk 10, so the hostile review covers all 25
  cases once.

### Chunk 14: Engine support · lead, before any writer starts · ✅ DONE 2026-12-22
- `case-kit/stats.ts` + `typechecks.ts`: sample size and duration from baseline, effect, alpha, power
  and split; false-positive rate under repeated looks (seeded simulation) and a planned-looks bar;
  interaction test and a multiple-comparison correction; pre-period adjustment, where the variance
  cut must match the computed correlation; difference-in-differences with a pre-trend check.
- **PRC identity checks**: `CONTENT.md` §6 lists them, but `typechecks.ts` has no PRC check yet.
- **Capacity on the simulator** (0024): the POL rule wants an interior optimum, while a binding
  capacity puts it at the limit. Decide the rule, write it in `CONTENT.md`, then code it.
- Mutation tests for each check, as in `tests/typechecks.test.ts`.
- Three new industry notes in `cases/_industries/` (saas, retail, ads), with fictional company names
  searched first.
- **Risk:** 0016 and 0017 may need views the gallery doesn't have (duration against effect size, a
  p-value by day). Try `TrendChart` first; a new view needs all seven viewports.
- **Done when:** checks and tests are green and one throwaway model per new check builds clean.

### Chunk 15: Write the cases · parallel writers · ✅ DONE 2026-12-22
- Up to five writers in the main checkout, disjoint folders, no git. Split by industry so each world
  has one owner: A = 0016 + 0018, B = 0023 + 0024 (after A fixes the saas company note),
  C = 0020 + 0021, D = 0017 + 0022, E = 0019 + 0025.
- Every case passes `build:cases -- --check` and **`probe:cases` on 300 seeds with zero failures**.

### Chunk 16: Merge, verify, ship · lead · ✅ DONE 2026-12-22
- Read every brief and answer for voice and the non-negotiables. Full build, unit, check, e2e.
  Click-heavy tests stay on `/gallery/<slug>/`, never the full gallery page.
- One push, STATUS updated, then Yaksh reviews.

### Chunk 17: Quick-maths drills · approved by Yaksh 2026-12-22 · after chunk 16 · ✅ DONE 2026-12-22
- A new page of one-question exercises: break-even volume, attach rate, fee change with a volume
  response, weighted averages, share against total growth, mix shift, expected value.
- Write the format first (PRODUCT.md, DESIGN.md, CONTENT.md): seeded numbers so a drill can be
  repeated with new values, typed answer, worked solution, progress under `case-atlas:v1:`.
- Same content rules as cases: original wording and numbers, every figure computed. Phone and
  desktop both.
- **Done when:** the page passes layout, axe and e2e in every project and each drill probes clean.

## Not in this batch
- Model-choice theory, dashboard-tool questions and probability puzzles: not cases.
