# Design

Case Atlas belongs to the same family as **yaksh-patel.github.io**, **ML Atlas** and **SQL
Atlas**: same tokens, fonts and light/dark behaviour. Copy SQL Atlas's `src/lib/styles/`
(`tokens.css`, `base.css`, `prose.css`, `tokens.test.ts`) and build on it. The one big difference:
SQL Atlas is desktop only; **every page here is designed for a phone and a desktop at once.**

## 1. Tokens

### Shared (copied unchanged from SQL Atlas `tokens.css`; keep them identical)

| Group | Tokens | Use here |
|---|---|---|
| Page and surfaces | `--bg`, `--bg-alt`, `--surface`, `--surface-2`, `--border`, `--border-soft` | page on `--bg`; cards and panes on `--surface`; card footers and table headers on `--surface-2`; tracks on `--bg-alt` |
| Text | `--text`, `--text-muted`, `--text-faint` | body; secondary; captions and axis labels (never below 12 px) |
| Accent | `--accent`, `--accent-hover`, `--accent-soft`, `--accent-line`, `--on-accent` | primary buttons, the current period's bars, tokens, the active step, focus ring |
| Second accent | `--accent-2`, `--accent-2-soft` | a second data series only (treatment vs control, a second scenario) |
| Difficulty | `--easy`, `--medium`, `--hard` and `--*-soft` | difficulty pills |
| Verdicts | `--pass`, `--fail`, `--warn` and `--*-soft`, `--pass-glow`, `--on-pass` | correct / wrong / partial; good and bad deltas; score tiers |
| Depth | `--card-depth`, `--lift`, `--lift-shadow`, `--hero-glow`, `--pane-border`, `--pane-depth`, `--shadow` | every card; hovered link cards; one hero surface per screen; workspace panes |
| Shape | `--radius-sm` 6, `--radius` 10, `--radius-lg` 16 | pills and inputs; cards; sheets and the score card |
| Widths | `--wide` 1180 px, `--read` 720 px, `--measure` 68ch | data pages; About and 404; brief and model-answer text |
| Motion | `--ease`, `--ease-spring`, `--dur-feedback` 160 ms, `--dur-entry` 240 ms | §6 |
| Other | `--header-bg`, `--header-h`, `--code-bg`, `--heat-0…4`, `--mesh`, `--mark-*`, `--selection` | header, mono blocks, activity calendar, brand mark |

Not copied: `--syn-*`, `--diff-*`, `--indent-guide*`, `--active-line`, `--star` (no editor, no
diff, no bookmarks).

### New for Case Atlas (add under a "Case Atlas" block; extend `tokens.test.ts`)

| Token | Light | Dark | Use |
|---|---|---|---|
| `--series-before` | `#808e97` (was `#8a98a1`: 2.8:1 on `--bg`) | `#5d6b73` | the comparison period / control: bars, lines, funnel ghost. A graphic: ≥ 3:1 on `--surface` |
| `--series-after` | `var(--accent)` | same | the current period / treatment |
| `--series-alt` | `var(--accent-2)` | same | a third series, rarely |
| `--token` | `var(--accent)` | same | a budget token (filled); spent tokens are a `--series-before` ring (`--border` was too faint for 3:1) |
| `--band` | accent at 14 % | accent at 18 % | tolerance band, optimum band on the simulator curve |
| `--self` | pass at 55 % + 45° hatch | same | the self-graded part of a score bar (hatch = "yours", not colour alone) |
| `--dock-h` | 56 px | | phone bottom dock |
| `--bar-h` | 52 px | | workspace top bar (48 px under 600) |
| `--tap` | 44 px | | minimum touch target |
| `--dur-reveal` | 480 ms | | bars growing, curves drawing |
| `--dur-count` | 600 ms | | count-ups |
| `--fs-12 … --fs-44` | 12 / 13 / 14 / 16 / 20 / 26 / 34 / 44 px | | the type scale (the one SQL Atlas's critique asked for) |
| `--sp-1 … --sp-7` | 4 / 8 / 12 / 16 / 24 / 32 / 48 px | | spacing |

Contrast bars, tested in both themes: text ≥ 7:1 on `--bg`, `--surface`; muted, faint and pill
text ≥ 4.5:1; graphics (bars, tokens, ring strokes, slider thumb) ≥ 3:1 on the surface behind them.
Colour is never the only signal: deltas carry a sign and an arrow, verdicts an icon and a word,
series a direct label, the self-graded bar a hatch.

**Case types have an icon and a mono code, not a colour** (24 px, 1.5 px line, in one sprite):
RCA a split bar, EXP two diverging lines, POL a slider, PRC a tag, MET a tree, SIZ nested squares.
The only saturated hues stay accent, difficulty and verdict.

**Theme:** light / dark, OS default until picked, stored in `case-atlas:v1:prefs`, resolved by an
inline script before first paint; the switch grows as a circle from the toggle (View Transitions).

## 2. Type

Space Grotesk (display), IBM Plex Sans (body, controls), JetBrains Mono (numbers in tables, ids,
codes, axis labels, kickers). Self-hosted `@fontsource-variable/*`. All data figures use
`font-variant-numeric: tabular-nums`.

| Role | Desktop | Phone (< 600) | Face |
|---|---|---|---|
| Page h1 | 34 | 26 | Space Grotesk 600 |
| Case title in the workspace bar | 16 | 14, one line, ellipsis | Space Grotesk 500 |
| Section h2, card titles, question prompt | 20 | 18 | Space Grotesk 500 |
| KPI value, score number | 34 (score 44) | 26 (score 44) | Space Grotesk 600 |
| Body, brief, model answer | 16 / 1.6 | 16 / 1.55 | Plex Sans |
| Controls, table cells, captions | 14 | 14 | Plex Sans / Mono for figures |
| Labels, kickers, axis text | 12–13 | 12–13 | Mono, kickers upper-case, sparingly |

Nothing under 12 px. Inputs are 16 px on every device (iOS zooms the page on anything smaller).
The layout must hold when the user's text size is 200 % (it falls back to the next narrower layout).

## 3. Breakpoints and grids

| Name | Width | Designed at | Workspace mode | Page grid |
|---|---|---|---|---|
| phone | 360–599 | **390**, minimum **360** | stack | 4 columns, 16 px margins, 12 px gutters |
| tablet | 600–1023 | **768** | stack (wider content) | 8 columns, 24 px margins, 16 px gutters |
| desktop-s | 1024–1279 | **1024** | two panes | 12 columns, 24 px margins, 20 px gutters |
| desktop | 1280–1439 | **1280** | three panes | 12 columns in `--wide`, 20 px gutters |
| desktop-l | ≥ 1440 | **1440** | three panes | same, `--wide` centred |

Rules for every width: no horizontal page scroll, ever; nothing is positioned by hover; heights use
`dvh`, never `vh`; `<meta viewport>` has `viewport-fit=cover`, and fixed bars pad with
`env(safe-area-inset-*)` on all four sides (bottom dock, landscape notches). Component layout uses
container queries where a component lives in panes of different widths (slice cards, tables).

### Pages (not the workspace)

| Page | 1440 / 1280 | 1024 | 768 | 390 / 360 |
|---|---|---|---|---|
| Home | h1, one muted line saying what a case is and Browse cases (secondary) on one line; Continue 7 cols + Progress 5; type tiles 3 per row; industry chips wrap | the line under the h1; Continue 7 + Progress 5; types 3 per row | Continue full, Progress full; types 2 per row | everything 1 column; types 1 per row as compact rows; chips wrap |
| Case list | h1 + summary on one line; one toolbar line, never wider than the cards; cards **3** per row | toolbar wraps to 2 lines; cards **2** per row | search + Filters button; cards **2** per row | search + Filters button; cards **1** per row |
| Drills | question 8 cols + skills 4 | same | skill select, question, then skills in 2 columns; full width | 1 column in the same order; Check full width beside Skip |
| Progress | summary 5 cols + recent attempts 7; activity full width (all 53 weeks); by type 6 + by industry 6; your data. Cards are as tall as their content | same | each card full width; by type / industry 2 columns; as many whole weeks as fit at 10 px cells | 1 column; calendar shows 18 weeks, scrolls sideways |
| About, 404 | `--read` column | same | same | 16 px margins |

Content starts within 200 px of the top on every page (h1 and the page's summary share a line at
≥ 1024; the h1 is 26 px alone on a phone). On a phone, home's line and button put its hero tile at about 230 px.

### Workspace, three panes (≥ 1280)

Full height below one **52 px bar** (no separate site header: logo mark as the home link, `‹ Cases`,
id, title, type, difficulty, status; stepper; menu, theme). Three cards on `--bg`, 8 px from the
edges and apart, each scrolling itself. Left **Case file** 320 px (340 at 1440) · centre
**Evidence** fluid (min 480) · right **Desk** 400 px (440 at 1440). No draggable splitters.
**Hide case file** in the Evidence head folds the Case file to a **48 px rail** (240 ms; the choice is
a pref), which gives Evidence 272 px more (292 at 1440). The rail is the button back, with Notes at
its foot, opening as a dialog. Two panes don't need it: Evidence has the whole left pane there.

```
┌─[◆] ‹ Cases  0001 · Checkout conversion slipped…  RCA  Medium   ①Brief ②Investigate ③Answer ④Review  ⋯ ◐┐
├────────────────┬──────────────────────────────────────────────┬─────────────────────────┤
│ CASE FILE      │ EVIDENCE                          2 opened   │ INVESTIGATE   ●●○○ 2 left│
│ Brindlemart    │ ┌ 1 · Sessions & conversion by platform ───┐ │ ┌ Checkout funnel by step┐│
│ brief text…    │ │ Platform   Last wk  This wk     Δ        │ │ │ funnel · 1 token       ││
│                │ │ Desktop    …        …           …        │ │ │           [Open · 1 ●] ││
│ ┌KPI┐ ┌KPI┐    │ │ iOS app    …        …           …        │ │ └────────────────────────┘│
│ │   │ │   │    │ │ Android    …        …           …        │ │ ┌ Gateway logs by build ─┐│
│ └───┘ └───┘    │ └──────────────────────────────────────────┘ │ │ table · 1 token  [Open]││
│ ┌KPI┐ ┌KPI┐    │ ┌ 2 · New vs repeat buyers ────────────────┐ │ └────────────────────────┘│
│ └───┘ └───┘    │ │ ▇▇▇▇▇▇▇▇▇▇▇  ▇▇▇▇▇▇                      │ │ … 3 more                 │
│ The ask        │ └──────────────────────────────────────────┘ │ ───────────────────────── │
│ Definitions ▸  │                                              │ [ Commit to answers → ]   │
└────────────────┴──────────────────────────────────────────────┴─────────────────────────┘
```

On the **Brief** step the Case file is the page: it spans the first two columns, its text centred at
about 42rem with the KPIs in one row above the brief, which carries the ask; the Desk holds the token
count and **Start investigating**, and focus starts on the Case file. Leaving the step slides it to its
column while Evidence fades in (320 ms). A resume at a later step gets the three-pane layout (or the
rail) from an inline script before hydration, so nothing jumps.

The Desk changes with the step: Investigate → budget meter, unopened cut cards, Commit; Answer → one question;
Review → score, then rubric. In Review the Evidence pane becomes the review column (model answer,
hypothesis board, all cuts, your answers) and the Desk holds score and rubric, so the model answer
and the rubric sit side by side.

### Workspace, two panes (1024–1279)

Left pane fluid with two tabs, **Brief** and **Evidence (n)** (Evidence selected once a cut is
open); right **Desk** 380 px, showing the ask on the Brief step. Same bar; the stepper shows numbers plus the current step's name.

### Workspace, stack (< 1024)

The page scrolls; one thing at a time. A 48 px top bar (back, id and title, step chip `2 / 4`,
menu) and a **bottom dock** (`--dock-h` + bottom safe-area) with three destinations:
**Brief · Data · Answer** (Answer reads **Review** once the last question is locked). The dock is in
the thumb zone, shows a badge (`Data 2/4`), and hides while the on-screen keyboard is open
(`visualViewport`). Above it, when the step has one, a full-width **primary action bar**
(Start investigating / Commit to answers / Lock in / Next question).

```
┌──────────────────────────────┐   Data tab            ┌──────────────────────────────┐   Answer tab
│ ‹  0001 · Checkout conv…  2/4 ⋯│                       │ ‹  0001 · Checkout conv…  3/4 ⋯│
├──────────────────────────────┤                       ├──────────────────────────────┤
│ ●●○○  2 tokens left     (sticky)│                     │ Question 1 of 4   ▰▱▱▱       │
│ ▾ 1 · By platform      opened │                       │ Holding each platform's rate │
│   Platform  [Sessions|Orders| │                       │ at last week's level, how    │
│             CVR ]             │                       │ many bps of the drop come    │
│   Desktop    …     …     …    │                       │ from the change in mix?      │
│   iOS app    …     …     …    │                       │ ▸ Exhibit: By platform       │
│   Android    …     …     …    │                       │ ┌────────────────────┐       │
│ ▸ 2 · New vs repeat    opened │                       │ │ −__              bps│      │
│ ┌ Checkout funnel by step ───┐│                       │ └────────────────────┘       │
│ │ funnel        [Open · 1 ●] ││                       │        [ Evidence (2) ▴ ]    │
│ └────────────────────────────┘│                       │                              │
│ ┌ Gateway logs by build ─────┐│                       │                              │
├──────────────────────────────┤                       ├──────────────────────────────┤
│ [    Commit to answers →    ] │                       │ [         Lock in          ] │
│  Brief    Data 2/4    Answer  │                       │  Brief    Data 2/4    Answer │
└──────────────────────────────┘                       └──────────────────────────────┘
```

- **Data tab**: sticky budget bar under the top bar, with a link to the cards still closed ("3 more
  cuts ↓") and, once the budget is spent, to Commit; opened cuts as an accordion (the newest
  expanded, others one tap away), then unopened cut cards. At 768 the cut cards are 2 per row and
  an opened slice card spans both.
- **Answer tab**: one question per screen. **Evidence (n)** opens a bottom sheet with the opened
  cuts as swipeable tabs, so data can be checked without leaving the question. Exhibits sit inline,
  collapsed to a title row on phones. (In the pane layouts an exhibit you opened is folded too, with
  **Show in Evidence →**, which scrolls to its card there, focuses it and flashes its border. One you
  didn't open is always unfolded.)
- **Review**: one column in this order: summary box → score card → model answer → rubric (sticky
  "3 of 5 marked" bar) → hypothesis board → all cuts → your answers → next actions.
- Landscape phones (height < 500): the top bar is 44 px and scrolls away. The dock stays, as
  one 52 px bar: three icon-only tabs (names kept for screen readers) on the left, the primary action
  on the right. The unspent-token warning opens as a strip above it.

## 4. Components

One Svelte component each, in `src/lib/components/`. Reused from SQL Atlas as they are: `SiteHeader`,
`SiteFooter`, `ThemeToggle`, `BrandMark`, `MarkIcon`, `PageMeta`, `Ring`, `Confetti`,
`ActivityCalendar`, `MultiSelect`, `DifficultyBar` (re-pointed at case difficulty), plus
`motion.ts`, `countup.ts`, `tabstrip.ts`, `filters.ts`, `prefs.ts`, `progress/*` as a base.
`ZeroRows` is replaced by `EmptyCut` (§7). Everything below is new.

**Shared rules.** Interactive targets are ≥ 44 × 44 px under 1024 and ≥ 32 px high above (hit area,
not necessarily the visible shape), 8 px apart. Every state below also has `:focus-visible`
(the accent ring from `base.css`) and `disabled` (55 % opacity, `aria-disabled`, no pointer). Any
explanation shown on hover on desktop is a tap popover on touch and reachable by focus.

### Data display

| Component | Anatomy | States | Desktop | Phone |
|---|---|---|---|---|
| **KpiStrip** / **KpiTile** | label (mono 12) · value (display) · "was 14.2 %" · delta chip (arrow, signed value, unit) · optional 8-point sparkline | good / bad / neutral delta (from the metric's `goodWhen`), loading skeleton | in the Case file's column one card, a line per number (label and value, then "was" and the change); one row of tiles where the Case file is wide (1024, and the Brief step) | 2 × 2 grid (tiles ≥ 156 px at 360); never a hidden carousel |
| **SliceCard** | header (order number, title, chart-type icon, "Not opened by you" tag when an exhibit) · body (one of the views below) · caption (what, period, source) · in Review: takeaway line and role chip (Decisive / Partial / Rule-out) | locked (see CutCard), opening, open, collapsed, review | full width of the Evidence pane; collapsible | accordion item; header is the 48 px toggle |
| **DataTable** | sticky header, first column sticky, numbers right-aligned mono, column groups by metric (Before · After · Δ), optional total row, delta cells with sign and arrow | default, row highlight on focus/hover, sorted by a column (tap a header) | all groups, at the roomiest **density** that fits: roomy (14 px, 12 px padding), compact (13 px, 6), tight (13 px, 4), tightest (12 px, 3); from compact on, row labels wrap. If none fits, it scrolls sideways inside its card with edge fades | the same densities first; if none fits and the container is under 480 px, a segmented control picks **one metric group** (first column + that group), plus "All" which gives the scrolling table. A picked group never scrolls: one that is too wide becomes two options ("Pilot city", "Pilot city, share"). Rows 44 px |
| **Funnel** | one row per step: name, count, a bar from a common left edge, step conversion between rows; the comparison period as a thin `--series-before` bar behind | default; a step selected shows its two counts and rates | horizontal bars, labels left, values right | same shape (it's already vertical-friendly); step names wrap to 2 lines, values under the bar |
| **DistributionBars** | one row per bucket: label, paired bars (before above after), value at the bar's end, optional share % | default, selected bucket | label column 160 px | label above its bars; bars use the full width |
| **DeltaChip** | arrow + signed figure in a pill; the one shape for a change outside tables | good / bad / neutral (neutral wherever the data doesn't say which way is good, so always in a cut) | 12 px mono | same |
| **StatTiles** | 2–6 tiles: label, value, optional "vs" line with a neutral DeltaChip | default | 3 per row | 2 per row |
| **TrendChart** | SVG line, ≤ 2 series with direct end labels, ≤ 60 points, y axis with 3 ticks, an optional event marker ("release", "campaign start") | default; a point selected shows date and values in a fixed readout line under the chart (not a floating tooltip) | 220 px tall; hover or arrow keys select | 180 px tall; touch-drag scrubs, the readout stays under the chart |
| **HypothesisBoard** (Review) | rows = hypotheses (text, True cause / Ruled out, weight dots); columns = your opened cuts; cells ● decisive, ◐ partial, · silent; a "resolved" bar per row | reveal, static | a matrix | each hypothesis a card listing "Your cuts that spoke to this: …" (no matrix under 600) |

Charts are hand-written SVG (no chart library), sized by their container, with a text equivalent:
every chart has a visually hidden table of the same numbers, and a **View as table** toggle.
Before is always the muted series and comes first; after is the accent. Axes start at zero for
bars; trend lines may not, and then say so in the caption.

### Investigation

| Component | Anatomy | States | Desktop | Phone |
|---|---|---|---|---|
| **BudgetMeter** | one 14 px pip per token (filled `--token` / spent ring) + "2 tokens left" | full, partly spent, empty ("No tokens left"), committed (pips fade, "Committed") | top of the Desk | sticky bar under the top bar, 40 px, always visible in the Data tab |
| **CutCard** (unopened) | title · one line on what it breaks down · chart-type icon · **Open · 1 ●** | available, confirm ("Spend 1 of 3 left?", 4 s), opening, unaffordable ("No tokens left"), committed-unopened (dim; readable in Review) | list in the Desk | list / 2-up grid in the Data tab; the button is full width, 48 px |
| **CommitBar** | primary button + the unspent-token warning when it applies | hidden (no cut yet), available, confirm, done | Desk footer | primary action bar above the dock |

### Questions (one `QuestionShell`: "Question 2 of 4", progress pips, prompt, exhibits, the widget, Lock in, then the verdict block)

| Widget | Anatomy | States | Desktop | Phone |
|---|---|---|---|---|
| **NumericQuestion** | one field with a fixed unit suffix and an optional ± sign toggle button; helper line ("in bps, to the nearest whole number") | empty, typing, invalid ("Enter a number"), locked-correct, locked-partial, locked-wrong. After Lock in: a **number line** with the full and half tolerance bands, the key, and your marker | field 240 px | full-width field 56 px tall, `inputmode="decimal"`, the sign toggle beside it (phone keypads often lack a minus), field scrolled above the keyboard |
| **RankingQuestion** | an ordered list of 4–6 rows: rank number, text, a drag handle, and **Move up / Move down** buttons on every row | idle, row lifted (shadow, others part), dropped, locked. After Lock in: each row shows its movement vs the key (▲2, ▼1, ✓); **Show model order** slides rows into place | drag with the mouse; keyboard: focus a row, Space to lift, arrows to move, Space to drop, Esc to cancel (live-region announcements) | drag by the handle (pointer events, `touch-action: none` on the handle only, so the page still scrolls); the 44 px up/down buttons, side by side (rows about 72 px), always work without dragging; the visible help leaves out the keyboard on touch |
| **ChoiceQuestion** | four option cards (letter, text), radio semantics | idle, selected, locked: yours marked ✓ or ✗, the correct one outlined in `--pass`, and under every option one line naming the mistake it represents | 2 × 2 when all options are ≤ 90 characters, else 1 column | 1 column, each card ≥ 56 px |
| **PolicySimulator** | controls: one slider (≤ 31 stops, value bubble, tick labels at the ends and the current policy) and 0–2 switch toggles · outcome tiles (3–5, each in units and in money, with the change vs the current policy) · a stacked bar of the money components, scaled to the larger of today's rule and the current one, with a tick for today · after Lock in: the net, the verdict chip with one line on the share of the gain captured, then the net curve across the slider with the optimum band, the current policy and your pick; the tiles follow | exploring, locked, revealed | tiles first, controls after, in a **sticky panel at the bottom** of the Desk's scroll; taking hold of a control scrolls the tiles into the space above it. Under 480 px of width the tiles are one list, two lines a component | the same, the panel (≤ 190 px) above the action bar; thumb 28 px in a 48 px hit row; − / + step buttons (44 px) at the ends for exact stops; toggles are chips in one row, their help behind a **?**; curve 200 px tall. Not sticky under 600 px of height |
| **VerdictBlock** | icon + word (Correct / Close / Not quite) · points earned · the key · 1–2 lines of why | pass, partial, fail | under the widget | same; the primary action bar turns into **Next question** |

Slider details: native `<input type="range">` underneath (keyboard: arrows one stop, PageUp/Down
five, Home/End), `aria-valuetext` with the value and unit ("Hold claims scoring above 0.70").
Outcome tiles update on every stop; one polite live region announces the settled values 400 ms
after the last change, not every stop.
Net curve: the plot goes no lower than four times (best − today) under the best, so the part being
scored isn't squashed flat. A curve that runs lower is cut at the edge and a line under it says so;
your own point, if lower, sits on the floor as ▼ with its value. "View as table" has every value.

### Drills (`/drills/`)

The question card reuses **NumericQuestion** (field, ± button, number line) and **VerdictBlock**
(without its points line, as nothing is scored), so a drill looks like a case question.

| Part | Anatomy | States | Desktop | Phone and tablet |
|---|---|---|---|---|
| **Question card** | skill name (mono 13; "Mixed" until checked) · situation · an optional small table · the question (display 20 / 18) · the field · **Check**, **Skip** | holding (before the first draw), asking (money: "$" in front of the field, and figures as `$0.90`, `−$3,500`), invalid, checked: number line, verdict, **Worked solution** (numbered: what, then the sum in mono), **Another one** | 8 columns | full width, buttons 48 px; tables have at most 5 short columns and never scroll |
| **Skill picker** | the Skills card: Mixed and seven skills, each a toggle button with `right/answered` or `–` | selected: outline, fill and bold | beside the question | a native select above the question; the Skills card with the tallies sits below it |

Focus: Check moves it to the result (scrolled into view, clear of the header) and announces the
verdict once; Another one, Skip and a skill button move it to the new question's heading.

### Review

| Component | Anatomy | States | Desktop | Phone |
|---|---|---|---|---|
| **SummaryBox** | the prompt, a textarea (2,000 chars, counter from 1,800), "or say it out loud", **Show the score** | empty, typed, revealed (read-only, collapsible) | top of the Desk | top of the Review tab |
| **ScoreCard** (the hero surface, `--hero-glow`) | 96 px ring with the score, tier word, three part bars (Investigation, Checked answers, Synthesis hatched) with points, "First attempt 62 · Best 81" on a retry | hidden, revealing, waiting on the rubric ("up to 30 more from your self-grade"), final | Desk | full width |
| **ModelAnswerCard** | "The 30-second answer" (prose at `--measure`) · "The working" (a computed table or chart, e.g. the mix / rate bridge) · "What a strong answer avoids" | hidden until the score is shown | Evidence pane, beside the rubric | above the rubric |
| **RubricCard** | 4–6 items; each a statement and a three-way segmented control **Hit · Partly · Missed** with its points; a sticky line with a 28 px ring, the live total and tier, "3 of 5 marked" and the synthesis points so far | unmarked, partly marked, complete (the line springs into "Case completed · 98 · Sharp") | Desk, sticky | full-width items, segments 48 px tall; the same sticky line, which throws the confetti here (the score card is off screen) |
| **NextActions** | Retry case · Next case · All cases | | Desk footer | primary action bar + two text links |

### Browsing and progress

| Component | Anatomy | States | Desktop | Phone |
|---|---|---|---|---|
| **CaseCard** | type icon + code · id · title (2 lines max, never truncated mid-word; wraps) · company and industry · difficulty pill · "15 min" · status footer: nothing / "In progress · Investigate 2/4" / a 28 px score ring + tier | rest, hover lift (`--lift`), pressed, in progress (accent left edge), completed (title stays `--text`; the score ring carries it) | 3 or 2 per row, equal heights per row | 1 per row; whole card is the link (≥ 96 px tall) |
| **FilterBar** | search · type chips · Industry · Difficulty · Status · Sort · Random; active-filter chips row only while filtered | chip on/off, dropdown open, count badges | one line at ≥ 1280 (type chips show code and count, Sort an icon and its value, Random an icon), two at 1024 | search (full width) + **Filters (n)** + Sort; filters in a `BottomSheet` with a sticky "Show 9 cases" button; active chips in one sideways-scrolling row with edge fades |
| **TypeTile** (home) | icon, name, one-line skill, `done / total`, a 4 px progress bar along the foot | rest, hover lift | 3 per row | a 64 px row |
| **ProgressSummary**, **PartBars**, **GroupRows**, **AttemptList** | ring + figures; three part bars; label · bar · `3/5` · avg score; case · score · date | empty (dashed ring, empty tracks), filled | §3 grid | 1 column; rows 48 px |

### Shell pieces

| Component | Behaviour |
|---|---|
| **Stepper** | four steps; done ✓, current filled, ahead hollow. Steps already reached are links; ahead are `aria-disabled`. Full labels at ≥ 1280, current label only at 1024, a `2 / 4` chip under 1024 |
| **BottomDock** | `<nav>` with three buttons, each 56 px tall, icon + label (landscape phones: 52 px, icon only), `aria-current`; safe-area padding; hidden while the keyboard is open |
| **BottomSheet** | phone and tablet: slides up, max 88 dvh, drag handle, scrim; closes by ×, swipe down, scrim tap, Esc and the browser Back; focus trapped and returned. At ≥ 1024 the same content renders as a popover or dialog |
| **TermPopover** | a dotted-underlined term; hover or focus at ≥ 1024, tap under it; the definition also sits in the brief's Definitions block |
| **Toast / Banner** | "Case updated; attempt restarted", storage warnings; polite live region |

## 5. Wide content on narrow screens

1. Tables: a denser table first, then (under 480 px of container) the metric-group switcher, then
   sideways scroll (sticky first column, edge fades, the scroller focusable and labelled). A long
   table that scrolls down fades at its foot. Authors keep cuts to ≤ 8 rows and ≤ 3 metric groups.
2. Bars and funnels put labels above bars under 600 px, so the bar has the full width.
3. Numbers abbreviate under 600 px only where the full value is one tap away (`1.24M`, full value in
   the table view); rates and deltas never abbreviate.
4. Long titles wrap; nothing in a card is cut with an ellipsis except the workspace bar's title
   (whose full text is the page `h1`, visually hidden there).

## 6. Motion

Lively, and never in the way. Every animation is skipped under `prefers-reduced-motion` (CSS in
the block at the end of `base.css`; Svelte transitions through `ms()` in `motion.ts`), leaving the
final state; nothing needs motion to be understood. Buttons work from the first frame.

| Tier | Duration | Easing | What |
|---|---|---|---|
| Feedback | 160 ms (`--dur-feedback`) | `--ease` | hover lift and colour, press, chip toggle, tab underline (180), slider tiles tweening to a new value (120) |
| Entry | 240 ms (`--dur-entry`), staggers 24–60 ms | `--ease` | page blocks rise 8 px (max 6), case cards stagger 40 ms (first 9), sheets slide up (280), step change: the Desk cross-fades and slides 12 px |
| Reveal | 480 ms (`--dur-reveal`); counts 600 ms | `--ease`, arrivals `--ease-spring` | bars and funnels grow from zero (40 ms stagger), trend lines draw, KPI values count up, verdict chips spring in |
| Celebration | ≤ 1.2 s, once | spring | the score reveal |

Set pieces:
- **Opening a cut**: the token pip leaves the meter and flies to the card (320 ms, arc), the pip it
  left pops to a ring (spring), the card unfolds (height + fade, 280 ms), then its rows stagger in
  24 ms apart or its bars grow. Total under 900 ms; the data is readable by 400 ms.
- **Lock in**: the button becomes the verdict chip. Numeric: the number line draws, the band fades
  in, your marker drops onto it (spring) and the key counts up. Ranking: movement badges pop in row
  by row (40 ms); **Show model order** moves rows with FLIP (320 ms). Choice: ✓ / ✗ springs on your
  pick, then each option's mistake line fades in 60 ms apart.
- **Simulator**: dragging never lags (tiles tween 120 ms, the stacked bar resizes with the thumb).
  After Lock in the page scrolls to the reveal, and only then does the net curve draw left to right
  (700 ms), the optimum band fade in and your marker drop, while the net value counts up. An
  answer looked at again shows the finished curve.
- **Score reveal**: the ring draws (900 ms), the number counts up with it, the three bars fill in
  turn (120 ms apart), the tier word springs in (0.9 → 1, 320 ms). A first completion scoring 85+
  throws `Confetti` (36 pieces, `aria-hidden`, done by 1.2 s). Each rubric mark then nudges the
  ring and the number (240 ms).
- **Hypothesis board**: rows stagger 60 ms; cells fill; "resolved" bars grow.
- **Home / progress**: rings draw, counts count up, type tiles stagger.
- Never animated: typing, dragging a ranking row or slider thumb (they track the pointer), scroll.

Count-ups are hidden from screen readers, which get the final value as text.

## 7. Empty states

One voice: an **empty slice card**, drawn as a dashed-outline card with ghost rows, and one plain
sentence beside it. In use: nothing opened yet in Evidence; no cases match (the active filters
listed as the "cut" that returned nothing); no attempts on Progress; the 404 ("This cut isn't in
the case file"). A ring with nothing in it is a dashed track with a line on how to start it.

## 8. Accessibility

- WCAG 2.1 AA in both themes; axe runs on every page and every workspace step.
- **Keyboard**: everything reachable and operable by Tab / Shift+Tab, Enter, Space, arrows, Esc.
  Tab order follows the reading order in every layout mode (stack order = Brief, Data, Answer).
  Shortcuts at ≥ 1024 only, shown in a `?` sheet: `1`–`4` go to a reached step, `Enter` on a
  focused cut opens (then confirms), `⌘/Ctrl+Enter` locks in.
- **Screen readers**: landmarks (`header`, `nav`, `main`, the dock as `nav`); the stepper is an
  ordered list with `aria-current="step"`; opening a cut moves focus to the slice card's heading
  and announces "Opened: … 2 tokens left"; Lock in announces the verdict and points once
  (`[data-announce]`, polite); the score is announced as one sentence. Ranking, slider and sheets
  as specified in §4.
- **Touch**: targets per the shared rules; no hover-only information; no gesture without a button
  alternative (swipe-to-close has ×, drag-to-rank has up/down, scrub has the table view); no
  double-tap or long-press actions; pinch-zoom never disabled.
- **Focus** is never lost: after a confirm lapses, a sheet closes or a step changes, focus goes to
  a named element (the trigger, or the new step's heading).
- Forms: labels are real `<label>`s; errors are text tied with `aria-describedby`; no time limits
  other than the 4 s confirm, which simply returns to its first state.

## 9. Test viewports (Playwright)

| Project | Viewport | Engine | Touch | Runs |
|---|---|---|---|---|
| `desktop-1440` | 1440 × 900 | Chrome | no | layout checks, screenshots |
| `desktop-1280` | 1280 × 800 | Chrome | no | **every spec** (the default), keyboard-only case run, axe |
| `desktop-1024` | 1024 × 768 | Chrome | no | layout checks, full case run |
| `tablet-768` | 768 × 1024 | Chrome | yes | layout checks, full case run |
| `phone-390` | 390 × 844, DPR 3 | WebKit (iPhone profile) | yes | **every spec**, axe |
| `phone-360` | 360 × 740 | Chrome (Android profile) | yes | layout checks, full case run |
| `phone-landscape` | 844 × 390 | WebKit | yes | smoke: one case run |

Firefox and desktop Safari run the default spec set behind `E2E_BROWSERS=all`, as in SQL Atlas.

Asserted on every page and every workspace step, in every project (`e2e/layout.spec.ts`):
1. `document.scrollingElement.scrollWidth <= clientWidth` (no sideways page scroll).
2. In touch projects every visible button, link, input and handle has a hit box ≥ 44 × 44 px.
3. No text node is clipped by its box except the workspace bar title; no element overlaps the
   dock or the primary action bar; fixed bars respect a simulated 34 px bottom inset.
4. The primary action of the step is inside the viewport without scrolling sideways, and reachable
   by Tab.

"Full case run" (`e2e/case-flow.spec.ts`): open a case, spend the budget, commit, answer a
numeric, a ranking (by buttons in every project; by drag at 1280 and 390) and a choice question,
show the score, mark the rubric, reload mid-way once and confirm it resumes, then check the list
and Progress show the result. A second run covers a simulator case (slider by keyboard at 1280,
by touch-drag and by the ± buttons at 390). Reduced motion is forced in one project
(`reducedMotion: 'reduce'`) to assert final states appear without waiting. Both themes get axe
and one screenshot per page per project.
