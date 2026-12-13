# Status

## Start here (handoff written 2026-12-13)

**Chunks 1 and 2 done.** **Next: chunk 3, app skeleton + theme + deploy to Pages (Opus 5.5)**
(PLAN → Chunk 3). **GitHub Pages is already enabled** (Source: GitHub Actions, Yaksh,
2026-12-13), so the workflow can deploy on its first push.

Commands: `npm run build:cases -- --check` (builds and validates every case, prints its figures),
`npm test` (Vitest), `npm run typecheck`.

GitHub: `git@github.com:Yaksh-Patel/case-atlas.git` (origin, `main`).

## Done

### Chunk 2: case model spike (2026-12-13)
- Yaksh accepted all six chunk-1 defaults, incl. **partial cuts don't stack** (resolution = the
  strongest single opened cut); PRODUCT.md and CONTENT.md updated.
- `src/lib/case-kit/`: seeded noise with common random numbers (draws capped ±2.5 sd), display
  formats + largest-remainder shares, the mix/rate decomposition, information + brute-force budget
  analysis, question credit, placeholders + numeral lint, the generic validator, the case builder.
- `tools/build-cases.ts`: validates each case on its seed and seed + 1000/2000/3000, checks the
  rebuild is identical, writes `generated/cases/` (gitignored). `cases/_taxonomy.yaml` added.
- Case 0001 ported with regenerated numbers: conversion 14.65 % → 13.88 % (−76 bps) = mix −47 (62 %)
  + rate −29, exact; regression costs 3,087 orders ($463K GMV); pausing the campaign would lose
  8,997. 14 signals back every evidence claim. Tuning lessons are in CONTENT.md §3 (test signals on
  hundreds of seeds; compare relative drops across segments with different base rates).
- Tests: 28 (engine units + every case on 4 seeds + 13 mutations proving the validator catches
  each fault class). Typecheck clean.
- "Brindlemart" searched: no such company; kept.

### Chunk 1: product + design spec (2026-12-13, Fable 5.2 writer, Opus review)
- Yaksh decided: name **Case Atlas**; **mobile and desktop, every page and the whole flow** (replaces
  "desktop-first with phone-readable reading pages"); other proposals accepted (decisions.md).
- Spec highlights: flow Brief → Investigate → Answer → Review; score /100 = investigation 20 (by
  information over the best in-budget set, brute-forced at build) + checked answers 50 + self-graded
  synthesis 30; workspace three panes ≥1280, two at 1024, stack with a Brief · Data · Answer bottom
  dock under 1024; seven Playwright viewports (1440 → 360 + phone landscape) asserting no sideways
  scroll and 44 px targets; one cell table per case with every cut a roll-up; fixed mix/rate
  convention (mix = ΣΔshare × old rate, rate = Σ new share × Δrate).
- Review fix: the worked example's evidence matrix claimed best = 11 but {1, 2, 6, 7} reached 12
  (partial cuts stacking). Matrix corrected and brute-force checked; the stacking rule itself is
  open question 6 (recommend: don't stack).
- Out of v1 per spec: FCT cases, a metric-tree widget, reseeded variants, hints/notes/bookmarks.

### Chunk 0: scaffold (2026-12-13)
- Folder + `git init` on `main`; CLAUDE.md, STATUS.md, docs/PLAN.md, docs/brainstorming/.
- Reviewed the prototype he was given (not committed: real company name, public repo). Kept: the
  data-cut budget, rule-out slices, three-part synthesis, the policy simulator, model answers.
  Changed: numbers must come from a seeded model (the prototype's case 1 doesn't reconcile: blends
  to 13.84 % not 13.66 %, mix effect −0.17 pp not the −0.35 pp its answer key rewards), better
  question types, content as data, the Atlas theme, fictional companies.
