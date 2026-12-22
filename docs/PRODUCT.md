# Product spec

What Case Atlas does and how it behaves. Look and layout are in `DESIGN.md`; how a case is
authored and checked is in `CONTENT.md`. Written in chunk 1 (2026-12-13); "as built" notes get
added under each section by the chunk that builds it.

## Audience and promise

People preparing for analyst, data-science and product-analytics work, and anyone who wants to
get better at reasoning from business data. The promise: **open the site, pick a case, decide
which data to look at, commit to an answer, and see exactly how the numbers work out, with no
sign-up.** Progress stays in the browser.

What sets it apart:
- **A data-cut budget.** You can't read every table. Choosing the cut that separates the
  explanations is the skill being practised.
- **Numbers that add up.** Every figure is computed from the case's seeded model and checked by
  the build (`CONTENT.md` §5–6). Decompositions sum, funnels multiply through, optima are computed.
- **Honest grading.** Numbers, rankings and choices are checked. Prose is never auto-graded: you
  grade your own summary against a rubric, beside the model answer.
- **Works on a phone and on a desktop**, the whole flow, every page.

## Pages (v1)

Base path `/case-atlas`. Every route is prerendered and ends in a slash.

| Route | Page |
|---|---|
| `/` | Home: continue/start, your progress, browse by case type and by industry |
| `/cases/` | Case list with filters |
| `/cases/<slug>/` | Case workspace: brief, data cuts, questions, review |
| `/drills/` | Quick-maths drills: one-question exercises by skill |
| `/progress/` | Your progress: scores, by type and industry, activity, your data |
| `/about/` | What this is, how scoring works, what's saved, credits, feedback link |
| `404` | Themed not-found page |

Header nav: **Cases · Drills · Progress · About** and the theme toggle. Under 600 px the four links move
into a menu sheet opened from the header's menu button.

### Home (`/`)

One-line `h1` ("Practise analytics cases") with one muted line saying what a case is ("Pick which
data to open, commit to an answer, then see how the numbers work out.") and **Browse cases**; no
other hero copy. Then:

1. **Continue / Start** (the one hero tile). In order of preference: the case with an unfinished
   attempt touched most recently ("Pick up where you left off": id, title, type, the step you're
   on, cuts used `2 / 4`, **Continue**); else the lowest-numbered case not yet completed at the
   easiest difficulty available ("Start with" on a first visit, "Up next" later, **Start case**);
   else "All done" with your average score and **Retry your lowest score**.
2. **Your progress** (links to `/progress/`): a ring of cases completed over total (percentage
   rounded down), `7 / 15 completed`, average best score, and "n in progress".
3. **By case type**: one tile per type that has cases (icon, name, one-line skill, `done / total`).
   Links to `/cases/?type=<code>`.
4. **By industry**: compact chips (label, `done / total`), one per industry that has cases. Links
   to `/cases/?industry=<slug>`.

The prerendered page shows the first-visit view; progress fills in after mount.

### Case list (`/cases/`)

A grid of **case cards** (not a table: a case has more to show than a row holds, and cards
reflow to one column on a phone). A card shows: id, title, company and industry, case type,
difficulty, estimated minutes, and status (not started / in progress with the step / completed
with best score and tier).

| Filter | Type | Values |
|---|---|---|
| Case type | multi-select chips | RCA, EXP, POL, PRC, MET, SIZ (only types that have cases) |
| Industry | multi-select dropdown with counts | `CONTENT.md` §8 |
| Difficulty | multi-select chips | Easy, Medium, Hard |
| Status | multi-select | Not started, In progress, Completed |
| Search | text | title, id, company, industry, type, skill tags |
| Sort | single | Default (#), Difficulty, Shortest first, Recently worked on, Lowest score first |

- AND across filters, OR within one. Each option shows the count it would leave; an option's
  count ignores its own filter's picks (the SQL Atlas rule, `filters.ts`).
- Filter state lives in the URL query; the last-used query is remembered in prefs and restored on
  a bare `/cases/`. Unknown values are ignored.
- **Random** opens a random case from the filtered set, preferring ones not completed.
- Empty result: "No cases match" with **Clear filters** (empty-state voice in `DESIGN.md`).
- On phones and tablets the filters live in a bottom sheet behind a **Filters (n)** button; search
  and the active-filter chips stay on the page.

### Drills (`/drills/`, chunk 17)

One-question practice for the sums cases lean on. Pick a skill or **Mixed**, read a short
situation, type a number, **Check**: you see Correct / Close / Not quite, the answer, one line on
the rule and the worked solution with this question's numbers. **Another one** draws new numbers;
**Skip** does the same without counting. No timer, no streak.

- **Seven skills**, two situations each: break-even volume after a price change; attach rate ×
  margin; a fee change with a volume response; weighted averages; share against total growth; mix
  against rate; expected value. How they are written and checked: `CONTENT.md` §10.
- **Checking** uses case tolerances (full / half). A number that matches a known wrong method gets
  a line saying which slip it was; the right size with the wrong sign says that. Text that isn't a
  number is refused, not counted.
- **Mixed** never gives the same skill twice running, and names the skill only after Check.
- **Tally** per skill: right / answered. Only full credit counts as right; Close is answered, not
  right. Drills never touch case scores, activity, streaks or the home page.
- Questions are drawn in the browser, so the prerendered page holds the card's place and says it
  needs JavaScript. A reload draws a new question in Mixed; the question itself isn't saved.

### Progress (`/progress/`)

- **Summary**: ring of completed / total, average best score, average *first-attempt* score (the
  honest number), cases in progress.
- **Score by part**: three bars, your average share of the points for Investigation, Checked
  answers and Synthesis (self-graded), so a weak part is visible.
- **By case type** and **By industry**: a row each with completed / total and average best score;
  labels link to the filtered list.
- **Activity**: the 53-week calendar from SQL Atlas, shaded by cases completed that day, with
  current and longest streak. On phones it shows the last 18 weeks and scrolls sideways for more.
- **Recent attempts**: the last 10 completed attempts (case, score, date), linking to the review.
- **Your data**: Export (JSON file), Import (merge; report what changed), Copy transfer link
  (progress compressed into a URL, to move between phone and computer), and **Start over** (type
  `reset`). Reset keeps a backup copy under a backup key and leaves prefs alone.
- A plain note: "Progress is saved in this browser only. Clearing site data, private windows, or
  (on Safari) not visiting for 7 days can erase it. Export to keep a copy."

### About (`/about/`)

What the site is; how a case works (the four steps); how scoring works (the table below, in
words); that numbers are generated and checked; that companies are fictional; what is stored and
where; the sibling Atlases; a GitHub issues link for feedback.

## The case flow

Four steps, always in this order. The workspace shows which step you're on and lets you look
back at earlier steps' content, never undo them.

| # | Step | You do | Ends when |
|---|---|---|---|
| 1 | **Brief** | Read the situation, the headline KPIs and the ask | you press **Start investigating** |
| 2 | **Investigate** | Open data cuts, one at a time, up to the budget | you press **Commit to answers** |
| 3 | **Answer** | Answer the questions in order, locking each in | the last checked question is locked |
| 4 | **Review** | Write or say your summary, see the score and model answer, self-grade | you finish the rubric |

A case with no data cuts (some SIZ and MET cases) skips step 2.

### 1. Brief

- Fictional company and context (2 short paragraphs), the **KPI strip** (3–4 headline numbers,
  each before → after with its change), and **the ask** in one sentence.
- Definitions the case depends on (what counts as a session, the comparison periods) sit in a
  "Definitions" block. Terms with a definition are tappable anywhere they appear.
- The brief stays readable for the rest of the case.

### 2. Investigate: pick data cuts under a budget

- The case offers 5–8 **cuts** and a **budget** of tokens (usually 4). Every cut costs 1 token.
- An unopened cut shows its title, one line on what it breaks down ("Sessions, orders and
  conversion by platform, this week vs last") and its chart type. It never shows how useful it is.
- Opening is **two taps**: **Open · 1 token**, then **Spend 1 of 3 left?** (lapses after 4 s).
  Opening is permanent for the attempt.
- An opened cut shows data only: a table, funnel, bars, tiles or a trend, with a neutral caption
  (what is measured, over which period). No takeaway line and no signal tag until Review.
- Cuts are opened one at a time, so each choice can use what the last one showed. Opened cuts
  stay visible, in the order opened, for the rest of the case.
- **Commit to answers** is available after the first cut. With tokens left it asks once: "You
  have 2 tokens left. Unspent tokens earn nothing. Commit anyway?" After committing, no more
  cuts can be opened.
- Budget spent: the remaining cut cards dim and say "No tokens left"; Commit becomes the primary
  button.

### 3. Answer

- 3–5 checked questions, shown **one at a time, in order**. Types: numeric, ranking, multiple
  choice, and (POL / PRC cases) a policy set on the simulator. Details in *Scoring* and
  `CONTENT.md` §4.
- **Lock in** checks the answer straight away and shows the result, the correct answer and one
  or two lines of why. A locked answer can't be changed. **Next question** moves on.
- A question may carry **exhibits**: the cuts needed to work it out. Exhibits are shown with the
  question whether or not you opened them (marked "Not opened by you" when you hadn't; from 1024 one
  you did open is folded, a click from its card in Evidence). Missing a
  cut costs investigation points once; it never makes a later question unanswerable.
- Your opened cuts and the brief are always one tap away while answering.
- Unlocked input (typed digits, a half-made ranking, a slider position) is saved as a draft.

### 4. Review

In this order, on one screen that scrolls:

1. **Your summary** (the synthesis prompt, e.g. "Give the VP your 30-second read: what happened,
   why, what to do"). A text box, optional: "Type it, or say it out loud, then continue." It is
   stored only on this device and never graded by the site.
2. **Show the score** reveals the rest:
3. **Score**: a ring out of 100 with the tier, and the three parts as bars.
4. **Model answer**: the 30-second spoken summary, then the working (the computed decomposition,
   funnel or curve that proves it).
5. **Self-grade rubric**: 4–6 statements; mark each **Hit / Partly / Missed** against your
   summary. The score updates as you mark. The case is **completed** when every item is marked.
6. **How you investigated**: the hypothesis board (each hypothesis, true or ruled out, and which
   of your cuts spoke to it) and every cut, opened or not, now with its takeaway and its role
   (decisive, partial, rule-out). Unopened cuts can be read here for free.
7. **Your answers**: each question again with your answer, the key and the explanation.
8. **Next**: **Retry case**, **Next case** (next in the current filter, else by number), **All cases**.

## Scoring

A case scores 0–100. Points are split by part; each part is scaled to its share.

| Part | Share (case with cuts) | Share (no cuts) | How |
|---|---|---|---|
| Investigation | 20 | – | information gained by the opened cuts (below) |
| Checked answers | 50 | 65 | sum of question credit × question points, scaled |
| Synthesis | 30 | 35 | self-graded rubric: Hit 1, Partly 0.5, Missed 0, weighted |

Parts are kept unrounded; the total is rounded half-up to a whole number once.
**Tiers:** 85–100 **Sharp** · 65–84 **Solid** · under 65 **Another pass**.

### Investigation: scored by information, not by naming slices

Each case lists its hypotheses (4–6: the true causes and the plausible wrong ones), each with a
weight, and for every cut how strongly it speaks to each hypothesis: 0 silent, 1 partial,
2 decisive (`CONTENT.md` §3). Then:

- A hypothesis's **resolution** = the strongest single opened cut on it, / 2 (2 → 1, 1 → 0.5, none → 0).
  Partial cuts do **not** add up (Yaksh, 2026-12-13): two partials still leave it half resolved.
- **Information** = Σ weight × resolution over all hypotheses.
- **Investigation score** = 20 × your information / the best information any set of cuts within
  the budget could reach (found by brute force at build time).

Consequences: several different sets can earn full marks, but every one of them opens the cuts that
are decisive on the heavy hypotheses; stacking weak cuts can't stand in for them; a rule-out cut earns something (it does rule a hypothesis out) but less than a cut that
separates the heavy hypotheses; order doesn't matter; unspent tokens earn nothing. Nothing about
this is shown before Review.

### Checked answers

| Type | Credit |
|---|---|
| Numeric | 1 inside the full tolerance, 0.5 inside the half tolerance, else 0 |
| Ranking | max(0, 1 − 2 × discordant pairs / comparable pairs); tied items compare with nothing |
| Multiple choice | 1 or 0; one answer, four options |
| Policy (simulator) | by regret against the computed optimum: 1 at ≤ 5 % regret, falling linearly to 0 at 50 % |

Regret = (best value − your value) / (best value − value of the current policy). The simulator
shows each outcome live (in units and in money) but **not the net**: the net curve, the optimum
and your position on it are the reveal after Lock in, with one line on how close you came ("You
captured 49% of the available gain": 1 − regret, rounded down) and where credit starts.

Numeric input accepts digits, one decimal point, a leading minus (ASCII or "−"), commas and
spaces; the unit is fixed by the question and printed beside the field. Anything else is
rejected before locking ("Enter a number"), not scored as wrong.

### What the score is not

Not a percentile, not comparable across cases, not a pass mark. The synthesis part is your own
judgement, and the score bar draws it differently so that's always visible.

## Workspace notes (added 2026-12-18)

A plain-text notes box per case, for hypotheses and numbers to check while reading and working the
case. From 1024 it is a card under the case file (≥ 1280: its own card in column 1; 1024–1279: the
foot of the left column, under either tab), foldable to its heading (the fold is a pref; folded on a
first visit, and small while empty). With the case file folded to its rail, the rail's Notes button
opens the same notes in a dialog. Under
1024 the bar's Notes button (a dot when there is text) opens it in the shared bottom sheet. Saved
400 ms after typing stops and when the page is hidden; at most 4,000 characters; never graded or
exported. Highlighting the case file was considered and dropped.

## Retry and reset rules

- **One attempt at a time per case.** An attempt in progress survives reloads, closing the tab and
  switching apps: it resumes at the same step, with the same cuts, locked answers and drafts.
- **Restart attempt** (workspace menu, two-step) throws the current attempt away. Available at any
  step; it does not touch completed results or the case's notes.
- **Retry case** (after completing) starts a new attempt with everything closed again. The numbers
  are the same in v1 (one seed per case).
- Stored per case: the **first** completed score, the **best**, the **latest**, and the last 5
  completed attempts in full (so a review can be reopened). The list and home show the best.
- Opening a completed case shows its latest Review, with Retry.
- **Reset this case** (workspace menu, two-step) deletes that case's attempt, history, scores and notes.
- **Start over** on `/progress/` clears everything except prefs, after a typed `reset`.
- **A case that changed.** Every case has a `version`. An unfinished attempt on an older version is
  discarded with a notice ("This case was updated; your attempt restarted"). Completed results stay
  and are labelled "earlier version".

## First visit and empty states

| Where | State | What shows |
|---|---|---|
| Home | no progress | "Start with" tile (case 0001), a dashed ring ("Finish a case to start the ring"), type tiles at `0 / n` |
| Case list | first visit | all cases, no status marks; nothing else changes |
| Case list | no match | "No cases match" + Clear filters |
| Workspace | first case ever | a 3-line "How a case works" strip above the brief, dismissed for good on Start |
| Investigate | nothing opened | the evidence area says "Nothing opened yet. You have 4 tokens for 7 cuts: choose what would tell the explanations apart." |
| Answer | no exhibits, no cuts | question only |
| Review | summary left empty | rubric still offered ("Grade what you said") |
| Progress | no completed case | dashed ring, bars as empty tracks, "No attempts yet" with a Browse cases link; Your data still there |
| Any | storage unavailable or full | a banner: "Progress can't be saved in this browser"; the case still works in memory |
| Any | unknown slug | 404 with a link to the list |
| Workspace | no JavaScript | the brief is prerendered and readable; a note says the rest needs JavaScript |

## What is saved (localStorage)

All keys start `case-atlas:v1:` (the github.io origin is shared with the other sites). The `v1`
in the prefix is the storage schema: a breaking change moves to `v2:` with a one-time migration.
Each stored object also carries `version: 1` for non-breaking additions. Unreadable data is moved
to a backup key, never silently dropped.

| Key | Shape | Notes |
|---|---|---|
| `…prefs` | `{ theme?, listQuery?, introSeen?, notesFolded?, fileFolded? }` | theme `'light' \| 'dark'` (absent = follow the OS); survives reset |
| `…progress` | `{ version, cases: { [slug]: CaseProgress } }` | one entry per case touched |
| `…attempt:<slug>` | `Attempt` | the attempt in progress; own key so frequent writes stay small; removed on completion |
| `…history:<slug>` | `CompletedAttempt[]` | newest first, at most 5 |
| `…notes:<slug>` | `{ version, text, updatedAt }` | scratch notes (max 4,000 chars); kept through Restart, cleared by Reset and Start over; never exported or graded |
| `…activity` | `{ "2026-12-13": { completed, started } }` | per local day |
| `…drills` | `{ version, kinds: { [kind]: { attempts, right, lastAt } } }` | quick-maths tallies per skill; exported, imported and cleared with progress, never part of a score |
| `…progress:backup:<time>` | export-format text | written by Start over and by failed loads; not shown in the UI |

```ts
interface CaseProgress {
  status: 'in-progress' | 'completed';
  caseVersion: number;            // version of the case the scores belong to
  first?: Score; best?: Score; latest?: Score;
  completions: number;
  startedAt: string; lastActiveAt: string;   // ISO
}
interface Score { total: number; investigation: number | null; answers: number; synthesis: number; at: string }

interface Attempt {
  version: 1; caseVersion: number; startedAt: string; updatedAt: string;
  step: 'brief' | 'investigate' | 'answer' | 'review';
  cuts: string[];                               // opened cut ids, in order
  committedAt?: string;
  answers: Record<string, LockedAnswer>;        // by question id
  drafts: Record<string, unknown>;              // unlocked input, by question id
  optionOrder: Record<string, string[]>;        // shuffled MCQ / ranking order, fixed per attempt
  summary?: string;                             // synthesis text, max 2,000 chars
  revealedAt?: string;                          // score shown
  rubric: Record<string, 0 | 0.5 | 1>;          // by rubric item id
}
interface LockedAnswer { value: number | string | string[] | PolicySetting; credit: number; at: string }
type PolicySetting = { slider: number; toggles: Record<string, boolean> };
type CompletedAttempt = Attempt & { completedAt: string; score: Score };
```

Not saved: anything about the case itself (it's in the build), analytics, identifiers. There is
no server. Answer keys ship in the case's JSON; this is practice, and nothing tries to hide them.

Export / import / transfer link carry `progress`, `history`, `activity` and `drills` (not unfinished
attempts or prefs). Import merges per case: the higher `best` wins, the earlier `first` wins, the
newer `latest` wins, histories are unioned by `completedAt` and trimmed to 5.
Drill tallies merge per skill: the one with more answers wins whole (the two may cover the same
answers, so they aren't added). `drills` is optional in the file, still format 1: files and links
made before it import as before.

## URL scheme

| URL | Meaning |
|---|---|
| `/cases/?type=rca,exp&industry=payments&difficulty=medium&status=not-started&q=funnel&sort=difficulty` | list filters; every parameter optional, comma = OR |
| `/cases/<slug>/` | opens at the saved step (Brief on a first visit, latest Review when completed) |
| `/cases/<slug>/#brief` · `#investigate` · `#answer` · `#review` | a step; one not reached yet falls back to the current step |
| `/cases/<slug>/#cut-<id>` | scrolls to (phone: opens) an opened cut; ignored if not opened |
| `/progress/#t=<data>` | a transfer link; asks before importing |

- Slugs are kebab-case and permanent (`checkout-conversion-drop`); the 4-digit id is for display
  and sort. A renamed case keeps a redirect entry.
- Step changes and sheets push a history entry, so the browser's **Back** returns to the previous
  step or closes the sheet (essential on Android). Locked state never rolls back with it.
- `?from=<list query>` is not used: Next case reads the remembered list query from prefs.

## Supported devices

Phones from **360 px** wide, tablets and desktops, portrait and landscape, touch, mouse and
keyboard. Current Chrome, Safari (iOS 16.4+), Firefox and Edge. Every page and every step must be
fully usable at each width in `DESIGN.md` → Test viewports; there is no "open this on a computer"
notice anywhere.

## What v1 excludes

- Sign-in and cloud sync (export / import / transfer link cover moving devices).
- **SQL mode** (Phase 2): a data cut written as a query against the case's generated tables, run
  with SQL Atlas's engine. The hook is in the case format (`CONTENT.md` §5), nothing in the UI.
- Reseeded variants (same story, new numbers on retry). The format allows it; v1 ships one seed.
- Forecasting & capacity (FCT) cases, and any case type needing a new widget (a metric-tree
  builder, a forecast picker). MET cases use the four question types.
- Timers, leaderboards, streak rewards, hints, bookmarks, study plans / collections. (Notes were
  here too; a plain per-case notes box was added on 2026-12-18 at Yaksh's ask: see *Workspace notes*.)
- Multi-select questions, auto-graded prose, AI feedback of any kind.
- Cuts with different costs, and buying extra tokens.
- Real companies, "asked at" labels, interview-round framing, employer data (never, not only v1).

## Decided questions (2026-12-13)

Yaksh accepted every default ("go ahead with defaults"):

1. The simulator hides the net value until Lock in; the net curve and the optimum are the reveal.
2. A question shows its exhibits even if you didn't open them, marked "Not opened by you".
3. Feedback after each question, on Lock in.
4. The self-graded 30 points count in the headline score out of 100, drawn hatched.
5. One seed per case in v1; every prose number stays a placeholder so variants remain possible.
6. Partial cuts don't stack (see *Investigation* above).
