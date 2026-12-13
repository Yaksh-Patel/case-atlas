# Status

## Start here (handoff written 2026-12-13)

**Chunk 1 written, waiting on Yaksh's approval** (product + design spec, Fable 5.2):
`docs/PRODUCT.md`, `docs/DESIGN.md`, `docs/CONTENT.md`. Six open questions end PRODUCT.md, each with
a default; chunk 2 starts with the defaults if he says "go ahead". **Next: chunk 2, case model spike
(Opus 5.5)** (PLAN → Chunk 2).

GitHub: `git@github.com:Yaksh-Patel/case-atlas.git` (origin, `main`). Pages not enabled yet (chunk 3).

## Done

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
