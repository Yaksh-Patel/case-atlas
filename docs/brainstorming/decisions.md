# Decisions and open questions

## Decided (2026-12-13, Yaksh)

- A new sibling site in the Atlas family for business / analytics case practice across industries.
- Folder `case-atlas/`, its own git repo; Yaksh creates the GitHub repo and shares the link later.
- **Design and system layout by Fable 5.2; building by Opus 5.5.**
- Follow ML Atlas / SQL Atlas conventions: layout, UX flow, colour scheme, chunked plan, STATUS handoff.

## Decided (2026-12-13, Yaksh: "Name: Case Atlas; go ahead with chunk 1. also make it mobile and desktop both compatible")

- **Name: Case Atlas**, at `yaksh-patel.github.io/case-atlas`.
- **Mobile and desktop both, every page.** Not desktop-first with phone-readable reading pages:
  the whole flow (case list, workspace, data cuts, answering, simulator, progress) must work on a
  phone as well as on desktop. This differs from SQL Atlas (desktop only), so layouts are not a
  straight copy.
- Proposals 2, 3, 4 and 7 below accepted as defaults ("go ahead"). 6 (SQL mode) stays Phase 2.

## Proposed by Claude (2026-12-13); resolved above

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

## Decided (chunk 1 spec, 2026-12-13): Yaksh, "go ahead with defaults"

All six defaults at the end of `docs/PRODUCT.md` (*Decided questions*): simulator hides the net
until Lock in; exhibits shown even if unopened; feedback per question; self-graded 30 points count
in the score; one seed in v1; partial cuts don't stack. "Brindlemart" searched 2026-12-13: no
company of that name (nearest: Brindle Group, an Australian supermarket operator); kept.
