# Status

## Start here (handoff written 2026-12-23)

**v1 and v1.1 are launched.** All chunks in `docs/PLAN.md` and `docs/PLAN-v1.1.md` are done. Next work
comes from Yaksh's review notes.

**Prompt for the next session:**
> Read STATUS.md. Here are my review notes on Case Atlas: … Fix them, then push once.

**After pushing, look at the CI result once it finishes**: a red run skips the deploy, so the live site
silently stays on the old version (it did on 176f5b8).

Commands: `npm run dev` (builds cases, then Vite), `npm run build` (cases + site),
`npm run build:cases -- --check` (validates every case, prints its figures), `npm test` (Vitest),
`npm run check` (svelte-check; `typecheck` is an alias), `npm run test:e2e` (Playwright, 7
projects; WebKit needs `npx playwright install webkit` once; `E2E_PORT` picks the port),
`npm run probe:cases [-- --case <id> --from <seed> --count <n>]` (each case on 300 seeds; run
before shipping any case or model change).

GitHub: `git@github.com:Yaksh-Patel/case-atlas.git` (origin, `main`).

## Done

### Chunk 12: launch (2026-12-23, Yaksh's go-live)
- `tools/build-seo.ts` (part of `build:site`) writes `static/sitemap.xml` and one preview card per case
  plus `og/site.png` (all gitignored); `PageMeta` carries the image tags. `e2e/seo.spec.ts` checks them.
- README, LICENSE (MIT) and LICENSE-CONTENT (CC BY 4.0). The sitemap is listed in the personal site's
  root `robots.txt`; its Resources page already links here.
- **CI:** 176f5b8 failed because one test walked every table in 25 cases and timed out on WebKit. It is
  now one test per case, and the e2e job runs in four shards. Never write a test that loops over all
  cases: make one test per case.

### Chunk 11: UI critique and fixes (2026-12-22, Fable critique, three Opus agents, lead merged)
- Critique and decisions: `docs/brainstorming/ui-critique.md` (19 findings, all built; Yaksh approved
  items a, b, d, f and g).
- **Workspace:** the brief fills the centre at ≥ 1280 until Start; "Hide case file" folds it to a rail
  (pref `fileFolded`); an exhibit already opened is folded beside its question; Notes folded on a
  first visit; a link to the unopened cuts in the budget bar; one bottom bar on landscape phones.
- **Simulator:** outcomes above sticky controls at every width; Lock in scrolls to net, verdict, "You
  captured N% of the available gain" (`gainText`) and the curve, whose axis stops at
  best − 4 × (best − today). Contract: the workspace adds `revealed` to `[data-policy-reveal]`.
- **Review:** the rubric's sticky line carries the live total and tier, then the completion strip.
- **Tables:** four densities before any switcher; the switcher only in containers under 480 px.
- **Pages:** one-line case toolbar, a line on home saying what a case is, full-width activity
  calendar, drills money as "$0.90".
- **Known limits:** at 1280 with the case file open, 0001's platform table still uses the switcher.
  On landscape phones the simulator's slider and outcomes don't fit on one screen. 0005 league,
  0007 cross and 0010 region still scroll sideways at 1440 (with a fade).

### 2026-12-18: workspace notes (Yaksh's ask, no chunk)

- A plain notes box per case (`src/lib/notes.ts` store, `notes.svelte.ts` live session,
  `workspace/NotesField.svelte`). ≥ 1280: its own card under the case file (`.left` is now a
  subgrid over columns 1–2); 1024–1279: the foot of the left column under either tab; < 1024: the
  bar's Notes button opens the bottom sheet. Key `notes:<slug>`, 4,000 chars, kept by Restart,
  cleared by Reset this case and Start over (backed up first). Not exported, not graded. The fold
  is the `notesFolded` pref. PRODUCT.md → *Workspace notes*. Highlighting was offered and declined.
- Tests: notes.test.ts, reset/start-over unit cases, workspace.spec "notes are kept…" and "panes
  leave room for the notes card", axe scans with notes open (1280 and 390).
- **CI red on 2bb0a12**: phone-390 (Linux WebKit) timed out in views.spec "View as table swaps the
  chart" on the 15-case /gallery/ (same cause as 9786b81: the page grows with every case). Fix:
  each case now has its own gallery page, `/gallery/<slug>/` (`views/GalleryCase.svelte`); the
  click tests and the per-case axe scans load those, and only the layout check loads the full page.


### Chunk 9: content batch 1, 13 new cases (2026-12-13, five parallel writers, lead merged)
- **Engine (lead)**: `case-kit/typechecks.ts` checks EXP (`experiments`: arm units = enrolled,
  SRM, lift / CI / z / p recomputed from counts by `stats.ts` `compareArms`, `significant` agrees
  with p, segments and daily rows sum to totals, linked facts equal computed values), MET
  (`metrics`: parent = children combined in every period, goal is the root, each `bad` candidate
  has a scenario where it improves while the goal worsens) and SIZ (`sizing`: route = Σ Π factors,
  top-down and bottom-up within ×1.5, answer between them and inside every bound, a factor-tolerance
  question asks for it). Mutation tests in `tests/typechecks.test.ts`. `tools/probe-cases.ts`
  (groups failures across 300 seeds); both tools now filter by folder before importing a model.
- **House style**: `cases/_industries/<slug>.md` for the five industries. Companies (searched):
  Brindlemart, Fernhollow Parcel, Brackwater Lending, Corvelle, Hustlebee (Kilnworth and Tessellpay
  dropped: too close to Kenilworth Finance and TessPay).
- **Cases** (slate in PLAN chunk 9): 0003 EXP hard promoted-listing interference · 0004 RCA on-time
  (zone mix + Eastern sort plan) · 0005 MET stops-per-hour gaming · 0006 SIZ lockers · 0007 RCA hard
  delinquency (band mix via comparison sites + payslip waiver) · 0008 POL approval cut-off (650 +
  thin-file review) · 0009 MET growth metric (RAM) · 0010 RCA auth rate (cross-border mix + Issuer C
  routing) · 0011 POL fraud block (70 + step-up) · 0012 EXP SRM · 0013 RCA cancellations (lunch
  boost cut) · 0014 EXP hard switchback carry-over + rush guardrail · 0015 SIZ launch-city orders.
  MET and SIZ keep cuts ("facts you can buy"): the workspace has no no-cuts flow yet.
- **Seeds**: every case probes clean on 300 seeds from its own seed (lead run) and on 1000–1299
  (writers). **0001 and 0002 were not**: 0001 failed 31/300 (q1's rate-effect landed in half
  credit when mix ≈ rate): campaign lift 1.35 → 1.5, two partial-cut signal margins loosened
  (1.2 → 1.08, 1.3 → 1.2), the answer's typed "about half" became a fact; now version 2 (mix
  −64 bps of −95, regression 3,433 orders). 0002 failed 1/300 ("other categories flat" wasn't
  true in the model): the thin-listing drift in other categories removed; version 2 (headline
  figures move by < 0.5%). Both clean on 1,200 seeds.
- **Tests**: e2e counts now come from `generated/cases/index.json` and the site's own search
  matcher; the all-completed fixture completes every case; 0001's version is read from its JSON.
- **Site fixes from the e2e run**: the gallery repeated cut ids across cases (`#cut-funnel` ×3,
  a duplicate-id fault): every card id is now prefixed `c<id>-`. Home's "Start with" now offers
  **0005** (the rule is "easiest difficulty left, then lowest number", and 0001 is medium); say if
  a first visit should start at 0001 instead. The longer gallery also exposed a latent SliceCard bug: a
  prerendered card whose unfold ended before hydration kept `unfolding` (clipped) for good; it now
  checks for a running animation after mount.
- **CI red on 9786b81**: only "the gallery passes axe" on phone-390 (Linux WebKit) timed out at
  30 s; no violations. The whole-page scan of the 15-case gallery was too slow there, so 84c829e
  scans the page chrome and each case's section as separate tests. Deploy was skipped on 9786b81.
- **Atlas series footer** (Yaksh asked, 2026-12-13): `AtlasSeries.svelte` in the footer links ML Atlas
  and SQL Atlas, marks Case Atlas as "You are here" and links the personal site's /resources/. The
  same block (order, names, steps, one-liners) is in SQL Atlas's footer and ML Atlas's home page:
  change all three together. e2e: shell.spec "the footer links the other two Atlases".
- **For Yaksh's review / chunk 10** (writers' own doubts, condensed): 0014's brief all but names
  the carry-over (dispatch note); 0003's corrected effect is only in the answer (q2 asks the
  half-exposure market change); 0005's ranking is by relative change, not metric fitness; 0006's
  bottom-up route agrees with top-down partly by construction; 0007 needs ~108k loans a quarter
  and its "new-rates" acceptance widens q1 to ±8 bps; 0008/0009 approval rates sit at the top of
  the house range and 0008's counter-offer toggle always loses by design; 0010's merchant volume
  nearly triples in a week; 0012 is deliberately unsubtle (p ≈ 1e-203); several flat signals over
  summed cells use k = 5 or a capped-draw bound (consider moving that rule into `stats.ts`).
- **Engine gaps the writers worked around**: no two-decimal or cents format (text facts or `idx1`),
  no p-value format (text facts like "below one in a million"), tiles and trends always print the
  case's period labels (EXP arms / SIZ cities use tables or bars), `Displayed` can't read tiles,
  the daily-series check assumes days partition the units (wrong for per-listing means), the
  experiment export isn't shipped to the site JSON.

### Chunk 7: policy simulator + case 0002 (2026-12-13, one agent, lead merged)
- **Engine**: `src/lib/case-kit/policy.ts`. A POL model exports `policy.q3` with up to 31
  ascending stops (held at or above), 0–2 toggles (a combination is a bitmask), and per
  combination × stop: TP/FP/TN/FN, precision, recall, gain/cost components, net. `build.ts` ships
  stops, outcomes, today's policy, the optimum and the full-credit band per combination.
  `policyCredit`: regret = (best − yours) ÷ (best − today); 1 at ≤5%, linear to 0 at 50%. All
  POL validator checks have mutation tests (`tests/cases.test.ts`).
- **Case 0002** `refund-claim-hold-rule` (Brindlemart again, seed 2207; seeds 1000–1299 all
  validate): claims +28.6% vs orders +3.1%, driven by a linked-account ring and thin listings.
  Optimum: hold ≥52, fast-track on, gate kept, $517K/mo vs today (70, no toggles) $289K. Band
  50/52/54. q4 = break-even precision 33.2%.
- **UI**: `components/questions/PolicySimulator.svelte` (slider with keys, bubble, ±44 px buttons,
  switch toggles, 4 tweening outcome tiles vs today; net + curve revealed only after Lock in;
  curve in ChartFrame with View as table; sticky controls on phones taller than 600 px).
  Wired through VerdictBlock (`keyLabel`/`keyProse`), YourAnswers (You / Key / Today) and score.
- **Tests**: `e2e/case-flow-policy.spec.ts` (full run per project, optimum = 12.5/12.5, today's
  rule = 0, reduced motion, axe light/dark); one-case assumptions in other specs updated;
  `dockFaults` measures only the visible part of each element. 295 unit, e2e 502 passed.
- **Lead**: fixed the CI red (phone-390 axe on the dock: the current tab could render
  aria-disabled for a frame on Linux WebKit; now `reached` includes the current tab and colour
  keys off `aria-current`).
- **Yaksh, 2026-12-13**: keep Brindlemart for 0002; "Close 9.9 of 12.5 points" wording is fine.
  Still open: on phones the sticky simulator panel + action bar + dock cover ~45% of an 844 px
  screen before Lock in (fold into chunk 11's UI critique unless he raises it sooner).
- **Flake seen once**: `layout holds: 404` on touch projects under a 4-worker full run (page
  rendered without CSS); passed on two reruns. Watch for it.

### Chunks 6 and 8: answer + review, progress + home (2026-12-13, two parallel agents, lead merged)
- **Lead prep**: `ask` (extracted from the brief at build; the validator fails a brief without
  "**The ask:**"), `periods` labels per case (0001: Last week / This week),
  `src/lib/scoring/score.ts` (parts, shares 20/50/30 or –/65/35, total rounded once, tiers),
  `src/lib/progress/complete.ts` (first/best/latest, history ≤ 5, activity, attempt removed).
- **Chunk 6** (`src/lib/questions/`, `components/questions/`, `components/review/`): numeric (sign
  toggle, number line), choice (shuffled per attempt, mistake lines), ranking (drag by handle,
  up/down buttons, keyboard lift/move/drop, FLIP model order), Evidence sheet on phones; Review:
  summary, score card (ring, count-up, hatched synthesis, confetti on a first 85+), model answer,
  rubric (completion on the last mark; later edits revise the stored result), hypothesis board,
  debrief cuts, your answers, next actions; a completed case reopens read-only with Retry.
  Deviations: the last Lock in moves the attempt to Review; Retry goes straight to Investigate;
  verdicts show points (12.5 a question); wrong-method labels on numeric questions not shown yet;
  the 2×2 choice grid needs ≥ 560 px so it never shows in the Desk. Ring / count-up / confetti
  exist twice (review/ and components/) to avoid merge conflicts: consolidate in chunk 11.
- **Chunk 8** (`src/lib/progress/store.ts`, `stats.ts`, `transfer.ts`, `local.ts`; Ring,
  ActivityCalendar, CountUp, TypeTile, ProgressSummary, PartBars, GroupRows, AttemptList,
  StorageBanner): home (Continue / Start with / Up next / All done, progress card, type tiles,
  industry chips) and progress (summary, part bars, groups, calendar + streaks, recent attempts,
  export / import / transfer link / start over). Merge rules: same version → higher best, earlier
  first, newer latest, max completions; newer version wins whole; activity per day takes the max
  (moving devices back and forth doesn't double count). `markActive` counts `started`.
  Backups are never pruned (consider a cap).
- **Lead fixes**: case 0001 had 9 strings cut at a comma by YAML flow mappings (hypotheses,
  rubric items, wrong-method labels): quoted, and the validator now fails on any null field.
  The per-case JSON glob excludes index/taxonomy (build warning).
- Totals: 274 unit, check clean. **Local e2e note**: under `~/Documents`, `vite preview` now dies
  mid-suite with EPERM reading `.svelte-kit/output` (sandbox); full runs pass from a scratchpad
  worktree (the agents' runs: chunk 6 370 passed, chunk 8 434 passed) and on CI.
- For chunk 11: a stray mark left of "Jan" in the activity calendar's month row.

### Chunk 5: case workspace, brief + investigate (2026-12-13, agents 5a + 5b, lead merged)
- **5a, cut views** (`src/lib/components/views/`): DataTable (sticky header/first column, group
  switcher only when the table doesn't fit a < 600 px container), Funnel (segment switcher),
  DistributionBars, StatTiles, TrendChart (series on very different scales become stacked panels
  sharing x, not a second y axis), SliceCard (the contract 5b codes against; adds `level`,
  `periods`, `idPrefix`), ChartFrame (hidden table + View as table). Deltas: sign + arrow, no
  good/bad colour (cut data doesn't say which way is good). Noindex `/gallery/` renders every cut
  of every case in every mode.
- **5b, workspace frame** (`src/lib/components/workspace/`, `src/lib/attempt/`): one DOM laid
  out by CSS for all widths (so the prerender is right before hydration); bar + Stepper, three
  panes / two panes with tabs / stack with dock and action bar; KpiStrip; BudgetMeter, CutCard
  (two taps, 4 s lapse), CommitBar (asks each time tokens are left); token-flight animation;
  focus to the opened card's heading + live announcement. Attempt store: pure functions over a KV
  (`store.ts`) + reactive `AttemptSession`; resume, outdated → restart notice, corrupt → backup
  key, storage failure → in-memory with a banner; `markActive` writes a minimal in-progress entry.
  Steps are `#brief` / `#investigate` / `#answer` via shallow routing; Back walks steps. No site
  header/footer on the workspace; no-JS view = one reading column. Under 600 the bar drops logo,
  type and difficulty and the theme toggle moves into the ⋯ menu. The Desk's "ask" is pulled from
  the brief by regex (chunk 6: add `ask` to CaseJson).
- Lead merge fixes: spent pips use `--series-before` (`--border` ring failed 3:1 in dark; DESIGN
  updated); the dock-overlap check waits for the unfold animation; list tests accept `#brief`.
- Totals after the merge: 211 unit, 339 e2e passed / 74 skipped (axe-only projects), check clean.
- Worktree note: `npm run check` gives false `./$types` errors in a worktree whose node_modules is
  a symlink (Kit writes rootDirs into node_modules/$app); fine in the main checkout.
- Content nit for chunk 10: case 0001's competitor-promotion counts use `idx1` (show "3.0"),
  should be `int`. Cuts show "Before / After"; add case-level period labels in chunk 6.

### Chunk 4: case list + filters (2026-12-13, parallel agent, lead merged)
- `src/lib/filters.ts`: AND across / OR within, counts ignore their own picks, URL ⇄ state
  (canonical order, unknown values dropped), search, five sorts, `pickRandom` (prefers not
  completed), `emptyCutTitle`. `src/lib/progress/status.ts`: read-only, never throws.
- `CaseCard`, `FilterBar`, `MultiSelect` (port), and the shared **`BottomSheet`** (native modal
  `<dialog>`; ×, scrim, Esc, swipe, Back via shallow routing `page.state.sheet`; focus trapped by
  hand; centred dialog at ≥1024). Prefs `listQuery` restore on a bare `/cases/`.
- Deviations: Difficulty is a dropdown on the desktop bar (chips in the sheet); only types and
  industries that have cases are offered; Random is icon-only under 600.
- Lead fixes: `layoutFaults` skips ≤1 px boxes (visually hidden text); taxonomy `skill` strings
  quoted (commas split them); `App.PageState.sheet` typed. `CaseSummary` gained `budget`.

### Chunk 3: app skeleton, theme, deploy (2026-12-13)
- SvelteKit 3 + adapter-static in this repo (config in `vite.config.ts`, as SQL Atlas), base
  `/case-atlas` from `BASE_PATH`, trailing slashes, everything prerendered, 404.html fallback.
- Cases load from `generated/cases/`: index + taxonomy bundled, each case's JSON its own chunk via
  `import.meta.glob` (`src/lib/cases/data.ts`). Brief and model answer are rendered to HTML at
  build time (`briefHtml`, `answerHtml`), so no markdown parser ships. `CaseJson` / `CaseSummary`
  types are inferred from `case-kit/build.ts`.
- Styles copied from SQL Atlas minus editor tokens, plus the Case Atlas block (series, token, band,
  hatch, `--fs-*`, `--sp-*`, `--tap`, `--dock-h`, `--bar-h`, `--gutter`). **`--series-before` light
  is `#808e97`, not DESIGN's `#8a98a1`** (that was 2.8:1 on `--bg`; DESIGN.md updated). Token test
  extended (graphics 3:1, series separation, scale values).
- Shell: header (Cases · Progress · About, theme toggle, phone menu sheet under 600), footer, 404
  in the EmptyCut voice, placeholder Home / Cases / Progress, a real About, `/cases/<slug>/` with
  KPIs, brief and definitions (readable without JS). `TypeIcon` sprite and the stored shapes
  (`src/lib/progress/types.ts`) added for chunks 4–5.
- Playwright: the seven projects of DESIGN §9; `layout.spec.ts` (no sideways scroll, 44 px
  targets on touch, no clipped text), `shell.spec.ts`, `a11y.spec.ts` (axe, both themes, 1280 and
  390). 82 pass locally. `@axe-core/playwright`'s playwright-core is pinned to 1.65.2 (overrides).
- CI `.github/workflows/deploy.yml`: build → unit + type check ‖ e2e (installs WebKit) → deploy.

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
