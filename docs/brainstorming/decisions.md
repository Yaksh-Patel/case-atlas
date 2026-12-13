# Decisions and open questions

## Decided (2026-12-13, Yaksh)

- A new sibling site in the Atlas family for business / analytics case practice across industries.
- Folder `case-atlas/`, its own git repo; Yaksh creates the GitHub repo and shares the link later.
- **Design and system layout by Fable 5.2; building by Opus 5.5.**
- Follow ML Atlas / SQL Atlas conventions: layout, UX flow, colour scheme, chunked plan, STATUS handoff.

## Proposed by Claude, waiting on Yaksh

1. **Name: "Case Atlas"** (`yaksh-patel.github.io/case-atlas`). Alternatives: Metric Atlas,
   Insight Atlas, Analytics Case Atlas, Product Sense Atlas. Case Atlas is short and says what it is.
2. **Numbers from a seeded model** per case, computed at build time and checked by identities
   (see prototype-review.md §1). Strongly recommended.
3. **Question types**: numeric-with-tolerance, ranking, MCQ with written-to-a-mistake distractors,
   free-text self-graded against a rubric. No auto-graded prose.
4. **Stack**: same as SQL Atlas (SvelteKit + adapter-static, TypeScript, Vitest, Playwright), so
   theme tokens and components can be copied, not reinvented. Storage keys `case-atlas:v1:`.
5. **Desktop-first** like SQL Atlas, but the reading parts (case brief, model answer) should be
   readable on a phone, since cases are often reviewed on the go. *Needs his call.*
6. **SQL mode (later, Phase 2)**: let a "data cut" be a real query against the case's generated
   tables, run in the browser with PGlite (SQL Atlas's engine). Ties the two Atlases together.
7. Cases are original and use fictional companies; no "asked at <company>".
