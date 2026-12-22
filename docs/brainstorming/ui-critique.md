# UI critique (chunk 11)

Written 2026-12-22 from about 600 screenshots of the frozen build at `localhost:4191`, driven with Playwright (Chrome). The critique itself changed nothing; the fixes were built the same day.

**Coverage**
- **Pages:** home, `/cases/`, `/drills/`, `/progress/`, `/about/` and the 404, at 1440×900 and 390×844 in light, with dark sampled at 1280×800 and 390×844; first visit and with five completed cases plus one in progress.
- **Workspace, Brief → Review:** 13 full runs over 12 cases.

| Case | Type | Viewport |
|---|---|---|
| 0001 | RCA | 1440, 390, 844×390 landscape |
| 0002 | POL simulator | 390 |
| 0007 | RCA, hard | 1024×768 |
| 0011 | POL | 768×1024 |
| 0013 | RCA, 8-row table | 1280 |
| 0015 | SIZ | 390 |
| 0016 | EXP | 360×740 |
| 0020 | EXP, hard | 1440 dark |
| 0021 | PRC | 1440 |
| 0022 | PRC | 390 dark |
| 0023 | PRC | landscape dark |
| 0024 | POL | 1280 dark |

- **Not covered:** hover and keyboard-focus states, reduced motion, 200 % text size, and WebKit (the phone runs were Chrome with touch).
- **Files:** screenshot names below refer to the critic's scratch folder, which isn't kept.

## What was decided (2026-12-22)

- Yaksh approved items a, b, d, f (finding 12) and g on 2026-12-22, so all 19 findings are built in
  chunk 11.
- Finding 5 keeps the exhibit with its question, folded when that cut is already open. Finding 1
  stacks the simulator at every width.

## Overall impression

The site looks finished and belongs to the family: tokens, type and dark mode are consistent, and the motion that is on screen is good. The pages outside the workspace need only small fixes.

**The single biggest problem is that the workspace gives its narrowest pane to whatever matters at that moment, and then scrolls the payoff out of view.** Four findings share this cause:
- The simulator sits in a 400 px Desk, where the outcome tiles are below the fold while you drag.
- The curve reveal and the final score both happen above the visible area.
- The answer field sits 510 px down the Desk, under a duplicate of a table already open in the next pane.
- The Evidence pane is under 600 px at both designed desktop widths, so every multi-group table falls back to the phone's one-group switcher.

Fix those four and the product's three best moments (drag-and-see, the reveal, the score) become visible.

## Ranked findings

Severity is the effect on a learner. Every measurement is from the browser.

### High

**1. Simulator: you can't see the outcomes while you move the slider.** Desktop 1280 / 1024 / 1440, and phone 390 / 360.
- 1280×800: the controls block spans y 354–645, the first tile row starts at y 661, and the Desk's visible area ends at y 698. Only the tile labels show (`m3-sim-1280-a.png`, `d1280-d-0024-3-q3-policy-set.png`).
- 1024×768: tiles start at 661 and the Desk ends at 666, so nothing shows.
- 1440×900: two of four tiles are visible.
- 390×844: sticky panel 266 px + action bar 65 + dock 56 = 387 px, which is 46 % of the screen. At scroll top the prompt takes the rest and the tiles show about 70 px (`_s3.png`, `_c3.png`).
- 768 is the one width that works: tiles above, controls below, both in view (`t768-l-0011-3-q2-policy-set.png`).

**Fix** in `src/lib/components/questions/PolicySimulator.svelte`:
- Use the 768 arrangement at every width: tiles first, controls after. Make the controls `position: sticky; bottom: 0` inside the Desk as well; the rule at line ~898 limits sticky to `max-width: 1023px`.
- In a container under 480 px, draw tiles as compact rows (swatch, label, money, change on one 36 px line), so four tiles take about 150 px instead of 250.
- Shrink the phone panel to 190 px or less: put the label and value text on the slider row, turn the toggles into one row of chips with their help text behind a tap, and keep the one-line readout.

**2. After Lock in on a simulator, the reveal happens off-screen.** All widths.
- `Workspace.svelte:484` scrolls `[data-verdict]` into view with `block: 'nearest'`, and the verdict sits below the tiles.
- 1280: the curve is at y −110…90 under a Desk that starts at 61; the net figure is at y −234.
- 390: curve at y −132…68, net at −268. 360 and 1024 are the same.
- 1440: the curve shows but the net headline doesn't.
- So the 700 ms curve draw, the optimum band and the marker drop are never seen (`m4-sim-*-locked.png`, `_s3.png` frames 3–4).

**Fix:**
- `Workspace.svelte`: for policy questions, scroll `[data-policy-reveal]` to `block: 'start'`, clear of the top bar, and delay the curve draw until that scroll ends.
- `PolicySimulator.svelte`: put the verdict chip and points directly under the net figure, above the curve, so one screen holds net, verdict and curve. The tiles and the "why" follow.

**3. The score isn't visible when the case completes.** Review, all widths.
- The last rubric mark completes the case, nudges the ring, can change the tier and may throw confetti.
- At 1280 the ring is then 353 px above the Desk's visible area (`m5-1280-completed-mid.png`, `d1440-l-0001-4-done.png`).
- At 390 it is 2,042 px above (`m5-390-completed-mid.png`). The rubric starts 1,690 px below the score card, with the model answer between them.
- The only change the learner sees is the footer swapping to Retry / Next case. "Case completed" is also off-screen.
- The sticky rubric bar shows "5 of 5 marked · 30 / 30 points" but not the total.

**Fix:**
- `review/RubricCard.svelte`: add a 28 px ring, the live total counting up, and the tier word to the sticky header (new optional props `total`, `tier`).
- On the last mark, replace the "Mark every statement…" footer line with a completion strip: "Case completed · 98 · Sharp", with the spring, and the confetti anchored there.
- `Workspace.svelte`: pass the two props. On desktop, also scroll the Desk to the score card after the last mark.

**4. Desktop tables fall back to the phone's one-group switcher.** 1024, 1280 and 1440.
- `DataTable.svelte` treats any container under 600 px as narrow (`NARROW = 600`).
- The Evidence content box is 544 px at 1440 and 444 px at 1280. The 0001 platform table needs 695 px (`all.mjs`: switcher on at 1440 and 1280, off at 1920).
- So at the designed desktop widths a learner sees Sessions, Orders or Conversion, never together (`d1440-l-0001-2-cut1-platform.png`). "All" scrolls sideways and cuts the conversion columns.
- Questions need two groups at once. 0013 q1 asks to "multiply this week's share of orders by the change in its cancellation rate"; those are in different groups.

**Fix** in `views/DataTable.svelte`:
- Before switching, try a compact density: 13 px figures, 6 px cell padding, group headers allowed two lines, the first column capped at 9em. That should bring the 0001 table to about 540 px.
- Keep the switcher for containers under 480 px only.
- Where a table still doesn't fit at 480 px or more, default to "All" with the sticky first column and edge fades.
- See owner item (a) for giving the pane more room.

**5. The answer field is below a duplicate of the exhibit.** Answer step, 1024–1440.
- With the cut already open in the Evidence pane, the Desk renders the same table again at 350 px wide.
- 1280, 0013 q1: the numeric field is at y 1209 and the Desk's visible area ends at 698, so it is 510 px below the fold (`d1280-l-0013-3-q1-numeric-a.png`). At 1440 it is at 1173 against 798.
- 0001 q2: the funnel exhibit pushes all four options off-screen (`_s23.png`, right frame).
- At 1024 the Desk copy clips its last column ("Sh… rec…", `_s12.png`), while the full table sits in the left pane.
- Row labels wrap to four lines ("Central, lunch (11:00–14:00)").

**Fix:**
- `questions/QuestionShell.svelte`: in pane modes, when the learner opened the exhibit, render it as a one-line chip ("Exhibit · Cancellations by zone and time of day · in Evidence →"). The chip scrolls the Evidence pane to that cut and flashes its border.
- Keep the inline card only for "Not opened by you" exhibits, collapsed by default with a toggle.
- `Workspace.svelte`: pass the mode and the scroll handler. The phone's collapsed rows already work and stay.
- See owner item (e).

**6. The brief has the smallest box on the screen.** 1280 and 1440, every step.
- The Case file pane is 494 px tall at 1280×800. The blurb and the 2×2 KPI grid fill it, so the brief's prose starts at y 519 and shows 35 px, one line (`d1280-l-0013-2-cut2-zones.png`). At 1440×900 it shows 135 px.
- The Notes card takes a fixed 230 px under it, empty.
- On the Brief step itself, the centre pane is an empty state and the Desk is "The ask" over about 600 px of white (`d1440-l-0001-1-brief.png`). The one thing to read is in a 320 px column you must scroll.
- On a first visit the "How a case works" strip pushes it further down.

**Fix** in `Workspace.svelte` (CSS and markup):
- Start Notes folded on a first visit (heading row only, about 44 px). When open, cap it at 140 px until it has text.
- Make KPI tiles compact in the pane: label, value and chip on two lines, about 76 px per tile instead of about 140.
- On the Brief step at 1280 and wider, show the brief prose and the ask in the centre pane at `--measure`, with the KPI strip above. Return to the three-pane arrangement on Start investigating. See owner item (b).

### Medium

**7. The simulator curve can't show the difference it is scoring, and its labels collide.**
- The y axis spans every stop (`yTicks(Math.min(...allNets), Math.max(...allNets))`, `PolicySimulator.svelte:211`).
- In 0011 the axis runs $0 to −$10M, while best (−$236K) and today (−$623K) are a hair apart on a flat line (`curve-0011-390.png`, `curve-0011-1280.png`).
- When the pick is in the band and the curve peaks near the top, "Full credit" and "You" overprint as "FullYouedit". Seen at 390, 768 and 1280.

**Fix** in the same file:
- Clamp the y domain to `[best − 4 × (best − today), best]` with headroom. Draw clipped ends running off the plot, with a "lower beyond here" caption.
- Move "Full credit" to the foot of the band, inside the plot, and keep "You" and "Today" above or below their points with a collision check.

**8. `/cases/` toolbar breaks its grid.** 1440 and 1280.
- Random's right edge is 33 px past the card grid (1314.6 against 1282 at 1440; 1234.6 against 1202 at 1280).
- The six type chips wrap to two rows, with SIZ alone on the second.
- The search box is 175 px, so its placeholder reads "Title, company," (`pg1440-l-prog-cases.png`).
- DESIGN §3 asks for one line at 1280 and wider.

**Fix** in `components/FilterBar.svelte`: lay out the toolbar as a grid inside `--wide`, with search at `minmax(220px, 1fr)`. Show codes only on the chips at 1280–1439 (names stay in `title`/`aria-label`). Shorten "Sort Default (#)" to an icon plus value. Random becomes an icon button with a label at 1440.

**9. On a phone, one table group still doesn't fit.** 390 and 360.
- 0001 "Checkout sessions": the scroller is 330 px in a 324 px box at 390, and in 294 px at 360.
- The last column, "Share, this week", is cut mid-digit (`_s1.png`, frame 4). That is the 43.5 % the first question needs.

**Fix** in `views/DataTable.svelte`: in switcher mode, use `table-layout: auto` with 4 px cell padding and a two-line header, and split a group of four columns into two sub-groups (counts, shares) when it still overflows. A selected group should never scroll.

**10. Ranking rows are 130 px tall on a phone, under keyboard instructions.** 390.
- Up and down buttons are stacked, so four rows take 560 px and the fourth is under the action bar (`_s21.png`, frame 2). A six-item ranking would need about 800 px.
- Three lines of help explain Space and arrow keys to a touch user.

**Fix** in `questions/RankingQuestion.svelte`: put the two 44 px buttons side by side (row about 72 px). Under `(pointer: coarse)` the help line reads "Drag by the handle, or use the arrows."; the keyboard sentence shows only with a fine pointer.

**11. Phone Data tab: the remaining cuts move away after each open.** 390.
- The opened cuts sit above the unopened cards. With three open, two of them collapsed, the "Investigate" list starts about 870 px down (`_c1.png`).
- The sticky bar says "1 token left" but offers no way to reach the cards.

**Fix** in `workspace/BudgetMeter.svelte` and `Workspace.svelte`: add a "3 more cuts ↓" link on the right of the sticky bar that scrolls to the list. Once the budget is spent it becomes "Commit ↓".

**12. Landscape phone: 40 % of the screen is fixed chrome.** 844×390.
- Top bar 44 + action bar 56 + dock 56 = 156 px. A ranking question shows one row (`_s15.png`).
- DESIGN says the top bar scrolls away. It does once you scroll, but the two bottom bars leave about 230 px.

**Fix** in `workspace/BottomDock.svelte` and `Workspace.svelte`: under `max-height: 500px`, put the primary action inside the dock row (three icon-only tabs on the left, the button on the right), for one 52 px bar. See owner item (f).

**13. The simulator's Saved / Spent bar looks broken.** 0011 at 1280: "Saved" is an empty track and "Spent" a 6 px sliver, because the scale is the largest value over all settings (`bar-0011-1280.png`, `t768-l-0011-3-q2-policy-set.png`).

**Fix** in `PolicySimulator.svelte`: scale to the larger of today's rule and the current setting, with a tick for today's rule. Hide a row whose components are all zero for every setting.

### Low

**14. Drills print the unit as a word.** "Your answer 12 dollars", "ANSWER 0.90 dollars" (`_s6.png`, frame 4).
**Fix** in `src/lib/drills/format.ts`, with the `unit: 'dollars'` entries in `scenarios.ts`: format as `$0.90`, and the field suffix as `$`.

**15. Home has two equal primary buttons 300 px apart.** "Browse cases" and the hero's "Start case" are both `btn--primary` (`pg1440-l-first-home-full.png`, `_s5.png`). The 16 px rings on the type tiles are invisible at 0 and barely readable at 2/5.
**Fix** in `src/routes/+page.svelte` and `components/TypeTile.svelte`: make Browse cases a secondary button. Replace the mini ring with a 4 px progress bar along the tile's foot, which also animates better.

**16. Progress: the calendar is tiny on desktop and clips its first column.**
- At 1440 the cells are 8 px in a 598 px box. The grid is 22 px wider than its scroller (`scrollWidth − clientWidth = 22`), so it sits scrolled with the first week cut.
- A month label straddling the cut shows as a fragment. That is the "stray mark" from the earlier note; it is visible left of "May" in `pg390-l-prog-progress-full.png`.
- The summary and By-case-type cards carry about 130 px of empty space from equal-height rows.

**Fix** in `components/ActivityCalendar.svelte` and `src/routes/progress/+page.svelte`:
- Size cells from the container: `(width − 36) / 53 − gap`, minimum 10 px.
- Give Activity the full row at 1024 and wider, which gives cells of about 18 px.
- Clip month labels to whole labels (hide one whose start is off-grid).
- Use `align-items: start` on the card rows.

**17. "The working" table bunches its columns.** 0020, Review: five columns are packed left with no widths and the headers touch (`_s19.png`, right).
**Fix** in `review/ModelAnswerCard.svelte` (or the answer-table rules in `styles/prose.css`): `width: 100%`, numeric columns right-aligned with tabular figures, 12 px column gaps.

**18. Three delta styles.**
- KPI tiles: arrow icon in a tinted chip.
- StatTiles: bare ▲/▼, uncoloured (`_s20.png`, frame 1).
- Simulator tiles: ▲/▼, coloured.

**Fix** in `views/StatTiles.svelte` and `PolicySimulator.svelte`: reuse the KPI chip (extract it from `workspace/KpiTile.svelte` into a small `DeltaChip.svelte`).

**19. Tidy-up (from the earlier note).** Ring, count-up and confetti exist in both `components/` and `components/review/`. Keep `components/Ring.svelte` and `CountUp.svelte`, move `Confetti` beside them, and delete the review copies. `ViewIcon.svelte` is also in both `views/` and `workspace/`.

## (a) Needs the owner: these change PRODUCT.md or DESIGN.md

a. **Pane widths (DESIGN §3).** Finding 4's compact density works inside the spec. The better fix is a "widen" toggle on the Evidence pane head that folds the Case file to a 48 px rail (628 → about 920 px at 1440). It isn't a draggable splitter, but it changes the fixed 320/340 · fluid · 400/440 layout.

b. **Brief step in the centre pane (DESIGN §3: "Evidence shows the empty state").** Finding 6 proposes the brief there until Start investigating. Without it, the Notes and KPI compaction still helps, but the Brief step stays two-thirds empty.

c. **Simulator placement at 1280 and wider (DESIGN §4: controls left, tiles right, curve below).** The spec's own desktop layout needs about 700 px and the Desk is 400–440. Either the simulator takes the Evidence pane for that one question (evidence one click away), or finding 1's stacked sticky layout becomes the documented desktop design.

d. **Home has no line saying what a case is (PRODUCT: "no hero copy").** A first visitor sees "Practise analytics cases" and a tile for #0005 with nothing about the budget idea, which is what sets the site apart. Suggested: one muted line beside the h1 (as Drills has) such as "Pick which data to open, commit to an answer, see how the numbers work out." It is a decided point, so it is the owner's call.

e. **Exhibits as a pointer when already open (PRODUCT §3: "Exhibits are shown with the question").** Finding 5 keeps them one click away in pane modes but no longer inline.

f. **Landscape dock holding the primary action (DESIGN: "the dock stays", action bar above it).** Finding 12.

g. **Simulator scoring feedback (copy).** A pick worth $399K against best $517K and today $288K shows "Not quite · 0 of 12.5" with no word on how close it was. A line such as "You captured 49 % of the available gain; full credit needs 95 %" would explain the regret rule from PRODUCT. It adds a number the spec doesn't mention showing.

## (b) What works well and must not be lost

- **The family look.** Tokens, the three typefaces, mono kickers, card depth and the hero glow all match the sibling sites, and dark mode is as considered as light (`d1280-d-0024-*`, `_s19.png`).
- **The cut-opening flow.** Two-press "Open · 1 ●" → "Spend 1 of 4 left?", the pip meter, cards dimming to "No tokens left", and Commit turning primary only when the budget is spent. A first-timer understands the budget without reading anything.
- **Verdict blocks.** Icon, word, points, key and a short why. Choice questions give a per-option mistake line. The numeric number line shows full and half bands with Key and You.
- **TrendChart.** Before/After shading, direct end labels, a fixed readout line, and "The y axis doesn't start at zero" (`_s19.png`). Funnel and DistributionBars read well at 390.
- **Review content.** Summary first, the hatched self-graded bar, "up to 30 more from your self-grade", the rubric's Hit / Partly / Missed with points on each segment, the hypothesis board as cards on phones, and role chips on every cut.
- **Score reveal motion, when on screen.** The ring draws with the count-up and the tier word springs in (`d1440-l-0001-4-score-mid.png`).
- **Phone shell.** The three-tab dock with the `Data 2/4` badge, full-width action bar, bottom sheets (Filters with "Show 25 cases", Evidence tabs, Notes), and 44 px targets throughout. No sideways page scroll at any width on any page or step.
- **The 768 simulator layout** (tiles above, sticky controls below): the model for finding 1.
- **Empty states in one voice.** The ghost slice card for no evidence, for no matching cases ("Cases where type = SIZ, industry = Payments and search ~ "zzz"") and on the 404.
- **Drills.** One card, the same field and verdict as cases, a numbered worked solution in mono, and tallies that stay out of scores.
- **Progress.** The honest "Average first attempt", score by part with the hatched bar, and Start over behind a typed `reset`.

## Suggested split (disjoint files, can run in parallel)

**Group A: workspace shell and flow** — findings 2 (scroll), 3 (wiring), 5, 6, 11, 12.
Files: `workspace/Workspace.svelte`, `questions/QuestionShell.svelte`, `workspace/BottomDock.svelte`, `workspace/BudgetMeter.svelte`, `workspace/NotesField.svelte`, `workspace/KpiTile.svelte`, `workspace/KpiStrip.svelte`. Specs: `e2e/workspace.spec.ts`, `e2e/case-flow.spec.ts`.

**Group B: question widgets and review components** — findings 1, 2 (verdict placement and draw delay), 3 (rubric header and completion strip), 7, 10, 13, 17, 19.
Files: `questions/PolicySimulator.svelte`, `questions/RankingQuestion.svelte`, `questions/VerdictBlock.svelte`, `review/RubricCard.svelte`, `review/ScoreCard.svelte`, `review/ModelAnswerCard.svelte`, `review/Confetti.svelte`, `components/Ring.svelte`, `components/CountUp.svelte`. Spec: `e2e/case-flow-policy.spec.ts`.

**Group C: data views and pages** — findings 4, 9, 8, 14, 15, 16, 18.
Files: `views/DataTable.svelte`, `views/StatTiles.svelte`, new `components/DeltaChip.svelte`, `components/FilterBar.svelte`, `components/ActivityCalendar.svelte`, `components/TypeTile.svelte`, `src/routes/+page.svelte`, `src/routes/progress/+page.svelte`, `src/routes/drills/+page.svelte`, `src/lib/drills/format.ts`, `src/lib/drills/scenarios.ts`. Specs: `e2e/views.spec.ts`, `e2e/case-list.spec.ts`, `e2e/drills.spec.ts`, `e2e/home-progress.spec.ts`.

**Contracts between groups**
- **A ↔ B, finding 3:** B adds optional props `total: number` and `tier: string` to `RubricCard`, with defaults that render nothing. A passes them from `Workspace.svelte`.
- **A ↔ B, finding 2:** B keeps `[data-policy-reveal]` as the scroll target and waits for a `revealed` class before drawing. A sets the class after its scroll.
- **B ↔ C, finding 18:** C owns `DeltaChip.svelte` and the StatTiles change. B adopts the chip in `PolicySimulator.svelte` last, or leaves that half to a follow-up, so neither waits on the other.
- **A ↔ C:** `KpiTile.svelte` stays with A. C copies its chip markup into `DeltaChip` without editing the tile.

**Order if not parallel:** B (findings 1–3 are the biggest wins), then A, then C. The owner items should be answered before A starts, since (b), (e) and (f) change what A builds.
