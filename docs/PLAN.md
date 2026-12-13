# Plan

> **Read only the current chunk** (STATUS.md names it), not the whole file.

Asked for on 2026-12-13 (Yaksh): a third Atlas site for business / analytics **case practice**
across industries (e-commerce, logistics, lending, payments, …), starting from a single-file
prototype he was given (reviewed in `docs/brainstorming/prototype-review.md`), with the layout, UX
flow and colours of ML Atlas / SQL Atlas. Design and system layout by Fable 5.2; build by Opus 5.5.

## Working mode

- One chunk per session by default, then `/clear`. When Yaksh says "do as many chunks as you can",
  run consecutive chunks, commit each, verify each, stop at anything that needs his eyes.
- **Model**: Opus 5.5 by default. **Fable 5.2 only where a chunk says so** (design, hostile review).
- Parallel agents where work splits into disjoint files (he prefers speed): one git worktree per
  agent, agents don't commit, the lead merges and re-verifies.
- Every chunk ends with tests green, STATUS.md updated, a commit by explicit paths.
- **Risk-first**: the case model + consistency checks come before any UI, because if generated
  numbers can't express realistic cases, the content approach changes.

## v1 at a glance

| # | Chunk | Model | Needs Yaksh |
|---|---|---|---|
| 0 | Scaffold, review of the prototype, decisions draft ✅ | Opus | name, open questions |
| 1 | Product + design spec (written, awaiting approval) | **Fable** | ✅ approve spec |
| 2 | Case model spike: format, generator, identity checks, 1 case end to end (no UI) | Opus | |
| 3 | App skeleton, theme copied from SQL Atlas, deploy to Pages | Opus | ✅ repo link, enable Pages |
| 4 | Case list + filters (industry, case type, difficulty, status) | Opus | |
| 5 | Case workspace: brief, data-cut budget, slice viewer components | Opus | |
| 6 | Question types + scoring, model answer, self-grade rubric | Opus | |
| 7 | Policy simulator component (POL/PRC cases) | Opus | |
| 8 | Progress store (localStorage), home, progress page | Opus | |
| 9 | Content batch 1: ~15 cases, industries 1–5 (parallel writers) | Opus write | ✅ review |
| 10 | Hostile content review: numbers, realism, gameable questions | **Fable** | ✅ approve fixes |
| 11 | UI critique + fixes (as done for the other Atlases) | **Fable** critique, Opus fixes | ✅ final look |
| 12 | Launch: Resources band on the personal site, sitemap, README | Opus | ✅ go-live |

## Chunk 1: Product + design spec (Fable)

**Goal:** a written spec someone could build from without guessing.
- `docs/PRODUCT.md`: pages (home, case list, case workspace, progress, about), the case flow step
  by step (brief → pick data cuts under a budget → read each cut → answer → see score + model
  answer → self-grade), empty/first-visit states, what is saved.
- `docs/DESIGN.md`: layout grids at 1440/1280/1024 (and phone rules for reading pages), components
  (KPI strip, slice cards, data table, funnel, distribution bars, stat tiles, simulator, rubric
  card), motion, and how the shared Atlas tokens apply. Read SQL Atlas `docs/DESIGN.md`,
  `docs/brainstorming/ui-critique.md` and ML Atlas README *Design system* first.
- `docs/CONTENT.md`: case anatomy (hypotheses, cuts and which hypothesis each discriminates,
  questions, rubric, model answer), question types and how each is scored, writing rules.
- **Done when:** Yaksh approves the three docs; open questions in `decisions.md` resolved.

## Chunk 2: Case model spike (Opus)

**Goal:** prove generated numbers can carry a realistic case and stay consistent.
- Case folder format (`cases/NNNN-slug/`: `case.yaml`, `model.ts`, `brief.md`, `answer.md`).
- Seeded generator → segment tables → computed KPIs, slices, decompositions.
- Identity checks (mix + rate = total, funnels monotone, shares sum to 100, model answer numbers
  match computed ones), run in Vitest and in the build.
- Port the prototype's checkout-drop case to the format with **corrected** numbers.
- **Done when:** `npm run build:cases -- --check` passes and prints the case's computed figures.

Later chunks get their detail when they become current (written at the end of the chunk before).
