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
| 1 | Product + design spec ✅ | **Fable** | ✅ approve spec |
| 2 | Case model spike: format, generator, identity checks, 1 case end to end (no UI) ✅ | Opus | |
| 3 | App skeleton, theme copied from SQL Atlas, deploy to Pages ✅ | Opus | ✅ repo link, enable Pages |
| 4 | Case list + filters (industry, case type, difficulty, status) ✅ | Opus | |
| 5 | Case workspace: brief, data-cut budget, slice viewer components ✅ | Opus | |
| 6 | Question types + scoring, model answer, self-grade rubric ✅ | Opus | |
| 7 | Policy simulator component (POL/PRC cases) ✅ | Opus | |
| 8 | Progress store (localStorage), home, progress page ✅ | Opus | |
| 9 | Content batch 1: 15 cases, industries 1–5 (parallel writers) ✅ | Opus write | ✅ review |
| 10 | Hostile content review: numbers, realism, gameable questions ✅ | **Fable** | ✅ approve fixes |
| 11 | UI critique + fixes (as done for the other Atlases) ✅ | **Fable** critique, Opus fixes | ✅ final look |
| 12 | Launch: Resources band on the personal site, sitemap, README ✅ | Opus | ✅ go-live |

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
- **Done 2026-12-13.** Case 0001 regenerated: conversion 14.65 % → 13.88 % (−76 bps) = mix −47 +
  rate −29, exact; 28 Vitest tests including 13 mutation tests proving the validator catches each
  fault class. See STATUS.

## Chunk 3: App skeleton, theme, deploy (Opus)

**Goal:** an empty but real site on GitHub Pages, phone and desktop, in the Atlas theme.
- SvelteKit + adapter-static + TypeScript in this repo (base path `/case-atlas`, trailing slashes,
  prerender all); `npm run build` = `build:cases` then `vite build`; cases JSON loaded from
  `generated/cases/` (decide: copy into `static/` at build, or import per route).
- Copy SQL Atlas `src/lib/styles/` (`tokens.css`, `base.css`, `prose.css`, `tokens.test.ts`) and
  fonts; add the Case Atlas tokens from `DESIGN.md` §1 (type scale, spacing, `--series-*`, `--tap`,
  `--dock-h`, `--bar-h`, durations) and extend the token test.
- Shell: header (Cases · Progress · About, theme toggle with the inline no-flash script, phone menu
  sheet under 600 px), footer, 404, placeholder pages for every route in PRODUCT.md, `/cases/<slug>/`
  prerendered from `index.json` showing the rendered brief only.
- Playwright with the seven projects of `DESIGN.md` §9 and `e2e/layout.spec.ts` (no sideways
  scroll, 44 px targets in touch projects) on every page; axe on 1280 and 390.
- GitHub Actions: build → unit → e2e → deploy to Pages (copy SQL Atlas's workflow, trimmed).
- Pages already enabled with Source: GitHub Actions (Yaksh, 2026-12-13).
- **Done when:** the live URL serves the shell on a phone and a desktop with CI green.

## Chunk 4: Case list + filters (Opus)

**Goal:** `/cases/` as PRODUCT.md → Case list and DESIGN.md §3 / §4 (CaseCard, FilterBar) describe.
- `src/lib/filters.ts` (port SQL Atlas's rule: AND across filters, OR within one; an option's
  count ignores its own filter's picks), URL query ⇄ state, unknown values ignored, last query in
  prefs `listQuery` and restored on a bare `/cases/`; sort (Default, Difficulty, Shortest first,
  Recently worked on, Lowest score first); search over title, id, company, industry, type, skills.
- Components: `CaseCard` (type icon + code, id, title, company · industry, difficulty pill,
  minutes, status footer), `FilterBar`, `MultiSelect` (from SQL Atlas), `BottomSheet` (the shared
  sheet of DESIGN.md §4: drag handle, scrim, ×, Esc, Back closes it, focus trap) used for the
  filters under 1024 with a sticky "Show n cases" button. **Random** prefers not-completed cases.
- Status from `src/lib/progress/status.ts` (read-only, tolerant of bad data) over the keys in
  `progress/types.ts`; first visit shows no status marks.
- Empty state in the EmptyCut voice ("No cases match" + Clear filters).
- **Done when:** unit tests for filters/sort/search/URL; e2e for filtering, counts, URL round
  trip, restore from prefs, empty state, Random, the phone sheet; layout + axe on the filtered and
  sheet-open states in the projects that run them.

## Chunk 5: Case workspace, brief and investigation (Opus, split into 5a + 5b)

**Goal:** steps 1–2 of the case flow (PRODUCT.md → The case flow) in all three layout modes.
- **5a: cut views** in `src/lib/components/views/`: `DataTable` (sticky header and first column,
  metric-group switcher under 600, View as table), `Funnel`, `DistributionBars`, `StatTiles`,
  `TrendChart` (hand-written SVG, readout line, keyboard/touch scrub), `SliceCard` (header, body,
  caption; review mode with takeaway and role chip; "Not opened by you" tag), each with a hidden
  data table, reveal motion and reduced-motion final state; a format helper reusing
  `case-kit/format.ts`. A noindex `/gallery/` page renders every cut of every case in every
  mode (for layout tests now, design review in chunks 9–11).
- **5b: workspace frame**: the 52 px workspace bar (no site header or footer on this route),
  `Stepper`, three panes ≥ 1280, two panes 1024–1279 (Brief / Evidence tabs), stack < 1024 with
  the 48 px bar, `BottomDock` (Brief · Data · Answer) and the primary action bar; `KpiStrip`,
  definitions, the ask; `BudgetMeter`, `CutCard` (two-tap open, 4 s confirm), `CommitBar` (unspent
  warning); the attempt store (`case-atlas:v1:attempt:<slug>`: resume after reload, version
  mismatch restarts with a notice, storage-unavailable banner); `#brief` / `#investigate` /
  `#answer` hashes with history entries; the first-case "How a case works" strip; Answer and
  Review are placeholders until chunk 6. Brief stays prerendered for no-JS readers.
- **Done when:** e2e opens cuts to the budget, commits, reloads and resumes, in every project;
  layout checks on every step in every project; axe at 1280 and 390.

## Chunk 6: Questions, scoring, review (Opus, split 6a + 6b)

**Goal:** steps 3–4 of the case flow, so case 0001 can be played end to end and completed.
- Lead first (small, shared): `ask` and `periods: { before, after }` in `case.yaml` → CaseJson
  (case 0001: "Last week" / "This week"); workspace passes `periods` to SliceCard; the Desk uses
  `ask`; `src/lib/scoring/` computing the total from the attempt (investigation via
  `case-kit/information.ts` and `bestInformation`, answers scaled to 50/65, synthesis 30/35,
  rounded once, tiers); progress completion write (first / best / latest, completions,
  history:<slug> last 5, activity day) as a pure module with tests.
- **6a, Answer step**: `QuestionShell`, `NumericQuestion` (sign toggle, unit suffix, parse via
  `parseNumeric`, number line with bands after Lock in), `RankingQuestion` (drag by handle with
  pointer events + Move up/down buttons + keyboard lift/move/drop with live announcements; FLIP
  "Show model order"), `ChoiceQuestion` (shuffled per attempt via `optionOrder`, mistake lines),
  `VerdictBlock`; exhibits (inline, "Not opened by you"); drafts saved; the Evidence (n) bottom
  sheet on phones (reuse `BottomSheet`); Lock in / Next question in the action bar.
- **6b, Review step**: `SummaryBox`, `ScoreCard` (ring, tier, three part bars, synthesis hatched
  with `--self`, count-up, confetti on a first 85+), `ModelAnswerCard` (`answerHtml`),
  `RubricCard` (Hit / Partly / Missed, completion when all marked), `HypothesisBoard` (matrix ≥600,
  cards under), all cuts in review mode, your answers, `NextActions`; opening a completed case
  shows its latest Review with Retry.
- **Done when:** the full case run of DESIGN §9 passes in every project (numeric, ranking by
  buttons everywhere and by drag at 1280 and 390, choice, score, rubric, reload mid-way, list
  shows the result); layout + axe on every step.

## Chunk 7: Policy simulator + case 0002 (Opus)

**Goal:** POL / PRC cases are playable: the case format, the engine checks, the simulator widget
and one real POL case.
- Case format: a `policy` question type and the model's `policy` export (CONTENT.md §4 Policy, §5
  table row `policy`, §6 POL identity checks): one slider (≤ 31 stops) and up to two toggles; every
  outcome (units and money) at every stop × toggle combination; the objective (net); the current
  policy. Build computes the optimum, the full-credit band (regret ≤ 5 %), and validates the POL
  identities; credit by regret (PRODUCT.md → Scoring; `case-kit/scoring.ts` gets `policyCredit`).
- Case 0002: port the prototype's case 2 (`docs/brainstorming/prototype-cases.md`: refund abuse vs
  buyer trust, marketplace) as a seeded model with regenerated numbers, a fictional company, cuts,
  hypotheses, a simulator question followed by a *why* question, rubric, model answer.
- `PolicySimulator` per DESIGN §4 (slider with value bubble and ± step buttons, toggles, outcome
  tiles in units and money with change vs current, stacked bar of money components, net hidden
  until Lock in; then the net curve draws with the optimum band, current policy and your pick);
  phones: controls in a sticky bottom panel above the dock. Hooks into the chunk 6 Answer step.
- **Done when:** case 0002 builds clean on four seeds; the second "full case run" of DESIGN §9
  (slider by keyboard at 1280, by touch-drag and ± buttons at 390) passes in every project; layout +
  axe on the simulator before and after Lock in.

## Chunk 9: Content batch 1, thirteen new cases (Opus, five parallel writers)

**Goal:** 15 playable cases across industries 1–5 (CONTENT.md §8 "First release"), each built from
a seeded model that holds on hundreds of seeds. Yaksh reviews all 15 before chunk 10.

**Slate** (types 5 RCA / 3 EXP / 3 POL / 2 MET / 2 SIZ; difficulty 5 easy / 7 medium / 3 hard):

| id | Industry | Type | Diff. | Company | Story (one line) |
|---|---|---|---|---|---|
| 0001 | ecommerce | RCA | medium | Brindlemart | ✅ checkout conversion: Android campaign mix + 3-D Secure regression |
| 0002 | ecommerce | POL | medium | Brindlemart | ✅ refund claim hold rule |
| 0003 | ecommerce | EXP | hard | Brindlemart | promoted-listing reserve price test, listing-level split: auction interference inflates the lift (prototype case 3) |
| 0004 | logistics | RCA | medium | Fernhollow Parcel | on-time rate fell: volume mix toward a slow zone + a real problem at one depot |
| 0005 | logistics | MET | easy | Fernhollow Parcel | stops per hour rose while first-attempt delivery fell: pick the north star and the guardrail |
| 0006 | logistics | SIZ | easy | Fernhollow Parcel | size yearly parcel-locker pickups for a new city (households route vs pilot throughput route) |
| 0007 | lending | RCA | hard | Brackwater Lending | early delinquency rose on new loans: channel mix (Simpson's) + one real underwriting change |
| 0008 | lending | POL | medium | Brackwater Lending | set the approval score cut-off, with two carve-out toggles |
| 0009 | lending | MET | medium | Brackwater Lending | approval rate and volume look great while risk-adjusted margin falls: design the growth metric |
| 0010 | payments | RCA | medium | Corvelle | authorisation rate fell: cross-border mix + one issuer declining after a routing change |
| 0011 | payments | POL | easy | Corvelle | fraud-block threshold on a model score, with a step-up toggle |
| 0012 | payments | EXP | easy | Corvelle | checkout test with a sample-ratio mismatch: the readout can't be trusted |
| 0013 | ride-food | RCA | easy | Hustlebee | food order cancellations rose in one city: one cause, plainly flat rule-outs |
| 0014 | ride-food | EXP | hard | Hustlebee | switchback test of order batching: carry-over between blocks and a peak-hour guardrail |
| 0015 | ride-food | SIZ | medium | Hustlebee | size weekly food-delivery orders for a launch city (population route vs restaurant route) |

**Steps**
1. **Lead, engine:** typed exports and validator checks for EXP, MET and SIZ (CONTENT.md §6 "By
   type"): `experiments` (arm counts, SRM, lift / interval / p recomputed from counts by
   `stats.ts`, `significant` agrees with p, segments and daily series sum to the totals, linked
   facts equal the computed values), `metrics` (every parent = its children combined, the goal is
   the root, every `bad` candidate has a computed scenario where it improves while the goal worsens),
   `sizing` (route = Σ Π factors, a top-down and a bottom-up route within ×1.5, the answer between
   them and inside every sanity bound, a factor-tolerance numeric question asks for it). Mutation
   tests for each (`tests/typechecks.test.ts`). `npm run probe:cases` builds each case on 300 seeds
   and groups the failures.
2. **Lead:** house-style notes `cases/_industries/<slug>.md` for the five industries (vocabulary,
   metric ranges, companies, what to avoid), so each industry reads as one world.
3. **Writers:** one agent per industry, in the main checkout (each writes only its own case
   folders, so nothing to merge). MET and SIZ cases keep cuts (facts you can buy): the workspace
   has no no-cuts flow yet (Investigate needs a cut opened to commit).
4. **Every case passes** `npm run build:cases` on its four seeds **and** `npm run probe:cases` on
   300 consecutive seeds with zero failures. The lead also brings 0001 (31 of 300 failed: q1's
   rate-effect method lands in half credit) and 0002 (1 of 300) to zero.
5. **Lead, merge and verify:** full build, unit tests, `npm run check`, e2e (gallery renders every
   cut of every case), read every brief and answer once for voice and the non-negotiables.
6. Push; Yaksh reviews all 15. His notes feed chunk 10 (the hostile review).

**Done when:** 15 cases build clean, probe clean on 300 seeds each, all suites green, pushed.

Later chunks get their detail when they become current (written at the end of the chunk before).
