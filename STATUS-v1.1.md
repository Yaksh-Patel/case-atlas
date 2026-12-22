# Status: v1.1 (experiments in depth, pricing, capacity, drills)

> Covers v1.1 only. `STATUS.md` stays the log for v1. Plan: `docs/PLAN-v1.1.md`.

## Start here (2026-12-22)

**v1.1 is built and pushed.** 25 cases, a drills page, and v1's chunk 10 (hostile review) over all 25.
v1's chunk 11 (UI critique) followed the same day; see `STATUS.md`.

| Chunk | What | State |
|---|---|---|
| 13 | Approve the ten cases and the order | ✅ 2026-12-22 |
| 14 | Engine: experiment, pricing and capacity checks; three industry notes | ✅ 2026-12-22 |
| 15 | Ten cases, 0016–0025 | ✅ 2026-12-22 |
| 16 | Merge, verify, ship | ✅ 2026-12-22 |
| 17 | Quick-maths drills | ✅ 2026-12-22 |

## Done

- **Engine:** `case-kit/design.ts` + `designchecks.ts` (sample size, repeated looks, interaction and
  multiple comparisons, pre-period adjustment, difference in differences), PRC identity checks, a
  capacity rule for the simulator. Rules are in CONTENT.md; mutation tests in `tests/design.test.ts`.
- **Cases:** 0016 trial test plan · 0017 early win · 0018 segments · 0019 noisy test · 0020 one-region
  test · 0021 multi-buy · 0022 old commission deals · 0023 add-on discount · 0024 call list · 0025 ads
  programme health. Companies added (searched): Tarnbeck, Hethersedge Stores, Larkstile.
- **Drills:** `/drills/`, `src/lib/drills/`, seven skills with two situations each, seeded, worked
  solutions, tallies per skill in the export and transfer link. CONTENT.md §10.
- **Hostile review (v1 chunk 10):** all 15 live cases revised, versions bumped, slugs unchanged. An
  unfinished attempt at an older version restarts; a finished one is marked "earlier version".
  Real errors fixed in 0002 (a false option), 0006 (a cut couldn't show the effect), 0008 (funded
  loans set against approvals), 0011 (friendly fraud; blocked payments counted as chargebacks) and
  0013 (accepted jobs contradicted the story).
- **Site:** trend charts put long period names on two rows; simulator axis labels no longer collide;
  the money format shows billions.
- **Checks:** 436 unit tests, 0 type errors, every case clean on 300 seeds, full e2e in 7 viewports.

## Judgment calls for Yaksh

- The simulator shows each component's money before Lock in, so a solver could add up the net.
  PRODUCT.md says so on purpose; the reviewer disagreed. Left as is.
- 0008 drops the "Loans funded" step. 0012's KPIs are now average payment and payments retried.
  0013's boost cut is $1.00, with $22 lost per cancelled order. 0014's carry-over is about 13%, and
  the case is retitled.
- 0022's best answer is 23% with weak-area chains left on the old rate. Its trial noise is per order,
  not per restaurant.
- 0023 is easy but has four questions (the guide says three).
- Drills: "Close" counts as answered, not right. On import, the side with more answers wins per skill.
